import re
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from psycopg import errors
from psycopg.rows import dict_row
from psycopg.types.json import Json, Jsonb


# A estrutura do banco é criada e atualizada pelas migrações versionadas em
# banco/migracoes/ (ver banco/migrar.py).


# ---------------------------------------------------------------------------
# Prazos internos
# ---------------------------------------------------------------------------

FUSO_HORARIO = ZoneInfo("America/Sao_Paulo")
DIAS_PARA_SUBMISSAO = 15   # após o edital ser aceito, para submeter projetos
DIAS_PARA_AVALIACAO = 2    # após o projeto ser submetido, para os gerentes avaliarem


def hoje_local():
    return datetime.now(FUSO_HORARIO).date()


def _data_de_texto(valor):
    """Lê 'dd/mm/aaaa' (formato dos prazos dos editais) ou 'aaaa-mm-dd'.
    Aceita também um date pronto (as colunas de prazo são DATE)."""
    if isinstance(valor, date):
        return valor
    if not valor or not isinstance(valor, str):
        return None
    m = re.search(r"(\d{2})/(\d{2})/(\d{4})", valor)
    try:
        if m:
            return date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
        return date.fromisoformat(valor.strip()[:10])
    except ValueError:
        return None


def _formatar(d):
    return d.strftime("%d/%m/%Y") if d else None


CAMPOS_PRAZO = ("prazo_inicial", "prazo_final")


class DataInvalida(ValueError):
    """Prazo informado que não é uma data no formato dd/mm/aaaa."""


def _prazo_para_banco(campo, valor, estrito=False):
    """Texto do formulário/scraping -> date. Vazio ou '--' vira NULL.
    Com estrito=True, um texto que não é data levanta DataInvalida."""
    if valor is None or (isinstance(valor, str) and valor.strip() in ("", "--")):
        return None
    data = _data_de_texto(valor)
    if data is None and estrito:
        nome = "prazo inicial" if campo == "prazo_inicial" else "prazo final"
        raise DataInvalida(f"O {nome} precisa ser uma data válida no formato dd/mm/aaaa.")
    return data


def _formatar_prazos(edital):
    """A API continua entregando os prazos como 'dd/mm/aaaa' (o banco guarda DATE)."""
    if edital is not None:
        for campo in CAMPOS_PRAZO:
            if isinstance(edital.get(campo), date):
                edital[campo] = _formatar(edital[campo])
    return edital


def com_prazos(edital):
    """Acrescenta ao edital (dict) os prazos calculados:
      prazo_interno       -> data de aceite + 15 dias ('dd/mm/aaaa')
      prazo_submissao     -> o que vencer primeiro entre o interno e o prazo_final oficial
      submissoes_abertas  -> se ainda dá para submeter projetos
    """
    if edital is None:
        return None
    aceito_em = edital.get("aceito_em")
    interno = (
        aceito_em.astimezone(FUSO_HORARIO).date() + timedelta(days=DIAS_PARA_SUBMISSAO)
        if aceito_em else None
    )
    oficial = _data_de_texto(edital.get("prazo_final"))
    _formatar_prazos(edital)
    candidatos = [d for d in (interno, oficial) if d]
    efetivo = min(candidatos) if candidatos else None

    edital["prazo_interno"] = _formatar(interno)
    edital["prazo_submissao"] = _formatar(efetivo)
    edital["submissoes_abertas"] = (
        not edital.get("em_triagem")
        and not edital.get("isarquivado")
        and (efetivo is None or efetivo >= hoje_local())
    )
    return edital


# Prazo para os gerentes avaliarem um projeto pendente, devolvido junto com os projetos.
PRAZO_AVALIACAO_SQL = f"p.submetido_em + interval '{DIAS_PARA_AVALIACAO} days' AS prazo_avaliacao"


# Listar editais

def listar_para_dedup(conn):
    with conn.cursor() as cur:
        cur.execute("SELECT titulo, edital_link FROM editais")
        linhas = cur.fetchall()
    # o scraping espera as chaves: titulo, editalLink, linha
    return [{"titulo": t, "editalLink": link, "linha": 0} for (t, link) in linhas]


def _extrair_prazos(r):
    prazos = r.get("prazos")
    if isinstance(prazos, dict):
        partes = [
            f"Abertura: {prazos.get('abertura_submissoes', '')}",
            f"Limite: {prazos.get('limite_submissoes', '')}",
            f"Resultado: {prazos.get('divulgacao_resultados', '')}",
        ]
        return " | ".join(p for p in partes if p.split(": ", 1)[1])
    return prazos


def _situacao_resumo(resumo):
    """(status, erro, avisos) a partir do retorno de resumo.analisar_edital_pdf."""
    if isinstance(resumo, dict) and "resumo_edital" in resumo:
        return "ok", None, resumo.get("avisos") or None
    erro = resumo.get("erro") if isinstance(resumo, dict) else None
    return "falhou", erro or "A IA não devolveu um resumo.", None


def inserir_edital(conn, edital, resumo):
    """Grava um edital novo do pipeline (em triagem). Se o resumo falhou, o edital
    entra assim mesmo, marcado com resumo_status = 'falhou' e o motivo, para o
    gerente ver e para o pipeline tentar de novo depois."""
    r = {}
    if isinstance(resumo, dict) and "resumo_edital" in resumo:
        r = resumo["resumo_edital"]
    status, erro, avisos = _situacao_resumo(resumo)

    prazos_ia = r.get("prazos") or {}

    def _valido(v):
        return v not in (None, "", "--")

    prazo_inicial = edital.get("prazo_inicial") if _valido(edital.get("prazo_inicial")) else prazos_ia.get("abertura_submissoes")
    prazo_final = edital.get("prazo_final") if _valido(edital.get("prazo_final")) else prazos_ia.get("limite_submissoes")
    # texto que não for uma data reconhecível vira NULL (o texto completo fica em resumo_prazos)
    prazo_inicial = _prazo_para_banco("prazo_inicial", prazo_inicial)
    prazo_final = _prazo_para_banco("prazo_final", prazo_final)

    sql = """
        INSERT INTO editais(
            titulo, codigo, organizacao, prazo_inicial, prazo_final, pagina_link, edital_link,
            resumo, objetivo_principal, area_atuacao, pesquisadores_necessarios,
            custos, bolsas, financiamento, elegibilidade, requisitos,
            desclassificacao, submissao, resumo_prazos, tags,
            resumo_completo, data_resumo, em_triagem,
            resumo_status, resumo_erro, resumo_avisos, resumo_tentativas
        ) VALUES(
            %(titulo)s, %(codigo)s, %(organizacao)s, %(prazo_inicial)s, %(prazo_final)s,
            %(pagina_link)s, %(edital_link)s,
            %(resumo)s, %(objetivo)s, %(area)s, %(pesquisadores)s,
            %(custos)s, %(bolsas)s, %(financiamento)s, %(elegibilidade)s, %(requisitos)s,
            %(desclassificacao)s, %(submissao)s, %(prazos)s, %(tags)s,
            %(completo)s, NOW(), TRUE,
            %(status)s, %(erro)s, %(avisos)s, 1
        )
        ON CONFLICT(edital_link) DO NOTHING
        RETURNING id;
    """
    params = {
        "titulo": edital["titulo"],
        "codigo": edital["codigo"],
        "organizacao": edital["organizacao"],
        "prazo_inicial": prazo_inicial,
        "prazo_final": prazo_final,
        "pagina_link": edital["pagina_link"],
        "edital_link": edital["edital_link"],
        "resumo": r.get("resumo"),
        "objetivo": r.get("objetivo_principal"),
        "area": r.get("area_atuacao"),
        "pesquisadores": Json(r.get("pesquisadores_necessarios")),
        "custos": r.get("custos"),
        "bolsas": r.get("bolsas"),
        "financiamento": r.get("financiamento"),
        "elegibilidade": r.get("elegibilidade"),
        "requisitos": r.get("requisitos"),
        "desclassificacao": r.get("desclassificacao"),
        "submissao": r.get("submissao"),
        "prazos": _extrair_prazos(r),
        "tags": Json(r.get("tags")),
        "completo": Json(resumo) if isinstance(resumo, dict) else None,
        "status": status,
        "erro": erro,
        "avisos": Json(avisos) if avisos else None,
    }

    with conn.cursor() as cur:
        if params["organizacao"] == "FINEP" and not (params["codigo"] or "").strip():
            params["codigo"] = _proximo_codigo_finep(cur, prazo_inicial)
        cur.execute(sql, params)
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None


PREFIXO_FINEP = "FINEP"


def _proximo_codigo_finep(cur, publicacao):
    """Numeração própria das chamadas da FINEP (que não têm número oficial no
    site): "FINEP-NN/AAAA", sequência por ano de publicação. A trava da
    transação evita que duas gravações simultâneas peguem o mesmo número."""
    ano = publicacao.year if publicacao else hoje_local().year
    cur.execute("SELECT pg_advisory_xact_lock(hashtext('numeracao_finep'))")
    cur.execute(
        r"""SELECT COALESCE(max(substring(codigo FROM '^FINEP-(\d+)/')::int), 0)
           FROM editais WHERE codigo ~ %s""",
        (rf"^{PREFIXO_FINEP}-\d+/{ano}$",),
    )
    return f"{PREFIXO_FINEP}-{cur.fetchone()[0] + 1:02d}/{ano}"


def listar_editais_do_participante(conn, usuario_id):
    """Editais dos projetos de que o usuário participa (pesquisadores externos só veem estes)."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """SELECT * FROM editais e
               WHERE NOT e.em_triagem AND e.id IN (
                   SELECT p.edital_id FROM projetos p WHERE p.solicitante_id = %(u)s
                   UNION
                   SELECT p.edital_id FROM projetos p
                   JOIN projeto_membros pm ON pm.projeto_id = p.id WHERE pm.usuario_id = %(u)s
               )
               ORDER BY e.id DESC""",
            {"u": usuario_id},
        )
        return [com_prazos(e) for e in cur.fetchall()]


def usuario_participa_do_edital(conn, edital_id, usuario_id) -> bool:
    """Se o usuário é solicitante ou membro de algum projeto do edital."""
    with conn.cursor() as cur:
        cur.execute(
            """SELECT 1 FROM projetos p
               LEFT JOIN projeto_membros pm ON pm.projeto_id = p.id AND pm.usuario_id = %(u)s
               WHERE p.edital_id = %(e)s AND (p.solicitante_id = %(u)s OR pm.id IS NOT NULL)
               LIMIT 1""",
            {"e": edital_id, "u": usuario_id},
        )
        return cur.fetchone() is not None


def ids_projetos_do_participante(conn, usuario_id) -> set:
    with conn.cursor() as cur:
        cur.execute(
            """SELECT id FROM projetos WHERE solicitante_id = %(u)s
               UNION
               SELECT projeto_id FROM projeto_membros WHERE usuario_id = %(u)s""",
            {"u": usuario_id},
        )
        return {linha[0] for linha in cur.fetchall()}


def listar_editais(conn, tags=None):
    """Lista os editais visíveis a todos (os aceitos na triagem): os que ainda
    estão em triagem e os descartados (arquivados) ficam de fora."""
    with conn.cursor(row_factory=dict_row) as cur:
        if tags:
            cur.execute(
                "SELECT * FROM editais WHERE NOT em_triagem AND NOT isarquivado "
                "AND tags ?| %s ORDER BY id DESC",
                (tags,),
            )
        else:
            cur.execute(
                "SELECT * FROM editais WHERE NOT em_triagem AND NOT isarquivado ORDER BY id DESC"
            )
        return [com_prazos(e) for e in cur.fetchall()]

def buscar_edital(conn, edital_id):

    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("SELECT * FROM editais WHERE id = %s", (edital_id,))
        return com_prazos(cur.fetchone())


_SQL_ARQUIVOS_DE_PROJETOS = """
    SELECT caminho_arquivo FROM projeto_arquivos WHERE projeto_id = ANY(%(ids)s)
    UNION ALL
    SELECT a.caminho_arquivo FROM projeto_historico_anexos a
      JOIN projeto_historico h ON h.id = a.historico_id
     WHERE h.projeto_id = ANY(%(ids)s)
