import re
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
from psycopg import errors
from psycopg.rows import dict_row
from psycopg.types.json import Json


# criar tabela


# Migrações idempotentes, aplicadas nesta ordem depois do schema.sql.
MIGRACOES = ('triagem.sql', 'projetos.sql', 'notificacoes.sql', 'prazos.sql', 'indicadores.sql')


def _sql_migracoes():
    pasta = Path(__file__).parent
    return "\n".join((pasta / nome).read_text(encoding='utf-8') for nome in MIGRACOES)


def criar_schema(conn):
    sql = (Path(__file__).parent / 'schema.sql').read_text(encoding='utf-8')
    sql += "\n" + _sql_migracoes()
    with conn.cursor() as cur:
        cur.execute(sql)
    conn.commit()


def garantir_migracoes(conn):
    """Aplica só as migrações (MIGRACOES), todas idempotentes. A API chama isso
    ao subir, para não depender de alguém ter rodado o pipeline depois da atualização."""
    with conn.cursor() as cur:
        cur.execute(_sql_migracoes())
    conn.commit()


# ---------------------------------------------------------------------------
# Prazos internos
# ---------------------------------------------------------------------------

FUSO_HORARIO = ZoneInfo("America/Sao_Paulo")
DIAS_PARA_SUBMISSAO = 15   # após o edital ser aceito, para submeter projetos
DIAS_PARA_AVALIACAO = 2    # após o projeto ser submetido, para os gerentes avaliarem


def hoje_local():
    return datetime.now(FUSO_HORARIO).date()


def _data_de_texto(valor):
    """Lê 'dd/mm/aaaa' (formato dos prazos dos editais) ou 'aaaa-mm-dd'."""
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
PRAZO_AVALIACAO_SQL = f"p.criado_em + interval '{DIAS_PARA_AVALIACAO} days' AS prazo_avaliacao"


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


