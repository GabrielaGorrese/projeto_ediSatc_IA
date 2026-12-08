# Conexão com o banco.
#
# Na API, as conexões vêm de um pool (abrir_pool/fechar_pool, chamados ao subir e
# ao desligar o servidor): em vez de abrir uma conexão nova por requisição, elas
# são reaproveitadas. Fora da API (pipeline, scripts), conectar() abre uma conexão
# direta, como antes.
#
# Nos dois casos o uso é o mesmo:
#     conn = conectar()
#     try: ...
#     finally: conn.close()   # no pool, close() devolve a conexão em vez de fechá-la
import os

import psycopg
from psycopg_pool import ConnectionPool

from config import DATABASE_URL

_pool = None


def abrir_pool():
    global _pool
    if _pool is None:
        _pool = ConnectionPool(
            DATABASE_URL,
            min_size=int(os.getenv("DB_POOL_MIN", "1")),
            max_size=int(os.getenv("DB_POOL_MAX", "10")),
            timeout=30,                               # espera por uma conexão livre
            check=ConnectionPool.check_connection,    # descarta conexões que caíram
            open=False,
        )
        _pool.open()
    return _pool


def fechar_pool():
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


class _ConexaoDoPool:
    """Conexão emprestada do pool. Repassa tudo para a conexão real; close()
    desfaz o que não foi confirmado (commit) e devolve ao pool."""

    def __init__(self, pool):
        self._pool = pool
        self._conn = pool.getconn()

    def __getattr__(self, nome):
        if self._conn is None:
            raise psycopg.InterfaceError("a conexão já foi devolvida ao pool")
        return getattr(self._conn, nome)

    def close(self):
        if self._conn is not None:
            conn, self._conn = self._conn, None
            # Consultas só de leitura deixam a transação aberta (o psycopg abre uma
            # a cada comando). Encerramos aqui, em silêncio: se ficasse para o pool,
            # ele desfaria do mesmo jeito, mas registrando um aviso a cada requisição.
            if conn.info.transaction_status != psycopg.pq.TransactionStatus.IDLE:
                try:
                    conn.rollback()
                except psycopg.Error:
                    pass  # conexão quebrada: o pool descarta
            self._pool.putconn(conn)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


def conectar():
    if _pool is not None:
        return _ConexaoDoPool(_pool)
    return psycopg.connect(DATABASE_URL)
