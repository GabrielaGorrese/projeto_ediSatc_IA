# Resumo e classificação de editais por IA (Gemini ou Ollama).
#
# Fluxo: baixa o PDF -> extrai o texto -> manda para a IA -> confere a resposta.
# Os dois provedores usam o MESMO prompt e o MESMO schema de resposta, que é o
# formato lido por banco.repositorio.inserir_edital().
#
# Em caso de falha, as funções devolvem {"erro": "<motivo legível>"} em vez de
# levantar exceção; o pipeline grava o motivo no edital para o gerente ver.
import io
import json

import PyPDF2
import requests

import config

AREAS = [
    "Inovação", "Empreendedorismo", "Biotecnologia", "Sustentabilidade",
    "Industrial", "Marketing", "Computação", "Mecânica", "Elétrica",
]

CAMPOS_TEXTO = [
    "resumo", "objetivo_principal", "area_atuacao", "custos", "bolsas", "financiamento",
    "elegibilidade", "requisitos", "desclassificacao", "submissao",
]

# JSON Schema da resposta (usado pelo Gemini e pelo Ollama).
SCHEMA_RESPOSTA = {
    "type": "object",
    "properties": {
        "resumo_edital": {
            "type": "object",
            "properties": {
                **{campo: {"type": "string"} for campo in CAMPOS_TEXTO},
                "pesquisadores_necessarios": {"type": "array", "items": {"type": "string"}, "maxItems": 4},
                "prazos": {
                    "type": "object",
                    "properties": {
                        "abertura_submissoes": {"type": "string"},
                        "limite_submissoes": {"type": "string"},
                        "divulgacao_resultados": {"type": "string"},
                    },
                    "required": ["abertura_submissoes", "limite_submissoes", "divulgacao_resultados"],
                },
                "tags": {
                    "type": "array",
                    "items": {"type": "string", "enum": AREAS},
                    "minItems": 1,
                    "maxItems": 3,
                },
            },
            "required": CAMPOS_TEXTO + ["pesquisadores_necessarios", "prazos", "tags"],
        }
    },
    "required": ["resumo_edital"],
}

INSTRUCOES = f"""
Analise o texto do edital a seguir e responda SEMPRE em português.

Sua tarefa é atuar como um analista. Resuma os detalhes do edital, catalogando-os
para facilitar o trabalho dos colaboradores. Seja objetivo e claro.
Não invente informações que não estejam no texto.
Se algum campo não for encontrado no edital, retorne somente "Não informado".

Campos:
- resumo: visão geral do edital, focando nos principais pontos e ofertas. Direta, curta e objetiva. (Máximo de linhas: 4)
- objetivo_principal: principal objetivo do edital. Ressalte o que ele busca aprimorar e como. (Máximo de linhas: 2)
- area_atuacao: grandes áreas de atuação, focando em cursos de graduação ou setores de serviço. (Máximo de linhas: 2)
- pesquisadores_necessarios: áreas e perfis necessários para o sucesso do edital, com justificativa. (Um item por perfil, no máximo 4)
- custos: custos e recursos envolvidos para os participantes e possíveis contrapartidas. (Máximo de linhas: 2)
- bolsas: bolsas oferecidas, com valores, critérios, quantidade e duração. (Máximo de linhas: 4)
- financiamento: valor total disponibilizado pela organização em R$, exato ou em faixa. (Somente moeda e valor, ex: "R$ 500.000,00" ou "R$ 500.000,00 a R$ 1.000.000,00")
- prazos: três datas no formato dd/mm/aaaa: abertura das submissões, limite das submissões e divulgação dos resultados.
- elegibilidade: critérios de elegibilidade: quem pode participar e quais as restrições. (Máximo de linhas: 4)
- requisitos: requisitos obrigatórios: documentação, qualificações e experiência. (Máximo de linhas: 4)
- desclassificacao: motivos que podem levar à desclassificação. (Máximo de linhas: 4)
- submissao: processo de submissão: etapas, formatos aceitos e prazos. (Máximo de linhas: 4)
- tags: EXATAMENTE 3 tags que definam o edital, escolhidas exclusivamente entre:
  {", ".join(AREAS)}

Retorne EXCLUSIVAMENTE um JSON (sem markdown) com a chave "resumo_edital" contendo esses campos.
"""

TAMANHO_MAXIMO_PDF = 30 * 1024 * 1024
# PDFs até este tamanho podem ir direto para o Gemini (limite de envio inline).
TAMANHO_MAXIMO_PDF_INLINE = 18 * 1024 * 1024
MARCA_CORTE = "\n\n[... trecho do meio do edital omitido por tamanho ...]\n\n"


