from pathlib import Path
from psycopg.rows import dict_row
from psycopg.types.json import Json


# criar tabela


def criar_schema(conn):
    sql = (Path(__file__).parent / 'schema.sql').read_text(encoding='utf-8')
    with conn.cursor() as cur:
        cur.execute(sql)
    conn.commit()


# Listar editais

def listar_para_dedup(conn):
    with conn.cursor() as cur:
        cur.execute("SELECT titulo, edital_link FROM editais")
        linhas = cur.fetchall()
    # o scraping espera as chaves: titulo, editalLink, linha
    return [{"titulo": t, "editalLink": link, "linha": 0} for (t, link) in linhas]


def _extrair_tag(r):
    tags = r.get("tags") or r.get("tag")
    if isinstance(tags, list):
        return tags[0] if tags else None
    return tags


def _extrair_custos(r):
    if r.get("custos_e_lucros_ou_bolsas"):
        return r["custos_e_lucros_ou_bolsas"]
    partes = [p for p in [r.get("custos"), r.get("bolsas")] if p]
    return " | ".join(partes) if partes else None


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
            resumo_completo, data_resumo
        ) VALUES(
            %(titulo)s, %(codigo)s, %(organizacao)s, %(prazo_inicial)s, %(prazo_final)s,
            %(pagina_link)s, %(edital_link)s,
            %(resumo)s, %(objetivo)s, %(area)s, %(pesquisadores)s,
            %(custos)s, %(bolsas)s, %(financiamento)s, %(elegibilidade)s, %(requisitos)s,
            %(desclassificacao)s, %(submissao)s, %(prazos)s, %(tags)s,
            %(completo)s, NOW()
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
    with conn.cursor(row_factory=dict_row) as cur:
        if tags:
            cur.execute(
                "SELECT * FROM editais WHERE tags ?| %s ORDER BY id DESC",
                (tags,),
            )
        else:
            cur.execute("SELECT * FROM editais ORDER BY id DESC")
        return cur.fetchall()

def atualizar_edital(conn, edital_id, campos: dict):
    if not campos:
        return edital_id
    colunas = ", ".join(f"{chave} = %s" for chave in campos)
    valores = list(campos.values()) + [edital_id]
    with conn.cursor() as cursor:
        cursor.execute(
            f"UPDATE editais SET {colunas} WHERE id = %s RETURNING id",
            valores,
        )
        resultado = cursor.fetchone()
        conn.commit()
        return resultado[0] if resultado else None


def buscar_edital(conn, edital_id):

    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("SELECT * FROM editais WHERE id = %s", (edital_id,))
        return cur.fetchone()


def deletar_edital(conn, edital_id):
    with conn.cursor() as cur:
        cur.execute("DELETE FROM projetos WHERE edital_id = %s", (edital_id,))
        cur.execute("DELETE FROM editais WHERE id = %s RETURNING id", (edital_id,))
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
            edital_id, usuario_id
        ) VALUES(
            %(nome)s, %(descricao)s, %(solicitante_id)s, %(coordenador)s, %(valor)s, %(previsao_inicio)s,
            %(previsao_termino)s, %(edital_id)s, %(usuario_id)s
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
    sql = """
        SELECT p.*, u.nome AS solicitante_nome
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
            """
            SELECT p.id, p.nome, p.criado_em, p.status, e.codigo AS edital_codigo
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
            """
            SELECT p.id, p.nome, p.criado_em, p.status, e.codigo AS edital_codigo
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
            """
            SELECT p.*, u.nome AS solicitante_nome
            FROM projetos p
            LEFT JOIN usuarios u ON u.id = p.solicitante_id
            WHERE p.id = %s
            """,
            (projeto_id,),
        )
        return cur.fetchone()


def atualizar_projeto(conn, projeto_id, dados):
    campos_permitidos = {
        "nome", "descricao", "solicitante", "coordenador", "valor", "previsao_inicio", "previsao_termino", "status"
    }
    usuario_id_ator = dados.get("usuario_id")  # não faz parte de campos_permitidos, então não vai pro UPDATE
    atualizacoes = {k: v for k, v in dados.items() if k in campos_permitidos and v is not None}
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
                cur.execute(
                    """INSERT INTO projeto_historico (projeto_id, tipo, usuario_id, mensagem)
                       VALUES (%s, 'evento', %s, %s)""",
                    (projeto_id, usuario_id_ator, f"Projeto {acao} por {nome_ator}.")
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


def registrar_evento(conn, projeto_id: int, mensagem: str, usuario_id: int | None = None):
    with conn.cursor() as cur:
        cur.execute(
            """INSERT INTO projeto_historico (projeto_id, tipo, usuario_id, mensagem)
               VALUES (%s, 'evento', %s, %s)""",
            (projeto_id, usuario_id, mensagem)
        )
    conn.commit()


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

def criar_notificacao(conn, usuario_id, mensagem, projeto_id=None):
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO notificacoes (usuario_id, projeto_id, mensagem) VALUES (%s, %s, %s) RETURNING id",
            (usuario_id, projeto_id, mensagem),
        )
        novo_id = cur.fetchone()[0]
    conn.commit()
    return novo_id


def listar_notificacoes(conn, usuario_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            "SELECT * FROM notificacoes WHERE usuario_id = %s ORDER BY criado_em DESC LIMIT 30",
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