def inserir_edital(conn, edital, resumo):
    r = {}
    if isinstance(resumo, dict) and "resumo_edital" in resumo:
        r = resumo["resumo_edital"]

    prazos_ia = r.get("prazos") or {}

    def _valido(v):
        return v not in (None, "", "--")

    prazo_inicial = edital.get("prazo_inicial") if _valido(edital.get("prazo_inicial")) else prazos_ia.get("abertura_submissoes")
    prazo_final = edital.get("prazo_final") if _valido(edital.get("prazo_final")) else prazos_ia.get("limite_submissoes")

    sql = """
        INSERT INTO editais(
            titulo, codigo, organizacao, prazo_inicial, prazo_final, pagina_link, edital_link,
            resumo, objetivo_principal, area_atuacao, pesquisadores_necessarios,
            custos, bolsas, financiamento, elegibilidade, requisitos,
            desclassificacao, submissao, resumo_prazos, tags,
            resumo_completo, data_resumo, em_triagem
        ) VALUES(
            %(titulo)s, %(codigo)s, %(organizacao)s, %(prazo_inicial)s, %(prazo_final)s,
            %(pagina_link)s, %(edital_link)s,
            %(resumo)s, %(objetivo)s, %(area)s, %(pesquisadores)s,
            %(custos)s, %(bolsas)s, %(financiamento)s, %(elegibilidade)s, %(requisitos)s,
            %(desclassificacao)s, %(submissao)s, %(prazos)s, %(tags)s,
            %(completo)s, NOW(), TRUE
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
    }

    with conn.cursor() as cur:
        cur.execute(sql, params)
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None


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


def deletar_edital(conn, edital_id):
    with conn.cursor() as cur:
        cur.execute("DELETE FROM projetos WHERE edital_id = %s", (edital_id,))
        cur.execute("DELETE FROM editais WHERE id = %s RETURNING id", (edital_id,))
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None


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
    return novo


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

        valores = _valores_triagem(campos, atual)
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
    return atual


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
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("SELECT * FROM usuarios WHERE email = %s", (email,))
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
            "SELECT id, nome, email FROM usuarios WHERE nome ILIKE %s ORDER BY nome LIMIT 10",
            (f"%{termo}%",),
        )
        return cur.fetchall()


# ---------------------------------------------------------------------------
# Projetos
# ---------------------------------------------------------------------------

def criar_projeto(conn, projeto):
    sql = """
        INSERT INTO projetos(
            nome, descricao, solicitante_id, coordenador, valor, previsao_inicio, previsao_termino,
            edital_id, usuario_id, repasse_recurso, ods, areas_interesse
        ) VALUES(
            %(nome)s, %(descricao)s, %(solicitante_id)s, %(coordenador)s, %(valor)s, %(previsao_inicio)s,
            %(previsao_termino)s, %(edital_id)s, %(usuario_id)s, %(repasse_recurso)s, %(ods)s,
            %(areas_interesse)s
        )
        RETURNING id;
    """
    params = {
        "nome": projeto["nome"],
        "descricao": projeto.get("descricao"),
        "solicitante_id": projeto["solicitante_id"],
        "coordenador": projeto["coordenador"],
        "valor": projeto.get("valor"),
        "previsao_inicio": projeto.get("previsao_inicio"),
        "previsao_termino": projeto.get("previsao_termino"),
        "edital_id": projeto["edital_id"],
        "usuario_id": projeto["usuario_id"],
        "repasse_recurso": projeto.get("repasse_recurso"),
        "ods": projeto.get("ods") or [],
        "areas_interesse": projeto.get("areas_interesse") or [],
    }
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(sql, params)
        novo_id = cur.fetchone()["id"]

        # --- NOVO: busca o nome do solicitante e registra o evento ---
        cur.execute("SELECT nome FROM usuarios WHERE id = %s", (projeto["solicitante_id"],))
        solicitante = cur.fetchone()
        nome_solicitante = solicitante["nome"] if solicitante else "alguém"

        cur.execute(
            """INSERT INTO projeto_historico (projeto_id, tipo, usuario_id, mensagem)
               VALUES (%s, 'evento', %s, %s)""",
            (novo_id, projeto["solicitante_id"], f"Projeto criado por {nome_solicitante}.")
        )
    conn.commit()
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
        condicoes.append("p.usuario_id = %s")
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
    campos_permitidos = {
        "nome", "descricao", "solicitante", "coordenador", "valor", "previsao_inicio", "previsao_termino", "status",
        "repasse_recurso", "ods", "areas_interesse",
    }
    usuario_id_ator = dados.get("usuario_id")  # não faz parte de campos_permitidos, então não vai pro UPDATE
    atualizacoes = {k: v for k, v in dados.items() if k in campos_permitidos and v is not None}
    # O motivo acompanha a mudança de status: só vale para "arquivado" e é limpo nos demais.
    motivo = (dados.get("motivo_arquivamento") or "").strip() or None
    if "status" in atualizacoes:
        atualizacoes["motivo_arquivamento"] = motivo if atualizacoes["status"] == "arquivado" else None
    if not atualizacoes:
        return buscar_projeto(conn, projeto_id)

    set_clause = ", ".join(f"{campo} = %({campo})s" for campo in atualizacoes)
    sql = f"UPDATE projetos SET {set_clause} WHERE id = %(id)s RETURNING id, nome, solicitante_id;"
    atualizacoes["id"] = projeto_id

    try:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(sql, atualizacoes)
            projeto = cur.fetchone()

            if projeto and atualizacoes.get("status") == "aprovado":
                cur.execute(
                    "INSERT INTO notificacoes (usuario_id, projeto_id, mensagem) VALUES (%s, %s, %s)",
                    (projeto["solicitante_id"], projeto_id, f"Parabéns! Seu projeto **{projeto['nome']}** foi aprovado."),
                )
            # --- NOVO: registra o evento no histórico ---
            if projeto and atualizacoes.get("status") in ("aprovado", "arquivado"):
                nome_ator = "um gerente"
                if usuario_id_ator:
                    cur.execute("SELECT nome FROM usuarios WHERE id = %s", (usuario_id_ator,))
                    linha_usuario = cur.fetchone()
                    if linha_usuario:
                        nome_ator = linha_usuario["nome"]

                acao = "aprovado" if atualizacoes["status"] == "aprovado" else "arquivado"
                mensagem = f"Projeto {acao} por {nome_ator}."
                if acao == "arquivado" and motivo:
                    mensagem += f" Motivo: {motivo}."
                cur.execute(
                    """INSERT INTO projeto_historico (projeto_id, tipo, usuario_id, mensagem)
                       VALUES (%s, 'evento', %s, %s)""",
                    (projeto_id, usuario_id_ator, mensagem)
                )
        conn.commit()
        return projeto["id"] if projeto else None
    except Exception:
        conn.rollback()
        raise


def deletar_projeto(conn, projeto_id):
    with conn.cursor() as cur:
        cur.execute("DELETE FROM notificacoes WHERE projeto_id = %s", (projeto_id,))
        cur.execute("DELETE FROM projeto_membros WHERE projeto_id = %s", (projeto_id,))
        cur.execute("DELETE FROM projeto_arquivos WHERE projeto_id = %s", (projeto_id,))
        cur.execute("DELETE FROM projetos WHERE id = %s RETURNING id", (projeto_id,))
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None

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
            cur.execute("SELECT nome, usuario_id AS criador_id FROM projetos WHERE id = %s", (projeto_id,))
            projeto = cur.fetchone()
            if projeto and usuario_id != projeto["criador_id"]:
                cur.execute(
                    "INSERT INTO notificacoes (usuario_id, projeto_id, mensagem) VALUES (%s, %s, %s)",
                    (usuario_id, projeto_id, f"Você foi adicionado à equipe do projeto **{projeto['nome']}**."),
                )
    conn.commit()
    return novo


def listar_membros(conn, projeto_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            "SELECT * FROM projeto_membros WHERE projeto_id = %s ORDER BY id",
            (projeto_id,),
        )
        return cur.fetchall()


def remover_membro(conn, projeto_id, membro_id):
    with conn.cursor() as cur:
        cur.execute(
            "DELETE FROM projeto_membros WHERE id = %s AND projeto_id = %s RETURNING id",
            (membro_id, projeto_id),
        )
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None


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
    with conn.cursor() as cur:
        cur.execute(
            "DELETE FROM projeto_arquivos WHERE id = %s AND projeto_id = %s RETURNING id",
            (arquivo_id, projeto_id),
        )
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None

# ---------------------------------------------------------------------------
# Histórico do projeto (sub-recurso de projetos)
# ---------------------------------------------------------------------------

def listar_historico(conn, projeto_id: int):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT h.id, h.projeto_id, h.tipo, h.mensagem, h.resposta_a_id, h.criado_em,
                   h.anexo_nome, h.anexo_tamanho,
                   u.id AS usuario_id, u.nome AS usuario_nome, u.cargo AS usuario_cargo
            FROM projeto_historico h
            LEFT JOIN usuarios u ON u.id = h.usuario_id
            WHERE h.projeto_id = %s
            ORDER BY h.criado_em ASC
            """,
            (projeto_id,)
        )
        return cur.fetchall()


