"""Migrações versionadas do banco.

Cada arquivo em banco/migracoes/ (NNNN_descricao.sql) é aplicado uma única vez,
em ordem, dentro de uma transação. As versões aplicadas ficam registradas na
tabela schema_migracoes. A API aplica as pendentes ao subir; também dá para
rodar à mão:

    cd backend && python -m banco.migrar

Para mudar o banco, crie um arquivo novo com o próximo número. Nunca altere
uma migração que já foi aplicada em algum ambiente.
"""
from pathlib import Path

PASTA_MIGRACOES = Path(__file__).parent / "migracoes"
# chave do lock: impede que dois processos (ex.: API e pipeline) migrem ao mesmo tempo
_CHAVE_LOCK = 7_420_601


def migracoes_disponiveis():
    return sorted(PASTA_MIGRACOES.glob("[0-9][0-9][0-9][0-9]_*.sql"))


def aplicar_migracoes(conn, avisar=print):
    """Aplica as migrações pendentes. Devolve os nomes das que foram aplicadas."""
    with conn.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(%s)", (_CHAVE_LOCK,))
        cur.execute("""
            CREATE TABLE IF NOT EXISTS schema_migracoes (
                versao      CHAR(4)     PRIMARY KEY,
                nome        TEXT        NOT NULL,
                aplicada_em TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """)
    conn.commit()

    aplicadas = []
    for arquivo in migracoes_disponiveis():
        versao = arquivo.name[:4]
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT pg_advisory_xact_lock(%s)", (_CHAVE_LOCK,))
                cur.execute("SELECT 1 FROM schema_migracoes WHERE versao = %s", (versao,))
                if cur.fetchone():
                    conn.rollback()
                    continue
                cur.execute(arquivo.read_text(encoding="utf-8"))
                cur.execute(
                    "INSERT INTO schema_migracoes (versao, nome) VALUES (%s, %s)",
                    (versao, arquivo.stem),
                )
            conn.commit()
        except Exception as erro:
            conn.rollback()
            raise RuntimeError(f"Falha ao aplicar a migração {arquivo.name}: {erro}") from erro
        aplicadas.append(arquivo.name)
        if avisar:
            avisar(f"Migração aplicada: {arquivo.name}")
    return aplicadas


if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from banco.conexao import conectar

    conn = conectar()
    try:
        feitas = aplicar_migracoes(conn)
        print("Banco atualizado." if feitas else "Nenhuma migração pendente.")
    finally:
        conn.close()
