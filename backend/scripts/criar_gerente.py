# Cria um usuário GERENTE pelo terminal (o cadastro pela tela só cria colaboradores).
# Uso, de dentro da pasta backend:
#     python -m scripts.criar_gerente
import sys
from getpass import getpass

from auth import gerar_hash, normalizar_email, validar_senha
from banco.conexao import conectar
from banco.repositorio import buscar_usuario, criar_usuario


def main():
    nome = input("Nome do gerente: ").strip()
    if not nome:
        sys.exit("Erro: informe o nome.")
    try:
        email = normalizar_email(input("Email: "))
    except ValueError as erro:
        sys.exit(f"Erro: {erro}")

    senha = getpass("Senha: ")
    try:
        validar_senha(senha)
    except ValueError as erro:
        sys.exit(f"Erro: {erro}")
    if getpass("Repita a senha: ") != senha:
        sys.exit("Erro: as senhas não conferem.")

    conn = conectar()
    try:
        if buscar_usuario(conn, email):
            sys.exit("Erro: já existe um usuário com esse email.")
        novo_id = criar_usuario(conn, email, gerar_hash(senha), tags=[], cargo="GERENTE", nome=nome)
        print(f"Gerente criado com sucesso. id={novo_id}")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