def criar_comentario(conn, projeto_id, usuario_id, mensagem, anexo_nome=None, anexo_caminho=None, anexo_tamanho=None):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """INSERT INTO projeto_historico (projeto_id, tipo, usuario_id, mensagem, anexo_nome, anexo_caminho, anexo_tamanho)
               VALUES (%s, 'comentario', %s, %s, %s, %s, %s) RETURNING id, criado_em""",
            (projeto_id, usuario_id, mensagem, anexo_nome, anexo_caminho, anexo_tamanho)
        )
        resultado = cur.fetchone()
    conn.commit()
    return resultado


def criar_resposta(conn, projeto_id, usuario_id, comentario_id, mensagem, anexo_nome=None, anexo_caminho=None, anexo_tamanho=None):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """INSERT INTO projeto_historico (projeto_id, tipo, usuario_id, mensagem, resposta_a_id, anexo_nome, anexo_caminho, anexo_tamanho)
               VALUES (%s, 'resposta', %s, %s, %s, %s, %s, %s) RETURNING id, criado_em""",
            (projeto_id, usuario_id, mensagem, comentario_id, anexo_nome, anexo_caminho, anexo_tamanho)
        )
        resultado = cur.fetchone()
    conn.commit()
    return resultado


def buscar_item_historico(conn, item_id: int):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("SELECT * FROM projeto_historico WHERE id = %s", (item_id,))
        return cur.fetchone()


def usuario_e_membro_ou_gerente(conn, projeto_id: int, usuario_id: int) -> bool:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT 1 FROM usuarios WHERE id = %s AND cargo = 'GERENTE'
            UNION
            SELECT 1 FROM projeto_membros WHERE projeto_id = %s AND usuario_id = %s
            """,
            (usuario_id, projeto_id, usuario_id)
        )
        return cur.fetchone() is not None

def excluir_item_historico(conn, projeto_id: int, item_id: int):
    with conn.cursor() as cur:
        cur.execute(
            """DELETE FROM projeto_historico
               WHERE id = %s AND projeto_id = %s AND tipo IN ('comentario', 'resposta')
               RETURNING id""",
            (item_id, projeto_id)
        )
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None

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
                  AND criado_em + interval '{DIAS_PARA_AVALIACAO} days' < now()
                ORDER BY criado_em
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
            link, projeto_id = "/projetos-pendentes", None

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
                   COUNT(*) FILTER (WHERE status = 'aprovado')  AS aprovados,
                   COUNT(*) FILTER (WHERE status = 'arquivado') AS arquivados,
                   COALESCE(SUM(valor), 0)                      AS valor_total,
                   COUNT(valor)                                 AS com_valor,
                   AVG(valor)                                   AS valor_medio,
                   COUNT(*) FILTER (WHERE status = 'pendente'
                       AND criado_em + interval '{DIAS_PARA_AVALIACAO} days' < now()) AS avaliacoes_atrasadas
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
    projetos_coordenador = _todos(cur, """
        SELECT TRIM(coordenador) AS rotulo, COUNT(*) AS valor,
               COUNT(*) FILTER (WHERE status = 'aprovado') AS aprovados
        FROM projetos WHERE NULLIF(TRIM(coordenador), '') IS NOT NULL
        GROUP BY 1 ORDER BY 2 DESC, 3 DESC, 1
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
            "por_coordenador": projetos_coordenador,
        },
        "captacao": {**captacao, "por_agencia": recursos_agencia, "ods_aprovados": ods_aprovados},
    }