"""


def projetos_do_edital(conn, edital_id):
    """Projetos que seriam apagados junto com o edital (para mostrar o impacto)."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """SELECT p.id, p.nome, p.status, u.nome AS solicitante_nome,
                      (SELECT COUNT(*) FROM projeto_membros m WHERE m.projeto_id = p.id) AS membros,
                      (SELECT COUNT(*) FROM projeto_arquivos a WHERE a.projeto_id = p.id) AS arquivos
               FROM projetos p LEFT JOIN usuarios u ON u.id = p.solicitante_id
               WHERE p.edital_id = %s ORDER BY p.status, p.nome""",
            (edital_id,),
        )
        return cur.fetchall()


def deletar_edital(conn, edital_id, ator_id=None):
    """Apaga o edital. O banco apaga em cascata os projetos dele e tudo que
    pertence a eles (membros, arquivos, histórico, notificações). As equipes
    desses projetos recebem um aviso (sem vínculo com o projeto, que deixa de existir).

    Devolve (id, caminhos dos arquivos em disco que ficaram órfãos), ou (None, []).
    """
    with conn.cursor() as cur:
        cur.execute("SELECT titulo FROM editais WHERE id = %s", (edital_id,))
        linha = cur.fetchone()
        titulo = linha[0] if linha else ""
        cur.execute("SELECT id, nome FROM projetos WHERE edital_id = %s", (edital_id,))
        lista = cur.fetchall()
        projetos = [r[0] for r in lista]
        nome_ator = _nome_usuario(cur, ator_id)
        for projeto_id, nome_projeto in lista:
            for usuario_id in _equipe(cur, projeto_id, excluir=ator_id):
                cur.execute(
                    "INSERT INTO notificacoes (usuario_id, mensagem, tipo) VALUES (%s, %s, 'projeto_excluido')",
                    (usuario_id, f"O edital **{titulo}** foi excluído por {nome_ator} e, com ele, o projeto "
                                 f"**{nome_projeto}**, do qual você fazia parte."),
                )
        cur.execute(_SQL_ARQUIVOS_DE_PROJETOS, {"ids": projetos})
        caminhos = [r[0] for r in cur.fetchall()]
        cur.execute("SELECT caminho_arquivo FROM edital_arquivos WHERE edital_id = %s", (edital_id,))
        caminhos += [r[0] for r in cur.fetchall()]
        # guarda o que identifica o edital, para a busca não trazê-lo de volta
        cur.execute(
            """INSERT INTO editais_excluidos (titulo, organizacao, pagina_link, edital_link, excluido_por)
               SELECT titulo, organizacao, pagina_link, edital_link, %s FROM editais WHERE id = %s""",
            (ator_id, edital_id),
        )
        cur.execute("DELETE FROM editais WHERE id = %s RETURNING id", (edital_id,))
        linha = cur.fetchone()
    conn.commit()
    return (linha[0], caminhos) if linha else (None, [])


# ---------------------------------------------------------------------------
# Triagem de editais (somente GERENTE)
# ---------------------------------------------------------------------------

# Campos de texto que o gerente pode corrigir (conteúdo gerado pela IA e dados do scraping).
CAMPOS_TEXTO_TRIAGEM = (
    "titulo", "codigo", "organizacao", "prazo_inicial", "prazo_final",
    "edital_link", "pagina_link",
    "resumo", "objetivo_principal", "area_atuacao", "custos", "bolsas",
    "financiamento", "elegibilidade", "requisitos", "desclassificacao",
    "submissao", "resumo_prazos", "outras_informacoes_relevantes",
)
# Campos JSONB que guardam listas de textos.
CAMPOS_JSON_TRIAGEM = ("pesquisadores_necessarios", "tags")


def usuario_e_gerente(conn, usuario_id):
    with conn.cursor() as cur:
        cur.execute(
            "SELECT 1 FROM usuarios WHERE id = %s AND cargo = 'GERENTE'",
            (usuario_id,),
        )
        return cur.fetchone() is not None


# Situações da página de triagem: aguardando decisão ou descartados.
FILTRO_SITUACAO_TRIAGEM = {
    "pendentes": "em_triagem",
    "arquivados": "NOT em_triagem AND isarquivado",
}


def listar_editais_triagem(conn, situacao="pendentes"):
    """Editais pendentes ou arquivados (descartados), do mais novo para o mais antigo."""
    filtro = FILTRO_SITUACAO_TRIAGEM[situacao]
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(f"SELECT * FROM editais WHERE {filtro} ORDER BY id DESC")
        linhas = cur.fetchall()
    for linha in linhas:
        linha.pop("resumo_completo", None)  # JSON bruto da IA: pesado e inútil na listagem
        _formatar_prazos(linha)
    return linhas


def contar_editais_triagem(conn):
    with conn.cursor() as cur:
        cur.execute(
            "SELECT COUNT(*) FILTER (WHERE em_triagem), "
            "COUNT(*) FILTER (WHERE NOT em_triagem AND isarquivado) FROM editais"
        )
        pendentes, arquivados = cur.fetchone()
        return {"pendentes": pendentes, "arquivados": arquivados}


class LinkDuplicado(Exception):
    """Já existe um edital com o mesmo link do PDF (edital_link é UNIQUE)."""


def colunas_editais(conn):
    with conn.cursor() as cur:
        cur.execute("SELECT * FROM editais LIMIT 0")
        return [c.name for c in cur.description]


def _valores_triagem(campos: dict, colunas):
    """Normaliza os campos editáveis da triagem. Campos fora da lista permitida ou
    que não existem na tabela deste banco são ignorados."""
    valores = {}
    for campo, valor in campos.items():
        if campo not in colunas:
            continue
        if campo in CAMPOS_JSON_TRIAGEM:
            valores[campo] = Json(valor if valor is not None else [])
        elif campo in CAMPOS_PRAZO:
            valores[campo] = _prazo_para_banco(campo, valor, estrito=True)
        elif campo in CAMPOS_TEXTO_TRIAGEM:
            valores[campo] = (valor or "").strip() or None
    return valores


def criar_edital_triagem(conn, campos: dict):
    """Cadastra manualmente um edital, que entra nos pendentes da triagem."""
    valores = _valores_triagem(campos, colunas_editais(conn))
    nomes = list(valores)
    sql = (
        f"INSERT INTO editais ({', '.join(nomes + ['em_triagem'])}) "
        f"VALUES ({', '.join(f'%({n})s' for n in nomes)}, TRUE) RETURNING *"
    )
    try:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(sql, valores)
            novo = cur.fetchone()
    except errors.UniqueViolation:
        conn.rollback()
        raise LinkDuplicado()
    conn.commit()
    return _formatar_prazos(novo)


def atualizar_edital_triagem(conn, edital_id, campos: dict, publicado: bool = False):
    """Atualiza os campos editáveis de um edital em triagem (ou, com `publicado=True`,
    de um edital já aceito). Retorna o edital atualizado, ou None se ele não está
    na situação esperada. Campos que não existem na tabela deste banco são ignorados."""
    condicao = "NOT em_triagem AND NOT isarquivado" if publicado else "em_triagem"
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            f"SELECT * FROM editais WHERE id = %s AND {condicao} FOR UPDATE",
            (edital_id,),
        )
        atual = cur.fetchone()
        if atual is None:
            conn.rollback()
            return None

        try:
            valores = _valores_triagem(campos, atual)
        except DataInvalida:
            conn.rollback()
            raise
        if valores:
            sets = ", ".join(f"{campo} = %({campo})s" for campo in valores)
            valores["id"] = edital_id
            try:
                cur.execute(f"UPDATE editais SET {sets} WHERE id = %(id)s RETURNING *", valores)
            except errors.UniqueViolation:
                conn.rollback()
                raise LinkDuplicado()
            atual = cur.fetchone()
    conn.commit()
    return _formatar_prazos(atual)


def decidir_triagem(conn, edital_id, aceitar: bool, motivo=None):
    """Aceita (vai para a lista normal) ou descarta (vai para arquivados) um edital em triagem.

    `motivo` é guardado só no descarte (indicadores do dashboard).
    """
    with conn.cursor() as cur:
        cur.execute(
            # o aceite inicia o prazo interno de submissão de projetos
            "UPDATE editais SET em_triagem = FALSE, isarquivado = %s, "
            "aceito_em = CASE WHEN %s THEN now() ELSE aceito_em END, "
            "motivo_descarte = %s "
            "WHERE id = %s AND em_triagem RETURNING id",
            (not aceitar, aceitar, None if aceitar else (motivo or None), edital_id),
        )
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None


def salvar_curadoria(conn, edital_id, dados: dict):
    """Grava o formulário de curadoria de um edital em triagem. Retorna o que foi
    gravado, ou None se o edital não está em triagem."""
    with conn.cursor() as cur:
        cur.execute(
            "UPDATE editais SET curadoria = %s WHERE id = %s AND em_triagem RETURNING curadoria",
            (Json(dados), edital_id),
        )
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None


def salvar_curadoria_ia(conn, edital_id, avaliacao: dict):
    with conn.cursor() as cur:
        cur.execute(
            "UPDATE editais SET curadoria_ia = %s, curadoria_ia_em = now() WHERE id = %s RETURNING id",
            (Json(avaliacao), edital_id),
        )
        linha = cur.fetchone()
    conn.commit()
    return linha is not None


def desarquivar_edital_triagem(conn, edital_id):
    """Devolve um edital descartado para a triagem, para ser revisado de novo."""
    with conn.cursor() as cur:
        cur.execute(
            "UPDATE editais SET em_triagem = TRUE, isarquivado = FALSE, motivo_descarte = NULL "
            "WHERE id = %s AND NOT em_triagem AND isarquivado RETURNING id",
            (edital_id,),
        )
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None


def adicionar_arquivo_edital(conn, edital_id, nome_arquivo, caminho_arquivo, tamanho_bytes=None):
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO edital_arquivos (edital_id, nome_arquivo, caminho_arquivo, tamanho_bytes) "
            "VALUES (%s, %s, %s, %s) RETURNING id",
            (edital_id, nome_arquivo, caminho_arquivo, tamanho_bytes),
        )
        novo_id = cur.fetchone()[0]
    conn.commit()
    return novo_id


def listar_arquivos_edital(conn, edital_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            "SELECT id, edital_id, nome_arquivo, tamanho_bytes, enviado_em "
            "FROM edital_arquivos WHERE edital_id = %s ORDER BY id",
            (edital_id,),
        )
        return cur.fetchall()


def buscar_arquivo_edital(conn, arquivo_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("SELECT * FROM edital_arquivos WHERE id = %s", (arquivo_id,))
        return cur.fetchone()


def remover_arquivo_edital(conn, edital_id, arquivo_id):
    """Remove o registro e devolve o caminho no disco (para o chamador apagar o arquivo)."""
    with conn.cursor() as cur:
        cur.execute(
            "DELETE FROM edital_arquivos WHERE id = %s AND edital_id = %s RETURNING caminho_arquivo",
            (arquivo_id, edital_id),
        )
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None


def criar_usuario(conn, email, senha_hash, tags, cargo="COLABORADOR", nome=None):
    tags_validas = {
        "Inovação", "Empreendedorismo", "Biotecnologia", "Sustentabilidade",
        "Industrial", "Marketing", "Computação", "Mecânica", "Elétrica",
    }
    invalidas = [t for t in tags if t not in tags_validas]
    if invalidas:
        raise ValueError(f"Tags inválidas: {invalidas}")
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO usuarios (email, senha_hash, tag, cargo, nome) VALUES (%s, %s, %s, %s, %s) RETURNING id",
            (email, senha_hash, tags, cargo, nome),
        )
        novo_id = cur.fetchone()[0]
    conn.commit()
    return novo_id

def criar_pesquisador_externo(conn, nome, email, senha_hash, instituicao, cadastrado_por):
    """Insere o pesquisador externo SEM confirmar a transação: quem chama faz o
    commit depois de enviar o e-mail com a senha (ou o rollback, se o envio falhar)."""
    with conn.cursor() as cur:
        cur.execute(
            """INSERT INTO usuarios (email, senha_hash, tag, cargo, nome, instituicao, cadastrado_por)
               VALUES (%s, %s, '{}', 'PESQUISADOR_EXTERNO', %s, %s, %s) RETURNING id""",
            (email, senha_hash, nome, instituicao, cadastrado_por),
        )
        return cur.fetchone()[0]


def atualizar_foto_perfil(conn, usuario_id, caminho_arquivo):
    with conn.cursor() as cur:
        cur.execute(
            "UPDATE usuarios SET foto_perfil = %s WHERE id = %s RETURNING id",
            (caminho_arquivo, usuario_id),
        )
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None


def buscar_usuario(conn, email):
    """Busca pelo e-mail sem diferenciar maiúsculas/minúsculas."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("SELECT * FROM usuarios WHERE lower(email) = lower(%s)", (email,))
        return cur.fetchone()