class FalhaResumo(Exception):
    """Falha com mensagem para o gerente (gravada no edital)."""


# ---------------------------------------------------------------------------
# PDF
# ---------------------------------------------------------------------------

def baixar_pdf(url):
    try:
        resposta = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=60, stream=True)
        resposta.raise_for_status()
        conteudo = b""
        for bloco in resposta.iter_content(1024 * 256):
            conteudo += bloco
            if len(conteudo) > TAMANHO_MAXIMO_PDF:
                raise FalhaResumo(f"O PDF passa de {TAMANHO_MAXIMO_PDF // (1024 * 1024)} MB.")
    except requests.exceptions.RequestException as e:
        raise FalhaResumo(f"Não foi possível baixar o PDF: {e}")
    if not conteudo.lstrip().startswith(b"%PDF"):
        raise FalhaResumo("O link do edital não aponta para um arquivo PDF.")
    return conteudo


def extrair_texto(pdf):
    try:
        leitor = PyPDF2.PdfReader(io.BytesIO(pdf))
        return "\n".join(t for t in (p.extract_text() for p in leitor.pages) if t)
    except Exception as e:
        raise FalhaResumo(f"Não foi possível ler o PDF: {e}")


def limitar_texto(texto, limite):
    """Corta textos muito longos mantendo o começo (regras, elegibilidade) e o
    fim (cronograma, prazos), que costumam ser as partes mais importantes."""
    if limite <= 0 or len(texto) <= limite:
        return texto, False
    inicio = int(limite * 0.75)
    fim = limite - inicio
    return texto[:inicio] + MARCA_CORTE + texto[-fim:], True


# ---------------------------------------------------------------------------
# Resposta
# ---------------------------------------------------------------------------

def normalizar_resposta(dados):
    """Confere a resposta da IA e devolve no formato do banco ({"resumo_edital": {...}})."""
    r = dados.get("resumo_edital") if isinstance(dados, dict) else None
    if not isinstance(r, dict):
        raise FalhaResumo("A IA respondeu fora do formato esperado (sem 'resumo_edital').")

    def texto(v):
        if isinstance(v, (list, dict)):
            v = json.dumps(v, ensure_ascii=False)
        return str(v).strip() if v is not None else None

    resumo = {campo: texto(r.get(campo)) for campo in CAMPOS_TEXTO}
    if not any(v and v != "Não informado" for v in resumo.values()):
        raise FalhaResumo("A IA não encontrou informações no edital (todos os campos vazios).")

    pesquisadores = r.get("pesquisadores_necessarios") or []
    resumo["pesquisadores_necessarios"] = [texto(p) for p in pesquisadores if p][:4] if isinstance(pesquisadores, list) else [texto(pesquisadores)]

    prazos = r.get("prazos") if isinstance(r.get("prazos"), dict) else {}
    resumo["prazos"] = {
        chave: texto(prazos.get(chave)) or "Não informado"
        for chave in ("abertura_submissoes", "limite_submissoes", "divulgacao_resultados")
    }

    tags = r.get("tags") if isinstance(r.get("tags"), list) else []
    resumo["tags"] = list(dict.fromkeys(t for t in tags if t in AREAS))[:3]
    return {"resumo_edital": resumo}


def _ler_json(texto):
    try:
        return json.loads(texto or "")
    except json.JSONDecodeError:
        raise FalhaResumo("A IA não retornou um JSON válido.")


# ---------------------------------------------------------------------------
# Provedores
# ---------------------------------------------------------------------------

_cliente_gemini = None


def _gemini():
    global _cliente_gemini
    if _cliente_gemini is None:
        if not config.GEMINI_API_KEY:
            raise FalhaResumo("GEMINI_API_KEY não configurada no .env.")
        from google import genai
        from google.genai import types
        _cliente_gemini = genai.Client(
            api_key=config.GEMINI_API_KEY,
            http_options=types.HttpOptions(
                timeout=180_000,  # ms
                # tenta de novo sozinho em limite de cota e instabilidade do serviço
                retry_options=types.HttpRetryOptions(
                    attempts=3, initial_delay=5, max_delay=60, http_status_codes=[429, 500, 502, 503, 504]
                ),
            ),
        )
    return _cliente_gemini


