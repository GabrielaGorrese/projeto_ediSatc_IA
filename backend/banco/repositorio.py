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
    sql = """
        INSERT INTO editais(
            titulo, organizacao, prazo_inicial, prazo_final, pagina_link, edital_link,
            resumo, objetivo_principal, area_atuacao, tag, pesquisadores_necessarios,
            custos_e_lucros_ou_bolsas, resumo_prazos, outras_informacoes_relevantes,
            resumo_completo, data_resumo
        ) VALUES(
            %(titulo)s, %(organizacao)s, %(prazo_inicial)s, %(prazo_final)s,
            %(pagina_link)s, %(edital_link)s,
            %(resumo)s, %(objetivo)s, %(area)s, %(tag)s, %(pesquisadores)s,
            %(custos)s, %(prazos)s, %(outras)s,
            %(completo)s, NOW()
        )
        ON CONFLICT(edital_link) DO NOTHING
        RETURNING id;
    """
    params = {
        "titulo": edital["titulo"],
        "organizacao": edital["organizacao"],
        "prazo_inicial": edital["prazo_inicial"],
        "prazo_final": edital["prazo_final"],
        "pagina_link": edital["pagina_link"],
        "edital_link": edital["edital_link"],
        "resumo": r.get("resumo"),
        "objetivo": r.get("objetivo_principal"),
        "area": r.get("area_atuacao"),
        "tag": _extrair_tag(r),
        "pesquisadores": Json(r.get("pesquisadores_necessarios")),
        "custos": _extrair_custos(r),
        "prazos": _extrair_prazos(r),
        "outras": r.get("outras_informacoes_relevantes"),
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
                "SELECT * FROM editais WHERE tag = ANY(%s) OR tag = 'Outros' ORDER BY id DESC",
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


def criar_usuario(conn, email, senha_hash, tags, cargo="COLABORADOR"):
    tags_validas = {
        "Inovação", "Empreendedorismo", "Biotecnologia", "Sustentabilidade",
        "Industrial", "Marketing", "Computação", "Mecânica", "Elétrica",
    }
    invalidas = [t for t in tags if t not in tags_validas]
    if invalidas:
        raise ValueError(f"Tags inválidas: {invalidas}")
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO usuarios (email, senha_hash, tag, cargo) VALUES (%s, %s, %s, %s) RETURNING id",
            (email, senha_hash, tags, cargo),
        )
        novo_id = cur.fetchone()[0]
    conn.commit()
    return novo_id


def buscar_usuario(conn, email):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("SELECT * FROM usuarios WHERE email = %s", (email,))
        return cur.fetchone()


# ---------------------------------------------------------------------------
# Projetos
# ---------------------------------------------------------------------------

def criar_projeto(conn, projeto):
    sql = """
        INSERT INTO projetos(
            nome, descricao, solicitante, coordenador, valor, previsao_inicio, previsao_termino,
            edital_id, usuario_id
        ) VALUES(
            %(nome)s, %(descricao)s, %(solicitante)s, %(coordenador)s, %(valor)s, %(previsao_inicio)s,
            %(previsao_termino)s, %(edital_id)s, %(usuario_id)s
        )
        RETURNING id;
    """
    params = {
        "nome": projeto["nome"],
        "descricao": projeto.get("descricao"),
        "solicitante": projeto["solicitante"],
        "coordenador": projeto["coordenador"],
        "valor": projeto.get("valor"),
        "previsao_inicio": projeto.get("previsao_inicio"),
        "previsao_termino": projeto.get("previsao_termino"),
        "edital_id": projeto["edital_id"],
        "usuario_id": projeto["usuario_id"],
    }
    with conn.cursor() as cur:
        cur.execute(sql, params)
        novo_id = cur.fetchone()[0]
    conn.commit()
    return novo_id


def listar_projetos(conn, usuario_id=None, edital_id=None):
    sql = "SELECT * FROM projetos"
    condicoes = []
    params = []
    if usuario_id is not None:
        condicoes.append("usuario_id = %s")
        params.append(usuario_id)
    if edital_id is not None:
        condicoes.append("edital_id = %s")
        params.append(edital_id)
    if condicoes:
        sql += " WHERE " + " AND ".join(condicoes)
    sql += " ORDER BY id DESC"
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def buscar_projeto(conn, projeto_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("SELECT * FROM projetos WHERE id = %s", (projeto_id,))
        return cur.fetchone()


def atualizar_projeto(conn, projeto_id, dados):
    campos_permitidos = {
        "nome", "descricao", "solicitante", "coordenador", "valor", "previsao_inicio", "previsao_termino", "status"
    }
    atualizacoes = {k: v for k, v in dados.items() if k in campos_permitidos and v is not None}
    if not atualizacoes:
        return buscar_projeto(conn, projeto_id)

    set_clause = ", ".join(f"{campo} = %({campo})s" for campo in atualizacoes)
    sql = f"UPDATE projetos SET {set_clause} WHERE id = %(id)s RETURNING id;"
    atualizacoes["id"] = projeto_id

    with conn.cursor() as cur:
        cur.execute(sql, atualizacoes)
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None


def deletar_projeto(conn, projeto_id):
    with conn.cursor() as cur:
        cur.execute("DELETE FROM projetos WHERE id = %s RETURNING id", (projeto_id,))
        linha = cur.fetchone()
    conn.commit()
    return linha[0] if linha else None


# ---------------------------------------------------------------------------
# Membros do projeto (sub-recurso de projetos)
# ---------------------------------------------------------------------------

def adicionar_membro(conn, projeto_id, nome):
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO projeto_membros (projeto_id, nome) VALUES (%s, %s) RETURNING id",
            (projeto_id, nome),
        )
        novo_id = cur.fetchone()[0]
    conn.commit()
    return novo_id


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
