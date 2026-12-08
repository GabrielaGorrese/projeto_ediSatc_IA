# Backend — WebNIT SATC

API (FastAPI) e pipeline de coleta e resumo de editais do WebNIT SATC.
Instalação, configuração (`.env`), execução e a lista de endpoints estão no
[README principal](../README.md).

## Pastas

| Caminho | Conteúdo |
|---------|----------|
| `api/servidor.py` | Endpoints da API, autenticação por token e regras de permissão |
| `api/uploads/` | Arquivos enviados pelos usuários (criada em uso, fora do git) |
| `banco/conexao.py` | Conexão com o PostgreSQL (pool na API, conexão direta nos scripts) |
| `banco/migracoes/` | Estrutura do banco em migrações SQL numeradas |
| `banco/migrar.py` | Aplica as migrações pendentes (`python -m banco.migrar`) |
| `banco/repositorio.py` | Consultas e regras de negócio que tocam o banco |
| `pipeline.py` | Coleta → resumo com IA → gravação em triagem (`python pipeline.py`) |
| `scraping/scraping.py` | Coletores (Selenium). Só o da FAPESC está em uso |
| `resumo/resumoGemini.py` | Resumo e classificação com Gemini (ou Ollama) |
| `planilha/` | Gravação opcional dos editais no Google Sheets (`GRAVAR_SHEETS=true`) |
| `scripts/criar_gerente.py` | Cria um usuário gerente (`python -m scripts.criar_gerente`) |
| `auth.py` | Hash de senha e validação de senha e e-mail |
| `config.py` | Leitura das variáveis de ambiente |

Rode todos os comandos de dentro desta pasta, com o ambiente virtual ativo.

## Histórico

Este backend começou como um script que coletava editais e os gravava numa
planilha do Google Sheets. A planilha virou uma integração opcional: hoje os
editais ficam no PostgreSQL e são exibidos pela aplicação React da raiz do
repositório.
