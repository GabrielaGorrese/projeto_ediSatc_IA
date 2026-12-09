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
# guia de curadoria com IA gerado sozinho quando um edital chega à triagem
CURADORIA_IA_AUTOMATICA = os.getenv('CURADORIA_IA_AUTOMATICA', 'true').strip().lower() in ('true', '1', 'sim')
# perfil da instituição usado pelo guia de curadoria com IA (resumo/curadoriaGemini.py):
# quanto mais preciso (natureza jurídica, cursos, laboratórios, grupos de pesquisa),
# melhor a IA avalia elegibilidade, aderência e capacidade institucional.
PERFIL_INSTITUCIONAL = os.getenv('PERFIL_INSTITUCIONAL') or (
    "SATC (Associação Beneficente da Indústria Carbonífera de Santa Catarina), instituição "
    "privada sem fins lucrativos de Criciúma/SC, mantenedora do Centro Universitário UniSATC "
    "e de escolas de educação básica e técnica. Atua em ensino técnico, graduação, "
    "pós-graduação, pesquisa aplicada, extensão e inovação, com Núcleo de Inovação "
    "Tecnológica (NIT). Áreas de atuação e interesse estratégico: Inovação, "
    "Empreendedorismo, Biotecnologia, Sustentabilidade, Industrial, Marketing, Computação, "
    "Mecânica e Elétrica."
)

# --- E-mail (envio da senha de pesquisadores externos) ------------------------
# Servidor SMTP. Sem SMTP_HOST o cadastro de pesquisadores externos fica
# indisponível, a não ser com EMAIL_CONSOLE=true (só para desenvolvimento: o
# e-mail, com a senha, é escrito no log da API em vez de ser enviado).
SMTP_HOST = os.getenv('SMTP_HOST', '').strip()
SMTP_PORTA = int(os.getenv('SMTP_PORTA', '587'))
SMTP_USUARIO = os.getenv('SMTP_USUARIO', '').strip()
SMTP_SENHA = os.getenv('SMTP_SENHA', '')
# true: conexão SSL direta (porta 465); false: STARTTLS (porta 587)
SMTP_SSL = os.getenv('SMTP_SSL', 'false').strip().lower() in ('true', '1', 'sim')
SMTP_REMETENTE = os.getenv('SMTP_REMETENTE', '').strip() or SMTP_USUARIO
EMAIL_CONSOLE = os.getenv('EMAIL_CONSOLE', 'false').strip().lower() in ('true', '1', 'sim')
# endereço do front-end, usado no link de acesso dos e-mails
FRONTEND_URL = os.getenv('FRONTEND_URL', '').strip().rstrip('/')

# --- Busca automática de editais ----------------------------------------------
# Horário (de Brasília) em que a API busca editais novos em todas as fontes, uma
# vez por dia. Se a API estiver desligada nesse horário, a busca roda assim que
# ela subir, no mesmo dia. Vazio (ou "desligada") desativa a busca automática.
BUSCA_AUTOMATICA_HORARIO = os.getenv('BUSCA_AUTOMATICA_HORARIO', '14:00').strip()