def buscar_usuario_por_id(conn, usuario_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("SELECT * FROM usuarios WHERE id = %s", (usuario_id,))
        return cur.fetchone()

def atualizar_dados_usuario(conn, usuario_id, nome, email, senha_hash=None):
    """Atualiza nome/e-mail (e a senha, se vier o hash). Mantém o nome nas equipes em dia."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """UPDATE usuarios
               SET nome = %s, email = %s, senha_hash = COALESCE(%s, senha_hash)
               WHERE id = %s
               RETURNING id, nome, email, tag, cargo""",
            (nome, email, senha_hash, usuario_id),
        )
        usuario = cur.fetchone()
        if usuario:
            # a lista de membros dos projetos guarda uma cópia do nome
            cur.execute("UPDATE projeto_membros SET nome = %s WHERE usuario_id = %s", (nome, usuario_id))
            cur.execute("UPDATE projetos SET coordenador = %s WHERE coordenador_id = %s", (nome, usuario_id))
    conn.commit()
    return usuario


def atualizar_areas_usuario(conn, usuario_id, areas):
    """Troca as áreas de interesse do usuário (usadas nas notificações de novos editais)."""
    with conn.cursor() as cur:
        cur.execute("UPDATE usuarios SET tag = %s WHERE id = %s RETURNING tag", (areas, usuario_id))
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None


def buscar_usuarios_por_nome(conn, termo):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            "SELECT id, nome, cargo, instituicao FROM usuarios WHERE nome ILIKE %s ORDER BY nome LIMIT 10",
            (f"%{termo}%",),
        )
        return cur.fetchall()


# ---------------------------------------------------------------------------
# Projetos
# ---------------------------------------------------------------------------

class UsuariosInexistentes(Exception):
    def __init__(self, ids):
        super().__init__(f"Usuários não encontrados: {', '.join(map(str, ids))}")
        self.ids = ids


def criar_projeto(conn, projeto, membros=(), salvar_arquivos=None):
    """Cria o projeto com a equipe e os arquivos numa transação só: se qualquer
    parte falhar, nada fica gravado (o chamador apaga do disco o que já salvou).

    - o solicitante entra automaticamente na equipe;
    - `membros`: ids dos demais integrantes (todos precisam existir);
    - `salvar_arquivos(projeto_id)`: grava os arquivos em disco e devolve
      [(nome_original, caminho, tamanho)], registrados junto com o projeto.
    """
    sql = """
        INSERT INTO projetos(
            nome, descricao, solicitante_id, coordenador_id, coordenador, valor, previsao_inicio,
            previsao_termino, edital_id, repasse_recurso, ods, areas_interesse
        ) VALUES(
            %(nome)s, %(descricao)s, %(solicitante_id)s, %(coordenador_id)s,
            (SELECT nome FROM usuarios WHERE id = %(coordenador_id)s),
            %(valor)s, %(previsao_inicio)s, %(previsao_termino)s, %(edital_id)s,
            %(repasse_recurso)s, %(ods)s, %(areas_interesse)s
        )
        RETURNING id;
    """
    params = {
        "nome": projeto["nome"],
        "descricao": projeto.get("descricao"),
        "solicitante_id": projeto["solicitante_id"],
        "coordenador_id": projeto["coordenador_id"],
        "valor": projeto.get("valor"),
        "previsao_inicio": projeto.get("previsao_inicio"),
        "previsao_termino": projeto.get("previsao_termino"),
        "edital_id": projeto["edital_id"],
        "repasse_recurso": projeto.get("repasse_recurso"),
        "ods": projeto.get("ods") or [],
        "areas_interesse": projeto.get("areas_interesse") or [],
    }
    solicitante_id = projeto["solicitante_id"]
    outros = [m for m in dict.fromkeys(membros) if m != solicitante_id]
    try:
        with conn.cursor(row_factory=dict_row) as cur:
            if outros:
                cur.execute("SELECT id FROM usuarios WHERE id = ANY(%s)", (outros,))
                existentes = {r["id"] for r in cur.fetchall()}
                faltando = [m for m in outros if m not in existentes]
                if faltando:
                    raise UsuariosInexistentes(faltando)

            cur.execute(sql, params)
            novo_id = cur.fetchone()["id"]

            cur.execute(
                """INSERT INTO projeto_membros (projeto_id, usuario_id, nome)
                   SELECT %s, id, nome FROM usuarios WHERE id = ANY(%s)
                   ON CONFLICT (projeto_id, usuario_id) DO NOTHING""",
                (novo_id, [solicitante_id] + outros),
            )

            cur.execute("SELECT nome FROM usuarios WHERE id = %s", (solicitante_id,))
            solicitante = cur.fetchone()
            nome_solicitante = solicitante["nome"] if solicitante else "alguém"
            cur.execute(
                """INSERT INTO projeto_historico (projeto_id, tipo, usuario_id, mensagem)
                   VALUES (%s, 'evento', %s, %s)""",
                (novo_id, solicitante_id, f"Projeto criado por {nome_solicitante}.")
            )

            for usuario_id in outros:
                _notificar_projeto(
                    cur, [usuario_id], novo_id,
                    f"**{nome_solicitante}** adicionou você à equipe do projeto **{projeto['nome']}**.",
                    "equipe",
                )

            # os gerentes avaliam o projeto: ficam sabendo na hora, não só quando atrasa
            cur.execute("SELECT titulo, codigo FROM editais WHERE id = %s", (projeto["edital_id"],))
            edital = cur.fetchone() or {}
            referencia = f"Edital N° {edital['codigo']}" if edital.get("codigo") else f"edital {edital.get('titulo', '')}"
            _notificar_projeto(
                cur, [g for g in _todos_gerentes(cur) if g != solicitante_id], novo_id,
                f"**{nome_solicitante}** submeteu o projeto **{projeto['nome']}** ({referencia}). "
                f"O prazo para avaliar é de {DIAS_PARA_AVALIACAO} dias.",
                "projeto_submetido",
            )
            if projeto["coordenador_id"] != solicitante_id:
                _notificar_projeto(
                    cur, [projeto["coordenador_id"]], novo_id,
                    f"**{nome_solicitante}** indicou você como coordenador do projeto **{projeto['nome']}**.",
                    "coordenador",
                )

            if salvar_arquivos is not None:
                for nome_arquivo, caminho, tamanho in salvar_arquivos(novo_id):
                    cur.execute(
                        """INSERT INTO projeto_arquivos (projeto_id, nome_arquivo, caminho_arquivo, tamanho_bytes)
                           VALUES (%s, %s, %s, %s)""",
                        (novo_id, nome_arquivo, caminho, tamanho),
                    )
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return novo_id


def listar_projetos(conn, usuario_id=None, edital_id=None):
    sql = f"""
        SELECT p.*, u.nome AS solicitante_nome, {PRAZO_AVALIACAO_SQL}
        FROM projetos p
        LEFT JOIN usuarios u ON u.id = p.solicitante_id
    """
    condicoes = []
    params = []
    if usuario_id is not None:
        condicoes.append("p.solicitante_id = %s")
        params.append(usuario_id)
    if edital_id is not None:
        condicoes.append("p.edital_id = %s")
        params.append(edital_id)
    if condicoes:
        sql += " WHERE " + " AND ".join(condicoes)
    sql += " ORDER BY p.id DESC"
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def listar_meus_projetos(conn, usuario_id):
    with conn.cursor(row_factory=dict_row) as cur:
        # projetos onde o usuário é o solicitante
        cur.execute(
            f"""
            SELECT p.id, p.nome, p.criado_em, p.status, p.valor, p.areas_interesse,
                   e.codigo AS edital_codigo, e.titulo AS edital_titulo, e.organizacao AS edital_organizacao,
                   {PRAZO_AVALIACAO_SQL}
            FROM projetos p
            LEFT JOIN editais e ON e.id = p.edital_id
            WHERE p.solicitante_id = %s
            ORDER BY p.criado_em DESC
            """,
            (usuario_id,),
        )
        como_solicitante = cur.fetchall()

        # projetos onde o usuário é membro (mas não o solicitante)
        cur.execute(
            f"""
            SELECT p.id, p.nome, p.criado_em, p.status, p.valor, p.areas_interesse,
                   e.codigo AS edital_codigo, e.titulo AS edital_titulo, e.organizacao AS edital_organizacao,
                   {PRAZO_AVALIACAO_SQL}
            FROM projetos p
            INNER JOIN projeto_membros pm ON pm.projeto_id = p.id
            LEFT JOIN editais e ON e.id = p.edital_id
            WHERE pm.usuario_id = %s AND p.solicitante_id != %s
            ORDER BY p.criado_em DESC
            """,
            (usuario_id, usuario_id),
        )
        como_membro = cur.fetchall()

    return {
        "como_solicitante": como_solicitante,
        "como_membro": como_membro,
    }


def buscar_projeto(conn, projeto_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            f"""
            SELECT p.*, u.nome AS solicitante_nome, {PRAZO_AVALIACAO_SQL}
            FROM projetos p
            LEFT JOIN usuarios u ON u.id = p.solicitante_id
            WHERE p.id = %s
            """,
            (projeto_id,),
        )
        return cur.fetchone()


def atualizar_projeto(conn, projeto_id, dados):
    """Atualiza só os campos presentes em `dados` (o chamador manda apenas o que
    veio na requisição). None limpa o campo, quando a coluna permite."""
    campos_permitidos = {
        "nome", "descricao", "coordenador_id", "valor", "previsao_inicio", "previsao_termino", "status",
        "repasse_recurso", "ods", "areas_interesse",
    }
    usuario_id_ator = dados.get("usuario_id")  # não faz parte de campos_permitidos, então não vai pro UPDATE
    atualizacoes = {k: v for k, v in dados.items() if k in campos_permitidos}
    # colunas NOT NULL: None não faz sentido (a API já recusa nome/coordenador/status vazios)
    for lista in ("ods", "areas_interesse"):
        if lista in atualizacoes and atualizacoes[lista] is None:
            atualizacoes[lista] = []
    for obrigatorio in ("nome", "status", "coordenador_id"):
        if obrigatorio in atualizacoes and atualizacoes[obrigatorio] is None:
            del atualizacoes[obrigatorio]
    # O motivo acompanha a mudança de status: só vale para "arquivado" e é limpo nos demais.
    motivo = (dados.get("motivo_arquivamento") or "").strip() or None
    if "status" in atualizacoes:
        atualizacoes["motivo_arquivamento"] = motivo if atualizacoes["status"] == "arquivado" else None
    if not atualizacoes:
        return buscar_projeto(conn, projeto_id)

    set_clause = ", ".join(f"{campo} = %({campo})s" for campo in atualizacoes)
    if "coordenador_id" in atualizacoes:
        # guarda também o nome (exibido se o usuário for removido)
        set_clause += ", coordenador = (SELECT nome FROM usuarios WHERE id = %(coordenador_id)s)"
    sql = f"UPDATE projetos SET {set_clause} WHERE id = %(id)s RETURNING id, nome, solicitante_id;"
    atualizacoes["id"] = projeto_id

    try:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute("SELECT status, coordenador_id FROM projetos WHERE id = %s FOR UPDATE", (projeto_id,))
            antes = cur.fetchone()
            cur.execute(sql, atualizacoes)
            projeto = cur.fetchone()

            novo_coordenador = atualizacoes.get("coordenador_id")
            if (
                projeto and antes and novo_coordenador
                and novo_coordenador != antes["coordenador_id"] and novo_coordenador != usuario_id_ator
            ):
                _notificar_projeto(
                    cur, [novo_coordenador], projeto_id,
                    f"**{_nome_usuario(cur, usuario_id_ator, 'Alguém')}** indicou você como coordenador "
                    f"do projeto **{projeto['nome']}**.",
                    "coordenador",
                )

            novo_status = atualizacoes.get("status")
            if projeto and antes and novo_status and novo_status != antes["status"]:
                _registrar_mudanca_de_status(cur, projeto, novo_status, motivo, usuario_id_ator)
        conn.commit()
        return projeto["id"] if projeto else None
    except Exception:
        conn.rollback()
        raise


def _nome_usuario(cur, usuario_id, padrao="um gerente"):
    if not usuario_id:
        return padrao
    cur.execute("SELECT nome FROM usuarios WHERE id = %s", (usuario_id,))
    linha = cur.fetchone()
    nome = (linha["nome"] if isinstance(linha, dict) else linha[0]) if linha else None
    return nome or padrao


def _registrar_mudanca_de_status(cur, projeto, novo_status, motivo, ator_id):
    """Evento no histórico (com o nome de quem mudou) e aviso para a equipe."""
    nome_ator = _nome_usuario(cur, ator_id)
    if novo_status == "pendente":
        evento = f"Projeto voltou para avaliação por {nome_ator}."
        aviso = f"O projeto **{projeto['nome']}** voltou para avaliação."
    else:
        evento = f"Projeto {novo_status} por {nome_ator}."
        if novo_status == "aprovado":
            aviso = f"Parabéns! O projeto **{projeto['nome']}** foi aprovado por {nome_ator}."
        else:
            aviso = f"O projeto **{projeto['nome']}** foi arquivado por {nome_ator}."
        if novo_status == "arquivado" and motivo:
            evento += f" Motivo: {motivo}."
            aviso += f" Motivo: {motivo}."
    cur.execute(
        """INSERT INTO projeto_historico (projeto_id, tipo, usuario_id, mensagem)
           VALUES (%s, 'evento', %s, %s)""",
        (projeto["id"], ator_id, evento),
    )
    _notificar_projeto(cur, _equipe(cur, projeto["id"], excluir=ator_id), projeto["id"], aviso, "status_projeto")


def _equipe(cur, projeto_id, excluir=None):
    """Ids do solicitante e dos membros do projeto."""
    cur.execute(
        """SELECT solicitante_id FROM projetos WHERE id = %(p)s AND solicitante_id IS NOT NULL
           UNION
           SELECT usuario_id FROM projeto_membros WHERE projeto_id = %(p)s""",
        {"p": projeto_id},
    )
    ids = [r["solicitante_id"] if isinstance(r, dict) else r[0] for r in cur.fetchall()]
    return sorted(i for i in ids if i != excluir)


def _todos_gerentes(cur):
    cur.execute("SELECT id FROM usuarios WHERE cargo = 'GERENTE'")
    return [r["id"] if isinstance(r, dict) else r[0] for r in cur.fetchall()]


def _notificar_projeto(cur, usuario_ids, projeto_id, mensagem, tipo, link=None):
    for usuario_id in dict.fromkeys(usuario_ids):
        cur.execute(
            """INSERT INTO notificacoes (usuario_id, projeto_id, mensagem, tipo, link)
               VALUES (%s, %s, %s, %s, %s)""",
            (usuario_id, projeto_id, mensagem, tipo, link or f"/projetos/{projeto_id}"),
        )


def deletar_projeto(conn, projeto_id, ator_id=None):
    """Apaga o projeto. O banco apaga em cascata membros, arquivos, histórico e
    notificações. A equipe (menos quem excluiu) recebe um aviso sem vínculo com o
    projeto, que deixa de existir.

    Devolve (id, caminhos dos arquivos em disco que ficaram órfãos), ou (None, []).
    """
    with conn.cursor() as cur:
        cur.execute("SELECT nome FROM projetos WHERE id = %s", (projeto_id,))
        linha = cur.fetchone()
        if linha:
            nome_ator = _nome_usuario(cur, ator_id, "alguém")
            for usuario_id in _equipe(cur, projeto_id, excluir=ator_id):
                cur.execute(
                    "INSERT INTO notificacoes (usuario_id, mensagem, tipo) VALUES (%s, %s, 'projeto_excluido')",
                    (usuario_id, f"O projeto **{linha[0]}**, do qual você fazia parte, foi excluído por {nome_ator}."),
                )
        cur.execute(_SQL_ARQUIVOS_DE_PROJETOS, {"ids": [projeto_id]})
        caminhos = [r[0] for r in cur.fetchall()]
        cur.execute("DELETE FROM projetos WHERE id = %s RETURNING id", (projeto_id,))
        linha = cur.fetchone()
    conn.commit()
    return (linha[0], caminhos) if linha else (None, [])

# ---------------------------------------------------------------------------
# Membros do projeto (sub-recurso de projetos)
# ---------------------------------------------------------------------------

def adicionar_membro(conn, projeto_id, usuario_id):
    with conn.cursor(row_factory=dict_row) as cur:
        # já é membro? retorna a linha existente, sem erro
        cur.execute(
            "SELECT id, projeto_id, usuario_id, nome FROM projeto_membros WHERE projeto_id = %s AND usuario_id = %s",
            (projeto_id, usuario_id),
        )
        existente = cur.fetchone()
        if existente:
            return existente  # já era membro, nada a fazer

        cur.execute(
            """
            INSERT INTO projeto_membros (projeto_id, usuario_id, nome)
            SELECT %s, id, nome FROM usuarios WHERE id = %s
            ON CONFLICT (projeto_id, usuario_id) DO NOTHING
            RETURNING id, projeto_id, usuario_id, nome
            """,
            (projeto_id, usuario_id),
        )
        novo = cur.fetchone()

        if novo:
            cur.execute("SELECT nome, solicitante_id AS criador_id FROM projetos WHERE id = %s", (projeto_id,))
            projeto = cur.fetchone()
            if projeto and usuario_id != projeto["criador_id"]:
                _notificar_projeto(
                    cur, [usuario_id], projeto_id,
                    f"Você foi adicionado à equipe do projeto **{projeto['nome']}**.", "equipe",
                )
    conn.commit()
    return novo


def listar_membros(conn, projeto_id):
    """Equipe do projeto; o solicitante vem primeiro (eh_solicitante = true)."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """SELECT m.*, (m.usuario_id = p.solicitante_id) AS eh_solicitante,
                      u.cargo, u.instituicao
               FROM projeto_membros m
               JOIN projetos p ON p.id = m.projeto_id
               LEFT JOIN usuarios u ON u.id = m.usuario_id
               WHERE m.projeto_id = %s
               ORDER BY (m.usuario_id = p.solicitante_id) DESC, m.id""",
            (projeto_id,),
        )
        return cur.fetchall()


def buscar_membro(conn, projeto_id, membro_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """SELECT m.*, (m.usuario_id = p.solicitante_id) AS eh_solicitante
               FROM projeto_membros m JOIN projetos p ON p.id = m.projeto_id
               WHERE m.id = %s AND m.projeto_id = %s""",
            (membro_id, projeto_id),
        )
        return cur.fetchone()


def remover_membro(conn, projeto_id, membro_id, ator_id=None):
    """Tira o integrante da equipe e avisa a pessoa (se não foi ela mesma que saiu)."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """DELETE FROM projeto_membros m USING projetos p
               WHERE m.id = %s AND m.projeto_id = %s AND p.id = m.projeto_id
               RETURNING m.id, m.usuario_id, p.nome""",
            (membro_id, projeto_id),
        )
        linha = cur.fetchone()
        if linha and linha["usuario_id"] != ator_id:
            cur.execute("SELECT cargo FROM usuarios WHERE id = %s", (linha["usuario_id"],))
            externo = (cur.fetchone() or {}).get("cargo") == "PESQUISADOR_EXTERNO"
            _notificar_projeto(
                cur, [linha["usuario_id"]], projeto_id,
                f"**{_nome_usuario(cur, ator_id, 'Alguém')}** removeu você da equipe do projeto **{linha['nome']}**.",
                "equipe_removido",
                # pesquisador externo deixa de ter acesso ao projeto: a notificação não leva a ele
                link="/perfil" if externo else None,
            )
    conn.commit()
    return linha["id"] if linha else None


# ---------------------------------------------------------------------------
# Arquivos do projeto (sub-recurso de projetos)
# ---------------------------------------------------------------------------

def adicionar_arquivo(conn, projeto_id, nome_arquivo, caminho_arquivo, tamanho_bytes=None):
    sql = """
        INSERT INTO projeto_arquivos (projeto_id, nome_arquivo, caminho_arquivo, tamanho_bytes)
        VALUES (%s, %s, %s, %s)
        RETURNING id;
    """
    with conn.cursor() as cur:
        cur.execute(sql, (projeto_id, nome_arquivo, caminho_arquivo, tamanho_bytes))
        novo_id = cur.fetchone()[0]
    conn.commit()
    return novo_id


def listar_arquivos(conn, projeto_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            "SELECT * FROM projeto_arquivos WHERE projeto_id = %s ORDER BY id",
            (projeto_id,),
        )
        return cur.fetchall()
    
def buscar_arquivo(conn, arquivo_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            "SELECT * FROM projeto_arquivos WHERE id = %s",
            (arquivo_id,),
        )
        return cur.fetchone()


def remover_arquivo(conn, projeto_id, arquivo_id):
    """Remove o registro e devolve o caminho no disco (para o chamador apagar o arquivo)."""
    with conn.cursor() as cur:
        cur.execute(
            "DELETE FROM projeto_arquivos WHERE id = %s AND projeto_id = %s RETURNING caminho_arquivo",
            (arquivo_id, projeto_id),
        )
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None

# ---------------------------------------------------------------------------
# Histórico do projeto (sub-recurso de projetos)
# ---------------------------------------------------------------------------

STATUS_ALTERACOES = "alteracoes_solicitadas"


def _trecho(texto, limite=80):
    texto = " ".join((texto or "").split())
    return texto if len(texto) <= limite else texto[:limite - 1].rstrip() + "…"


def listar_historico(conn, projeto_id: int, com_mensagens: bool = True):
    """Eventos, solicitações de alteração e reenvios, com os anexos de cada item.
    Sem `com_mensagens` (quem não é da equipe nem gerente), só os eventos."""
    tipos = ("evento", "solicitacao", "reenvio") if com_mensagens else ("evento",)
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT h.id, h.projeto_id, h.tipo, h.mensagem, h.criado_em,
                   u.id AS usuario_id, u.nome AS usuario_nome, u.cargo AS usuario_cargo,
                   COALESCE(
                       (SELECT json_agg(json_build_object('id', a.id, 'nome_arquivo', a.nome_arquivo,
                                                          'tamanho_bytes', a.tamanho_bytes) ORDER BY a.id)
                          FROM projeto_historico_anexos a WHERE a.historico_id = h.id),
                       '[]'::json) AS anexos
            FROM projeto_historico h
            LEFT JOIN usuarios u ON u.id = h.usuario_id
            WHERE h.projeto_id = %s AND h.tipo = ANY(%s)
            ORDER BY h.criado_em ASC, h.id ASC
            """,
            (projeto_id, list(tipos)),
        )
        return cur.fetchall()


