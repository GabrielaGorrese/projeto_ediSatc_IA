import os

from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / '.env')

DATABASE_URL = os.getenv('DATABASE_URL')
GEMINI_API_KEY = os.getenv('GEMINI_API_KEY')
GEMINI_MODELO = os.getenv('GEMINI_MODELO') or 'gemini-2.5-flash'
# provedor de IA do pipeline: gemini (padrão) ou ollama
IA_PROVEDOR = os.getenv('IA_PROVEDOR', 'gemini').strip().lower()
# limite de texto do edital enviado ao Gemini (~4 caracteres por token)
GEMINI_MAX_CARACTERES = int(os.getenv('GEMINI_MAX_CARACTERES', '300000'))
OLLAMA_URL = os.getenv('OLLAMA_URL', 'http://localhost:11434').rstrip('/')
OLLAMA_MODELO = os.getenv('OLLAMA_MODELO', 'qwen2.5:7b')
OLLAMA_NUM_CTX = int(os.getenv('OLLAMA_NUM_CTX', '8192'))
LIMITE_EDITAIS = int(os.getenv('LIMITE_EDITAIS', '0'))
# só grava na planilha com GRAVAR_SHEETS=true (antes a comparação estava invertida)
GRAVAR_SHEETS = os.getenv('GRAVAR_SHEETS', 'false').strip().lower() in ('true', '1', 'sim')
PLANILHA_ID = os.getenv('PLANILHA_ID', "")