def _resumir_com_gemini(texto=None, pdf=None):
    from google.genai import errors, types

    if texto is not None:
        conteudo = [INSTRUCOES + "\nTexto extraído do edital (PDF):\n" + texto]
    else:
        # PDF escaneado: o Gemini lê o documento (inclusive imagens) diretamente
        conteudo = [types.Part.from_bytes(data=pdf, mime_type="application/pdf"), INSTRUCOES]
    try:
        resposta = _gemini().models.generate_content(
            model=config.GEMINI_MODELO,
            contents=conteudo,
            config=types.GenerateContentConfig(
                temperature=0.2,
                response_mime_type="application/json",
                response_json_schema=SCHEMA_RESPOSTA,
            ),
        )
    except errors.APIError as e:
        raise FalhaResumo(f"Erro na API do Gemini ({e.code}): {e.message}")
    except Exception as e:
        raise FalhaResumo(f"Erro ao chamar o Gemini: {e}")
    if not resposta.text:
        motivo = getattr(resposta.candidates[0], "finish_reason", None) if resposta.candidates else None
        raise FalhaResumo(f"O Gemini não devolveu resposta (motivo: {motivo or 'desconhecido'}).")
    return _ler_json(resposta.text)


def _resumir_com_ollama(texto):
    payload = {
        "model": config.OLLAMA_MODELO,
        "prompt": INSTRUCOES + "\nTexto extraído do edital (PDF):\n" + texto,
        "stream": False,
        # structured outputs: o schema força o modelo a respeitar a estrutura
        "format": SCHEMA_RESPOSTA,
        "options": {"temperature": 0.2, "num_ctx": config.OLLAMA_NUM_CTX, "num_predict": 2048},
    }
    try:
        resposta = requests.post(f"{config.OLLAMA_URL}/api/generate", json=payload, timeout=600)
        resposta.raise_for_status()
    except requests.RequestException as e:
        raise FalhaResumo(f"Erro na API do Ollama: {e}")
    return _ler_json(resposta.json().get("response", ""))


# ---------------------------------------------------------------------------
# Entrada principal
# ---------------------------------------------------------------------------

def analisar_edital_pdf(url, provedor=None):
    """Resume o edital do PDF em `url`.

    Devolve {"resumo_edital": {...}} ou {"erro": "..."}; com {"avisos": [...]}
    quando algo merece atenção (ex.: texto cortado, PDF escaneado).
    """
    provedor = (provedor or config.IA_PROVEDOR).lower()
    avisos = []
    try:
        if provedor not in ("gemini", "ollama"):
            raise FalhaResumo(f"IA_PROVEDOR desconhecido: {provedor} (use gemini ou ollama).")
        print(f"   Baixando PDF: {url[:70]}...")
        pdf = baixar_pdf(url)
        texto = extrair_texto(pdf)

        if not texto.strip():
            # PDF só com imagens (escaneado)
            if provedor != "gemini":
                raise FalhaResumo(
                    "PDF escaneado (só imagem): o Ollama não lê imagens. "
                    "Use IA_PROVEDOR=gemini ou preencha o resumo manualmente."
                )
            if len(pdf) > TAMANHO_MAXIMO_PDF_INLINE:
                raise FalhaResumo("PDF escaneado grande demais para ser lido pela IA. Preencha o resumo manualmente.")
            avisos.append("PDF escaneado (só imagem): o resumo foi feito pela leitura do documento pelo Gemini.")
            print("   PDF sem texto: enviando o documento para o Gemini ler...")
            bruto = _resumir_com_gemini(pdf=pdf)
        else:
            limite = config.GEMINI_MAX_CARACTERES if provedor == "gemini" else config.OLLAMA_NUM_CTX * 3
            texto, cortado = limitar_texto(texto, limite)
            if cortado:
                avisos.append(f"Edital muito longo: a IA leu só os primeiros e os últimos trechos ({limite:,} caracteres).".replace(",", "."))
            print(f"   Resumindo com {provedor.capitalize()}...")
            bruto = _resumir_com_gemini(texto=texto) if provedor == "gemini" else _resumir_com_ollama(texto)

        resultado = normalizar_resposta(bruto)
    except FalhaResumo as e:
        print(f"   FALHA no resumo: {e}")
        return {"erro": str(e)}
    if avisos:
        resultado["avisos"] = avisos
    return resultado


# Nomes antigos, mantidos por compatibilidade.
def analisar_edital_pdf_gemini(url):
    return analisar_edital_pdf(url, "gemini")


def analisar_edital_pdf_ollama(url):
    return analisar_edital_pdf(url, "ollama")