def _gravar_item_historico(cur, projeto_id, tipo, usuario_id, mensagem, anexos):
    cur.execute(
        """INSERT INTO projeto_historico (projeto_id, tipo, usuario_id, mensagem)
           VALUES (%s, %s, %s, %s) RETURNING id, criado_em""",
        (projeto_id, tipo, usuario_id, mensagem),
    )
    item = cur.fetchone()
    for nome, caminho, tamanho in anexos:
        cur.execute(
            """INSERT INTO projeto_historico_anexos (historico_id, nome_arquivo, caminho_arquivo, tamanho_bytes)
               VALUES (%s, %s, %s, %s)""",
            (item["id"], nome, caminho, tamanho),
        )
    return item


class SituacaoInvalida(Exception):
    """O projeto não está na situação que a ação exige (ex.: já foi decidido)."""


def solicitar_alteracoes(conn, projeto_id, gerente_id, mensagem, salvar_anexos):
    """O gerente pede alterações: grava a solicitação (com anexos), muda a situação
    para 'alteracoes_solicitadas' e avisa a equipe. `salvar_anexos(item_id)` grava
    os arquivos em disco e devolve [(nome, caminho, tamanho)]. Tudo ou nada."""
    try:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute("SELECT id, nome, status FROM projetos WHERE id = %s FOR UPDATE", (projeto_id,))
            projeto = cur.fetchone()
            if projeto is None:
                raise LookupError("Projeto não encontrado")
            if projeto["status"] != "pendente":
                raise SituacaoInvalida("Só é possível solicitar alterações em projetos pendentes.")
            item = _gravar_item_historico(cur, projeto_id, "solicitacao", gerente_id, mensagem, salvar_anexos())
            cur.execute(
                "UPDATE projetos SET status = %s, motivo_arquivamento = NULL WHERE id = %s",
                (STATUS_ALTERACOES, projeto_id),
            )
            autor = _nome_usuario(cur, gerente_id)
            _notificar_projeto(
                cur, _equipe(cur, projeto_id, excluir=gerente_id), projeto_id,
                f"**{autor}** solicitou alterações no projeto **{projeto['nome']}**: \"{_trecho(mensagem)}\"",
                "solicitacao_alteracao",
            )
        conn.commit()
        return item
    except Exception:
        conn.rollback()
        raise


