# criar_gerente.py
import sys
from banco.conexao import conectar
from banco.repositorio import criar_usuario, buscar_usuario
from api.servidor import gerar_hash

def main():
    email = input("Email do gerente: ").strip()
    senha = input("Senha: ").strip()

    conn = conectar()
    try:
        if buscar_usuario(conn, email):
            print("Erro: já existe um usuário com esse email.")
            sys.exit(1)

        senha_hash = gerar_hash(senha)
        novo_id = criar_usuario(conn, email, senha_hash, tags=[], cargo="GERENTE")
        print(f"Gerente criado com sucesso. id={novo_id}")
    finally:
        conn.close()

if __name__ == "__main__":
    main()