def reenviar_projeto(conn, projeto_id, usuario_id, mensagem, salvar_anexos):
    """A equipe submete o projeto de novo depois das alterações: grava o reenvio
    (mensagem opcional e anexos), volta para 'pendente' com novo prazo de avaliação
    e avisa os gerentes que pediram as alterações (ou todos, se não houver)."""
    try:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute("SELECT id, nome, status FROM projetos WHERE id = %s FOR UPDATE", (projeto_id,))
            projeto = cur.fetchone()
            if projeto is None:
                raise LookupError("Projeto não encontrado")
            if projeto["status"] != STATUS_ALTERACOES:
                raise SituacaoInvalida("Este projeto não está aguardando alterações.")
            autor = _nome_usuario(cur, usuario_id, "Alguém")
            item = _gravar_item_historico(
                cur, projeto_id, "reenvio", usuario_id, mensagem or "", salvar_anexos()
            )
            cur.execute(
                """UPDATE projetos SET status = 'pendente', submetido_em = now(),
                          alerta_avaliacao_enviado = FALSE
                   WHERE id = %s""",
                (projeto_id,),
            )
            cur.execute(
                """SELECT DISTINCT usuario_id FROM projeto_historico
                   WHERE projeto_id = %s AND tipo = 'solicitacao' AND usuario_id IS NOT NULL""",
                (projeto_id,),
            )
            gerentes = [r["usuario_id"] for r in cur.fetchall()] or _todos_gerentes(cur)
            texto = f"**{autor}** submeteu novamente o projeto **{projeto['nome']}** com as alterações solicitadas."
            if mensagem:
                texto += f" \"{_trecho(mensagem)}\""
            destinatarios = [u for u in gerentes + _equipe(cur, projeto_id) if u != usuario_id]
            _notificar_projeto(cur, destinatarios, projeto_id, texto, "reenvio_projeto")
        conn.commit()
        return item
    except Exception:
        conn.rollback()
        raise


def buscar_anexo_historico(conn, anexo_id: int):
    """Anexo de uma solicitação/reenvio, com o projeto a que pertence."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """SELECT a.*, h.projeto_id FROM projeto_historico_anexos a
               JOIN projeto_historico h ON h.id = a.historico_id
               WHERE a.id = %s""",
            (anexo_id,),
        )
        return cur.fetchone()


def usuario_participa_do_projeto(conn, projeto_id: int, usuario_id: int) -> bool:
    """Solicitante ou membro da equipe (sem contar gerentes)."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT 1 FROM projetos WHERE id = %s AND solicitante_id = %s
            UNION
            SELECT 1 FROM projeto_membros WHERE projeto_id = %s AND usuario_id = %s
            """,
            (projeto_id, usuario_id, projeto_id, usuario_id),
        )
        return cur.fetchone() is not None


# ---------------------------------------------------------------------------
# Notificações
# ---------------------------------------------------------------------------

def listar_notificacoes(conn, usuario_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            "SELECT * FROM notificacoes WHERE usuario_id = %s ORDER BY atualizado_em DESC LIMIT 30",
            (usuario_id,),
        )
        return cur.fetchall()


def marcar_notificacao_lida(conn, notificacao_id, usuario_id):
    with conn.cursor() as cur:
        cur.execute(
            "UPDATE notificacoes SET lida = TRUE WHERE id = %s AND usuario_id = %s RETURNING id",
            (notificacao_id, usuario_id),
        )
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None

# --- Notificações de editais -------------------------------------------------

# Editais novos que chegam à triagem dentro desta janela (contada a partir da
# primeira notificação do grupo) viram uma única notificação, enquanto ela não for lida.
JANELA_AGRUPAMENTO_TRIAGEM = "1 hour"

_NUMEROS_POR_EXTENSO = {
    2: "Dois", 3: "Três", 4: "Quatro", 5: "Cinco", 6: "Seis",
    7: "Sete", 8: "Oito", 9: "Nove", 10: "Dez",
}


def _mensagem_editais_triagem(quantidade, titulo):
    if quantidade == 1:
        return f"Um novo edital foi cadastrado e aguarda triagem: **{titulo}**."
    numero = _NUMEROS_POR_EXTENSO.get(quantidade, str(quantidade))
    return f"**{numero} novos editais** foram cadastrados e aguardam triagem."


def notificar_edital_em_triagem(conn, titulo, criador_id=None):
    """Avisa os gerentes que um edital entrou na triagem (pipeline ou cadastro
    manual). Quem cadastrou manualmente não é notificado. Se o gerente já tem
    uma notificação não lida deste tipo criada há menos de 1 hora, ela é
    atualizada ("Dois novos editais...") em vez de criar outra."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            "SELECT id FROM usuarios WHERE cargo = 'GERENTE' AND id IS DISTINCT FROM %s",
            (criador_id,),
        )
        gerentes = [linha["id"] for linha in cur.fetchall()]
        for gerente_id in gerentes:
            cur.execute(
                f"""SELECT id, quantidade FROM notificacoes
                    WHERE usuario_id = %s AND tipo = 'editais_triagem' AND NOT lida
                      AND criado_em > now() - interval '{JANELA_AGRUPAMENTO_TRIAGEM}'
                    ORDER BY criado_em DESC LIMIT 1
                    FOR UPDATE""",
                (gerente_id,),
            )
            grupo = cur.fetchone()
            if grupo:
                quantidade = grupo["quantidade"] + 1
                cur.execute(
                    """UPDATE notificacoes
                       SET quantidade = %s, mensagem = %s, atualizado_em = now()
                       WHERE id = %s""",
                    (quantidade, _mensagem_editais_triagem(quantidade, titulo), grupo["id"]),
                )
            else:
                cur.execute(
                    """INSERT INTO notificacoes (usuario_id, mensagem, tipo, link, quantidade)
                       VALUES (%s, %s, 'editais_triagem', '/editais-triagem', 1)""",
                    (gerente_id, _mensagem_editais_triagem(1, titulo)),
                )
    conn.commit()
    return len(gerentes)


def notificar_edital_aceito_por_area(conn, edital_id, aprovador_id=None):
    """Avisa gerentes e colaboradores que têm ao menos uma área de interesse em
    comum com as tags do edital aceito. Quem aceitou o edital não é notificado."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("SELECT titulo, tags FROM editais WHERE id = %s", (edital_id,))
        edital = cur.fetchone()
        tags_edital = edital and edital["tags"]
        if not isinstance(tags_edital, list) or not tags_edital:
            return 0

        cur.execute(
            """SELECT id, tag FROM usuarios
               WHERE cargo IN ('GERENTE', 'COLABORADOR')
                 AND tag && %s::text[]
                 AND id IS DISTINCT FROM %s""",
            (tags_edital, aprovador_id),
        )
        destinatarios = cur.fetchall()
        for usuario in destinatarios:
            comuns = [t for t in tags_edital if t in usuario["tag"]]
            areas = ", ".join(comuns)
            rotulo = "sua área de interesse" if len(comuns) == 1 else "suas áreas de interesse"
            cur.execute(
                """INSERT INTO notificacoes (usuario_id, mensagem, tipo, link, edital_id)
                   VALUES (%s, %s, 'edital_area', %s, %s)""",
                (
                    usuario["id"],
                    f"Novo edital em {rotulo} ({areas}): **{edital['titulo']}**.",
                    f"/editais/{edital_id}",
                    edital_id,
                ),
            )
    conn.commit()
    return len(destinatarios)


def alertar_avaliacoes_atrasadas(conn):
    """Avisa os gerentes sobre projetos pendentes cujo prazo de avaliação (2 dias
    após a submissão) terminou. Cada projeto gera alerta uma única vez; os
    atrasados encontrados na mesma rodada viram uma notificação só por gerente.
    Retorna quantos projetos foram alertados."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            f"""SELECT id, nome FROM projetos
                WHERE status = 'pendente' AND NOT alerta_avaliacao_enviado
                  AND submetido_em + interval '{DIAS_PARA_AVALIACAO} days' < now()
                ORDER BY submetido_em
                FOR UPDATE SKIP LOCKED"""
        )
        atrasados = cur.fetchall()
        if not atrasados:
            conn.commit()
            return 0

        if len(atrasados) == 1:
            projeto = atrasados[0]
            mensagem = (
                f"O prazo de {DIAS_PARA_AVALIACAO} dias para avaliar o projeto "
                f"**{projeto['nome']}** terminou."
            )
            link, projeto_id = f"/projetos/{projeto['id']}", projeto["id"]
        else:
            numero = _NUMEROS_POR_EXTENSO.get(len(atrasados), str(len(atrasados)))
            mensagem = (
                f"**{numero} projetos** passaram do prazo de {DIAS_PARA_AVALIACAO} dias "
                "para avaliação."
            )
            link, projeto_id = "/projetos", None

        cur.execute("SELECT id FROM usuarios WHERE cargo = 'GERENTE'")
        for gerente in cur.fetchall():
            cur.execute(
                """INSERT INTO notificacoes (usuario_id, projeto_id, mensagem, tipo, link)
                   VALUES (%s, %s, %s, 'avaliacao_atrasada', %s)""",
                (gerente["id"], projeto_id, mensagem, link),
            )
        cur.execute(
            "UPDATE projetos SET alerta_avaliacao_enviado = TRUE WHERE id = ANY(%s)",
            ([p["id"] for p in atrasados],),
        )
    conn.commit()
    return len(atrasados)


# ---------------------------------------------------------------------------
# Acessos e visualizações (indicadores de engajamento)
# ---------------------------------------------------------------------------

def registrar_acesso(conn, usuario_id):
    """Atualiza o último acesso do usuário (no máximo uma escrita a cada 5 minutos)."""
    with conn.cursor() as cur:
        cur.execute(
            "UPDATE usuarios SET ultimo_acesso = now() WHERE id = %s "
            "AND (ultimo_acesso IS NULL OR ultimo_acesso < now() - interval '5 minutes')",
            (usuario_id,),
        )
    conn.commit()


def registrar_visualizacao_edital(conn, edital_id, usuario_id):
    """Conta uma visualização do edital pelo usuário (ignora repetições em 30 minutos)."""
    with conn.cursor() as cur:
        cur.execute(
            """INSERT INTO edital_visualizacoes (edital_id, usuario_id)
               SELECT %(e)s, %(u)s
               WHERE EXISTS (SELECT 1 FROM usuarios WHERE id = %(u)s)
                 AND NOT EXISTS (
                     SELECT 1 FROM edital_visualizacoes
                     WHERE edital_id = %(e)s AND usuario_id = %(u)s
                       AND criado_em > now() - interval '30 minutes')""",
            {"e": edital_id, "u": usuario_id},
        )
    conn.commit()
    registrar_acesso(conn, usuario_id)


# ---------------------------------------------------------------------------
# Dashboard (diretoria)
# ---------------------------------------------------------------------------

def _um(cur, sql, params=()):
    cur.execute(sql, params)
    return cur.fetchone()


def _todos(cur, sql, params=()):
    cur.execute(sql, params)
    return cur.fetchall()


_RE_VALOR_REAIS = re.compile(
    r"R\$\s*([\d.]+(?:,\d+)?)\s*(mil(?:h(?:ão|ao|ões|oes))?|bilh(?:ão|ao|ões|oes))?",
    re.IGNORECASE,
)


def valor_financiamento(texto):
    """Maior valor em R$ citado no campo `financiamento` do edital (None se não houver).

    Exemplos: "R$ 500.000,00" -> 500000; "R$ 1 a R$ 2 milhões" -> 2000000;
    "Até R$ 150.000,00 por proposta" -> 150000.
    """
    if not texto:
        return None
    valores = []
    for numero, escala in _RE_VALOR_REAIS.findall(texto):
        try:
            v = float(numero.replace(".", "").replace(",", "."))
        except ValueError:
            continue
        escala = (escala or "").lower()
        if escala.startswith("bilh"):
            v *= 1_000_000_000
        elif escala.startswith("milh"):
            v *= 1_000_000
        elif escala == "mil":
            v *= 1_000
        valores.append(v)
    return max(valores) if valores else None


def dados_dashboard(conn):
    """Indicadores agregados de editais, recursos, projetos e performance para o dashboard."""
    with conn.cursor(row_factory=dict_row) as cur:
        # --- Editais ----------------------------------------------------------
        editais = _um(cur, """
            SELECT COUNT(*)                                                   AS monitorados,
                   COUNT(*) FILTER (WHERE em_triagem)                         AS em_triagem,
                   COUNT(*) FILTER (WHERE NOT em_triagem AND NOT isarquivado) AS divulgados,
                   COUNT(*) FILTER (WHERE NOT em_triagem AND isarquivado)     AS descartados
            FROM editais
        """)

        # --- Recursos: valor dos editais identificados (texto livre do resumo) --
        valores = [
            v for v in (
                valor_financiamento(r["financiamento"])
                for r in _todos(cur, "SELECT financiamento FROM editais")
            ) if v is not None
        ]
        recursos_editais = {"valor": sum(valores), "com_valor": len(valores)}

        # --- Projetos ---------------------------------------------------------
        projetos = _um(cur, f"""
            SELECT COUNT(*)                                     AS total,
                   COUNT(*) FILTER (WHERE status = 'pendente')  AS pendentes,
                   COUNT(*) FILTER (WHERE status = 'alteracoes_solicitadas') AS em_alteracao,
                   COUNT(*) FILTER (WHERE status = 'aprovado')  AS aprovados,
                   COUNT(*) FILTER (WHERE status = 'arquivado') AS arquivados,
                   COALESCE(SUM(valor), 0)                      AS valor_total,
                   COUNT(valor)                                 AS com_valor,
                   AVG(valor)                                   AS valor_medio,
                   COUNT(*) FILTER (WHERE status = 'pendente'
                       AND submetido_em + interval '{DIAS_PARA_AVALIACAO} days' < now()) AS avaliacoes_atrasadas
            FROM projetos
        """)

        # --- Performance: tempo até a decisão (1º evento de aprovação/arquivamento)
        avaliacao = _um(cur, f"""
            WITH decisoes AS (
                SELECT p.id, MIN(h.criado_em) - p.criado_em AS tempo
                FROM projetos p
                JOIN projeto_historico h
                  ON h.projeto_id = p.id AND h.tipo = 'evento'
                 AND (h.mensagem LIKE 'Projeto aprovado%%' OR h.mensagem LIKE 'Projeto arquivado%%')
                GROUP BY p.id, p.criado_em
            )
            SELECT COUNT(*) AS avaliados,
                   EXTRACT(EPOCH FROM AVG(tempo)) / 3600 AS horas_media,
                   COUNT(*) FILTER (WHERE tempo <= interval '{DIAS_PARA_AVALIACAO} days') AS no_prazo
            FROM decisoes
        """)

        # --- Estratégia -------------------------------------------------------
        top_areas = _todos(cur, """
            WITH ed AS (
                SELECT jsonb_array_elements_text(tags) AS area, COUNT(*) AS editais
                FROM editais
                WHERE NOT em_triagem AND NOT isarquivado AND jsonb_typeof(tags) = 'array'
                GROUP BY 1
            ), pr AS (
                SELECT unnest(areas_interesse) AS area, COUNT(*) AS projetos
                FROM projetos GROUP BY 1
            )
            SELECT area AS rotulo,
                   COALESCE(ed.editais, 0)  AS editais,
                   COALESCE(pr.projetos, 0) AS projetos
            FROM ed FULL JOIN pr USING (area)
            ORDER BY COALESCE(ed.editais, 0) + COALESCE(pr.projetos, 0) DESC, rotulo
            LIMIT 5
        """)

        top_agencia = _um(cur, """
            SELECT e.organizacao AS nome,
                   COUNT(DISTINCT e.id) AS editais,
                   COUNT(p.id)          AS projetos
            FROM editais e
            LEFT JOIN projetos p ON p.edital_id = e.id
            WHERE NOT e.em_triagem AND NOT e.isarquivado
              AND NULLIF(TRIM(e.organizacao), '') IS NOT NULL
            GROUP BY e.organizacao
            ORDER BY editais DESC, projetos DESC, nome
            LIMIT 1
        """)

        interno = _dados_dashboard_interno(cur)

    return {
        "gerado_em": datetime.now(FUSO_HORARIO).isoformat(),
        "prazos": {"dias_avaliacao": DIAS_PARA_AVALIACAO},
        "interno": interno,
        "editais": editais,
        "recursos_editais": recursos_editais,
        "projetos": projetos,
        "avaliacao": avaliacao,
        "top_areas": top_areas,
        "top_agencia": top_agencia,
    }


DIAS_USUARIO_ATIVO = 30


def _dados_dashboard_interno(cur):
    """Indicadores do Dashboard interno: monitoramento, engajamento, projetos e captação."""
    # --- Monitoramento ------------------------------------------------------
    monitoramento = _um(cur, """
        SELECT COUNT(*) FILTER (WHERE NOT em_triagem)                 AS avaliados,
               COUNT(*) FILTER (WHERE NOT em_triagem AND NOT isarquivado) AS divulgados,
               COUNT(*) FILTER (WHERE NOT em_triagem AND isarquivado)     AS nao_divulgados
        FROM editais
    """)
    motivos_descarte = _todos(cur, """
        SELECT COALESCE(NULLIF(TRIM(motivo_descarte), ''), 'Não informado') AS rotulo, COUNT(*) AS valor
        FROM editais WHERE NOT em_triagem AND isarquivado
        GROUP BY 1 ORDER BY 2 DESC, 1
    """)
    linhas_editais = _todos(cur, """
        SELECT COALESCE(NULLIF(TRIM(organizacao), ''), 'Não informada') AS organizacao,
               financiamento, tags
        FROM editais
    """)
    por_agencia = {}
    for r in linhas_editais:
        ag = por_agencia.setdefault(r["organizacao"], {"rotulo": r["organizacao"], "editais": 0, "recursos": 0.0})
        ag["editais"] += 1
        ag["recursos"] += valor_financiamento(r["financiamento"]) or 0
    agencias = sorted(por_agencia.values(), key=lambda a: (-a["editais"], a["rotulo"]))
    recursos_agencia = sorted(
        (a for a in por_agencia.values() if a["recursos"] > 0), key=lambda a: (-a["recursos"], a["rotulo"])
    )
    editais_area = _todos(cur, """
        SELECT jsonb_array_elements_text(tags) AS rotulo, COUNT(*) AS valor
        FROM editais WHERE jsonb_typeof(tags) = 'array'
        GROUP BY 1 ORDER BY 2 DESC, 1
    """)

    # --- Engajamento --------------------------------------------------------
    engajamento = _um(cur, f"""
        WITH atividade AS (
            SELECT id AS usuario_id FROM usuarios
             WHERE ultimo_acesso >= now() - interval '{DIAS_USUARIO_ATIVO} days'
            UNION SELECT usuario_id FROM edital_visualizacoes
             WHERE criado_em >= now() - interval '{DIAS_USUARIO_ATIVO} days'
            UNION SELECT solicitante_id FROM projetos
             WHERE criado_em >= now() - interval '{DIAS_USUARIO_ATIVO} days'
            UNION SELECT usuario_id FROM projeto_historico
             WHERE usuario_id IS NOT NULL AND criado_em >= now() - interval '{DIAS_USUARIO_ATIVO} days'
        ), vistos AS (
            SELECT DISTINCT edital_id FROM edital_visualizacoes
        )
        SELECT (SELECT COUNT(*) FROM atividade)                                   AS usuarios_ativos,
               (SELECT COUNT(*) FROM usuarios)                                    AS usuarios,
               (SELECT COUNT(*) FROM usuarios WHERE cargo = 'COLABORADOR')        AS colaboradores,
               (SELECT COUNT(*) FROM vistos)                                      AS editais_visualizados,
               (SELECT COUNT(*) FROM edital_visualizacoes)                        AS visualizacoes,
               (SELECT COUNT(*) FROM vistos v
                 WHERE EXISTS (SELECT 1 FROM projetos p WHERE p.edital_id = v.edital_id))
                                                                                  AS visualizados_com_projeto,
               (SELECT COUNT(DISTINCT solicitante_id) FROM projetos)              AS usuarios_com_projeto
    """)
    usuarios_area = _todos(cur, """
        SELECT unnest(tag) AS rotulo, COUNT(*) AS valor
        FROM usuarios GROUP BY 1 ORDER BY 2 DESC, 1
    """)

    # --- Projetos e submissões ---------------------------------------------
    projetos = _um(cur, """
        SELECT COUNT(*)                                     AS submetidos,
               COUNT(*) FILTER (WHERE status = 'aprovado')  AS aprovados,
               COUNT(*) FILTER (WHERE status = 'arquivado') AS rejeitados,
               COUNT(*) FILTER (WHERE status = 'pendente')  AS pendentes
        FROM projetos
    """)
    projetos["horas_aprovacao"] = _um(cur, """
        SELECT EXTRACT(EPOCH FROM AVG(t.tempo)) / 3600 AS horas
        FROM (
            SELECT MIN(h.criado_em) - p.criado_em AS tempo
            FROM projetos p
            JOIN projeto_historico h
              ON h.projeto_id = p.id AND h.tipo = 'evento' AND h.mensagem LIKE 'Projeto aprovado%%'
            WHERE p.status = 'aprovado'
            GROUP BY p.id, p.criado_em
        ) t
    """)["horas"]
    motivos_rejeicao = _todos(cur, """
        SELECT COALESCE(NULLIF(TRIM(motivo_arquivamento), ''), 'Não informado') AS rotulo, COUNT(*) AS valor
        FROM projetos WHERE status = 'arquivado'
        GROUP BY 1 ORDER BY 2 DESC, 1
    """)
    projetos_area = _todos(cur, """
        SELECT unnest(areas_interesse) AS rotulo, COUNT(*) AS valor
        FROM projetos GROUP BY 1 ORDER BY 2 DESC, 1
    """)
    # Projetos por pesquisador: em quantos projetos cada usuário é líder
    # (coordenador) e em quantos participa só como membro da equipe.
    projetos_pesquisador = _todos(cur, """
        WITH participacoes AS (
            SELECT p.coordenador_id AS usuario_id, TRUE AS lider
            FROM projetos p WHERE p.coordenador_id IS NOT NULL
            UNION ALL
            SELECT m.usuario_id, FALSE
            FROM projeto_membros m JOIN projetos p ON p.id = m.projeto_id
            WHERE p.coordenador_id IS DISTINCT FROM m.usuario_id
        )
        SELECT u.id                             AS id,
               u.nome                           AS rotulo,
               COUNT(*) FILTER (WHERE lider)     AS lider,
               COUNT(*) FILTER (WHERE NOT lider) AS equipe,
               COUNT(*)                          AS total
        FROM participacoes x JOIN usuarios u ON u.id = x.usuario_id
        GROUP BY u.id, u.nome
        ORDER BY total DESC, lider DESC, u.nome
    """)

    # --- Potencial de captação ---------------------------------------------
    captacao = _um(cur, """
        SELECT COALESCE(SUM(valor), 0) AS recursos_projetos, AVG(valor) AS valor_medio
        FROM projetos
    """)
    captacao["recursos_monitorados"] = sum(a["recursos"] for a in por_agencia.values())
    ods_aprovados = _todos(cur, """
        SELECT n AS numero, COUNT(*) AS valor
        FROM projetos, unnest(ods) AS n
        WHERE status = 'aprovado'
        GROUP BY n ORDER BY valor DESC, n
    """)

    return {
        "dias_usuario_ativo": DIAS_USUARIO_ATIVO,
        "monitoramento": {
            **monitoramento,
            "motivos": motivos_descarte,
            "por_agencia": agencias,
            "por_area": editais_area,
        },
        "engajamento": {**engajamento, "por_area": usuarios_area},
        "projetos": {
            **projetos,
            "motivos": motivos_rejeicao,
            "por_area": projetos_area,
            "por_pesquisador": projetos_pesquisador,
        },
        "captacao": {**captacao, "por_agencia": recursos_agencia, "ods_aprovados": ods_aprovados},
    }


# ---------------------------------------------------------------------------
# Sessões de login
# ---------------------------------------------------------------------------

def criar_sessao(conn, usuario_id, token_hash, duracao: timedelta):
    with conn.cursor() as cur:
        # aproveita para limpar sessões vencidas
        cur.execute("DELETE FROM sessoes WHERE expira_em < now()")
        cur.execute(
            "INSERT INTO sessoes (usuario_id, token_hash, expira_em) VALUES (%s, %s, now() + %s)",
            (usuario_id, token_hash, duracao),
        )
    conn.commit()


def buscar_usuario_da_sessao(conn, token_hash):
    """Usuário dono de uma sessão ainda válida (ou None)."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """SELECT u.* FROM sessoes s
               JOIN usuarios u ON u.id = s.usuario_id
               WHERE s.token_hash = %s AND s.expira_em > now()""",
            (token_hash,),
        )
        return cur.fetchone()


def encerrar_sessao(conn, token_hash):
    with conn.cursor() as cur:
        cur.execute("DELETE FROM sessoes WHERE token_hash = %s", (token_hash,))
    conn.commit()


def encerrar_outras_sessoes(conn, usuario_id, token_hash_atual):
    """Usado na troca de senha: derruba os outros navegadores logados."""
    with conn.cursor() as cur:
        cur.execute(
            "DELETE FROM sessoes WHERE usuario_id = %s AND token_hash <> %s",
            (usuario_id, token_hash_atual),
        )
    conn.commit()


# ---------------------------------------------------------------------------
# Pipeline: reprocessamento de resumos, erratas e execuções
# ---------------------------------------------------------------------------

MAX_TENTATIVAS_RESUMO = 3
CAMPOS_RESUMO_IA = (
    "resumo", "objetivo_principal", "area_atuacao", "custos", "bolsas", "financiamento",
    "elegibilidade", "requisitos", "desclassificacao", "submissao",
)


def listar_editais_para_reprocessar(conn, limite=MAX_TENTATIVAS_RESUMO):
    """Editais (não descartados) cujo resumo falhou e que ainda têm tentativas sobrando."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """SELECT id, titulo, edital_link FROM editais
               WHERE NOT isarquivado AND resumo_status = 'falhou' AND resumo_tentativas < %s
               ORDER BY id""",
            (limite,),
        )
        return cur.fetchall()


def aplicar_resumo(conn, edital_id, resumo):
    """Grava o resultado de uma nova tentativa de resumo num edital cujo resumo falhou.

    Só preenche campos que estão vazios: o que o gerente já escreveu à mão não é
    sobrescrito. Devolve 'ok', 'falhou' ou None (o resumo não estava mais em falha).
    """
    status, erro, avisos = _situacao_resumo(resumo)
    with conn.cursor(row_factory=dict_row) as cur:
        if status == "falhou":
            cur.execute(
                """UPDATE editais
                   SET resumo_erro = %s, resumo_tentativas = resumo_tentativas + 1
                   WHERE id = %s AND resumo_status = 'falhou'
                   RETURNING id""",
                (erro, edital_id),
            )
        else:
            r = resumo["resumo_edital"]
            prazos = r.get("prazos") or {}
            valores = {campo: r.get(campo) for campo in CAMPOS_RESUMO_IA}
            sets = ", ".join(f"{c} = COALESCE(NULLIF(TRIM({c}), ''), %({c})s)" for c in CAMPOS_RESUMO_IA)
            valores.update({
                "id": edital_id,
                "pesquisadores": Jsonb(r.get("pesquisadores_necessarios")),
                "tags": Jsonb(r.get("tags")),
                "resumo_prazos": _extrair_prazos(r),
                "prazo_inicial": _prazo_para_banco("prazo_inicial", prazos.get("abertura_submissoes")),
                "prazo_final": _prazo_para_banco("prazo_final", prazos.get("limite_submissoes")),
                "completo": Json(resumo),
                "avisos": Json(avisos) if avisos else None,
            })
            cur.execute(
                f"""UPDATE editais SET {sets},
                       pesquisadores_necessarios = CASE
                           WHEN COALESCE(jsonb_array_length(CASE WHEN jsonb_typeof(pesquisadores_necessarios) = 'array'
                                THEN pesquisadores_necessarios END), 0) = 0
                           THEN %(pesquisadores)s ELSE pesquisadores_necessarios END,
                       tags = CASE
                           WHEN COALESCE(jsonb_array_length(CASE WHEN jsonb_typeof(tags) = 'array' THEN tags END), 0) = 0
                           THEN %(tags)s ELSE tags END,
                       resumo_prazos = COALESCE(NULLIF(TRIM(resumo_prazos), ''), %(resumo_prazos)s),
                       prazo_inicial = COALESCE(prazo_inicial, %(prazo_inicial)s),
                       prazo_final   = COALESCE(prazo_final, %(prazo_final)s),
                       resumo_completo = %(completo)s, data_resumo = now(),
                       resumo_status = 'ok', resumo_erro = NULL, resumo_avisos = %(avisos)s,
                       resumo_tentativas = resumo_tentativas + 1
                   WHERE id = %(id)s AND resumo_status = 'falhou'
                   RETURNING id""",
                valores,
            )
        linha = cur.fetchone()
    conn.commit()
    return status if linha else None


def encontrar_edital_existente(conn, edital_link, pagina_link=None, titulo=None, organizacao=None):
    """Edital já cadastrado que corresponde ao que o scraping achou: mesmo PDF,
    PDF já registrado como errata, mesma página ou mesmo título (e organização)."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """SELECT e.id, e.titulo, e.edital_link, e.em_triagem, e.isarquivado
               FROM editais e
               WHERE e.edital_link = %(pdf)s
                  OR EXISTS (SELECT 1 FROM edital_erratas x WHERE x.edital_id = e.id AND x.link = %(pdf)s)
                  OR (%(pagina)s::text IS NOT NULL AND e.pagina_link = %(pagina)s)
                  OR (%(titulo)s::text IS NOT NULL AND lower(trim(e.titulo)) = lower(trim(%(titulo)s))
                      AND e.organizacao IS NOT DISTINCT FROM %(org)s)
               ORDER BY (e.edital_link = %(pdf)s) DESC, e.id DESC
               LIMIT 1""",
            {"pdf": edital_link, "pagina": pagina_link, "titulo": titulo, "org": organizacao},
        )
        return cur.fetchone()


def edital_foi_excluido(conn, edital_link, pagina_link=None, titulo=None, organizacao=None):
    """O edital encontrado pelo scraping foi excluído por um gerente (mesmo PDF,
    mesma página ou mesmo título e organização)?"""
    with conn.cursor() as cur:
        cur.execute(
            """SELECT 1 FROM editais_excluidos
               WHERE edital_link = %(pdf)s
                  OR (%(pagina)s::text IS NOT NULL AND pagina_link = %(pagina)s)
                  OR (%(titulo)s::text IS NOT NULL AND lower(trim(titulo)) = lower(trim(%(titulo)s))
                      AND organizacao IS NOT DISTINCT FROM %(org)s)
               LIMIT 1""",
            {"pdf": edital_link, "pagina": pagina_link, "titulo": titulo, "org": organizacao},
        )
        return cur.fetchone() is not None


def registrar_errata(conn, edital_id, titulo, link):
    """Registra uma errata/retificação. Devolve True se ela é nova."""
    with conn.cursor() as cur:
        cur.execute(
            """INSERT INTO edital_erratas (edital_id, titulo, link)
               SELECT %s, %s, %s
               WHERE NOT EXISTS (SELECT 1 FROM editais WHERE id = %s AND edital_link = %s)
               ON CONFLICT (edital_id, link) DO NOTHING
               RETURNING id""",
            (edital_id, titulo, link, edital_id, link),
        )
        nova = cur.fetchone() is not None
    conn.commit()
    return nova


def listar_erratas(conn, edital_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            "SELECT id, titulo, link, detectada_em FROM edital_erratas WHERE edital_id = %s ORDER BY detectada_em, id",
            (edital_id,),
        )
        return cur.fetchall()


def notificar(conn, usuario_ids, mensagem, link=None, tipo=None, edital_id=None):
    with conn.cursor() as cur:
        for usuario_id in dict.fromkeys(usuario_ids):
            cur.execute(
                """INSERT INTO notificacoes (usuario_id, mensagem, tipo, link, edital_id)
                   VALUES (%s, %s, %s, %s, %s)""",
                (usuario_id, mensagem, tipo, link, edital_id),
            )
    conn.commit()


def ids_equipes_do_edital(conn, edital_id):
    """Solicitantes e membros dos projetos de um edital (para avisos sobre o edital)."""
    with conn.cursor() as cur:
        cur.execute(
            """SELECT solicitante_id FROM projetos WHERE edital_id = %(e)s
               UNION
               SELECT pm.usuario_id FROM projeto_membros pm
               JOIN projetos p ON p.id = pm.projeto_id WHERE p.edital_id = %(e)s""",
            {"e": edital_id},
        )
        return [r[0] for r in cur.fetchall() if r[0] is not None]


DIAS_LEMBRETE_PRAZO = 3


def lembrar_prazos_de_submissao(conn):
    """Avisa quem tem interesse nas áreas de um edital que o prazo de submissão
    (o menor entre o interno e o oficial) termina em até 3 dias. Quem já está num
    projeto do edital não recebe. Cada edital gera o lembrete uma vez.
    Devolve quantos editais foram lembrados."""
    hoje = hoje_local()
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            f"""SELECT id, titulo, codigo, tags, prazo FROM (
                    SELECT id, titulo, codigo, tags,
                           LEAST((aceito_em AT TIME ZONE %(fuso)s)::date + {DIAS_PARA_SUBMISSAO}, prazo_final) AS prazo
                    FROM editais
                    WHERE NOT em_triagem AND NOT isarquivado AND NOT lembrete_prazo_enviado
                      AND aceito_em IS NOT NULL
                    FOR UPDATE SKIP LOCKED
                ) e
                WHERE prazo BETWEEN %(hoje)s AND %(hoje)s + {DIAS_LEMBRETE_PRAZO}""",
            {"fuso": FUSO_HORARIO.key, "hoje": hoje},
        )
        editais = cur.fetchall()
        for edital in editais:
            tags = edital["tags"] if isinstance(edital["tags"], list) else []
            if tags:
                cur.execute(
                    """SELECT u.id FROM usuarios u
                       WHERE u.cargo IN ('GERENTE', 'COLABORADOR') AND u.tag && %(tags)s::text[]
                         AND NOT EXISTS (
                             SELECT 1 FROM projetos p
                             LEFT JOIN projeto_membros pm ON pm.projeto_id = p.id AND pm.usuario_id = u.id
                             WHERE p.edital_id = %(e)s AND (p.solicitante_id = u.id OR pm.id IS NOT NULL)
                         )""",
                    {"tags": tags, "e": edital["id"]},
                )
                faltam = (edital["prazo"] - hoje).days
                quando = "termina hoje" if faltam == 0 else "termina amanhã" if faltam == 1 else f"termina em {faltam} dias"
                nome = f"Edital N° {edital['codigo']}" if edital.get("codigo") else edital["titulo"]
                mensagem = (
                    f"O prazo para submeter projetos ao **{nome}** {quando} "
                    f"({edital['prazo']:%d/%m/%Y})."
                )
                for (usuario_id,) in [(r["id"],) for r in cur.fetchall()]:
                    cur.execute(
                        """INSERT INTO notificacoes (usuario_id, mensagem, tipo, link, edital_id)
                           VALUES (%s, %s, 'prazo_submissao', %s, %s)""",
                        (usuario_id, mensagem, f"/editais/{edital['id']}", edital["id"]),
                    )
            cur.execute("UPDATE editais SET lembrete_prazo_enviado = TRUE WHERE id = %s", (edital["id"],))
    conn.commit()
    return len(editais)


def ids_gerentes(conn):
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM usuarios WHERE cargo = 'GERENTE' ORDER BY id")
        return [r[0] for r in cur.fetchall()]


class ExecucaoEmAndamento(Exception):
    def __init__(self, execucao):
        super().__init__("Já existe uma execução do pipeline em andamento.")
        self.execucao = execucao


# Uma execução "executando" há mais tempo que isso é considerada travada
# (ex.: o servidor caiu no meio) e não impede uma nova.
LIMITE_EXECUCAO = "3 hours"

_SQL_EXECUCAO = """
    SELECT x.id, x.tipo, x.fontes, x.edital_id, x.status, x.mensagem, x.detalhes,
           x.iniciado_em, x.concluido_em, x.iniciado_por, x.automatica, u.nome AS iniciado_por_nome
    FROM pipeline_execucoes x
    LEFT JOIN usuarios u ON u.id = x.iniciado_por
"""


def interromper_execucoes_orfas(conn, todas=False):
    """Marca como 'interrompido' execuções que não vão mais terminar. Com
    todas=True (API subindo), qualquer uma que esteja 'executando' não tem mais
    processo por trás."""
    condicao = "" if todas else f" AND iniciado_em < now() - interval '{LIMITE_EXECUCAO}'"
    with conn.cursor() as cur:
        cur.execute(
            "UPDATE pipeline_execucoes SET status = 'interrompido', concluido_em = now(), "
            "mensagem = 'A execução foi interrompida (o servidor reiniciou ou ela travou).' "
            f"WHERE status = 'executando'{condicao}"
        )
        n = cur.rowcount
    conn.commit()
    return n


def iniciar_execucao(conn, tipo, fontes=(), usuario_id=None, edital_id=None, automatica=False):
    """Registra o início de uma execução. Levanta ExecucaoEmAndamento se já houver uma."""
    interromper_execucoes_orfas(conn)
    try:
        with conn.cursor() as cur:
            cur.execute(
                """INSERT INTO pipeline_execucoes (tipo, fontes, iniciado_por, edital_id, automatica)
                   VALUES (%s, %s, %s, %s, %s) RETURNING id""",
                (tipo, list(fontes), usuario_id, edital_id, automatica),
            )
            novo_id = cur.fetchone()[0]
        conn.commit()
    except errors.UniqueViolation:
        conn.rollback()
        raise ExecucaoEmAndamento(execucao_em_andamento(conn))
    return buscar_execucao(conn, novo_id)


def finalizar_execucao(conn, execucao_id, status, mensagem, detalhes=None):
    with conn.cursor() as cur:
        cur.execute(
            """UPDATE pipeline_execucoes
               SET status = %s, mensagem = %s, detalhes = %s, concluido_em = now()
               WHERE id = %s AND status = 'executando'""",
            (status, mensagem, Json(detalhes) if detalhes is not None else None, execucao_id),
        )
    conn.commit()


def buscar_execucao(conn, execucao_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(_SQL_EXECUCAO + " WHERE x.id = %s", (execucao_id,))
        return cur.fetchone()


def busca_automatica_feita_desde(conn, momento):
    """Já houve busca automática a partir de `momento`? (com qualquer resultado:
    se ela falhou ou foi interrompida, a próxima tentativa fica para o dia seguinte)"""
    with conn.cursor() as cur:
        cur.execute(
            "SELECT 1 FROM pipeline_execucoes WHERE tipo = 'busca' AND automatica AND iniciado_em >= %s LIMIT 1",
            (momento,),
        )
        return cur.fetchone() is not None


def execucao_em_andamento(conn):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(_SQL_EXECUCAO + " WHERE x.status = 'executando' LIMIT 1")
        return cur.fetchone()


def ultima_execucao(conn, tipo=None, edital_id=None):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            _SQL_EXECUCAO + """
            WHERE (%(tipo)s::text IS NULL OR x.tipo = %(tipo)s)
              AND (%(edital)s::int IS NULL OR x.edital_id = %(edital)s)
            ORDER BY x.iniciado_em DESC LIMIT 1""",
            {"tipo": tipo, "edital": edital_id},
        )
        return cur.fetchone()

