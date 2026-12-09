# Guia de curadoria com IA (Gemini).
#
# Avalia um edital com os mesmos 6 critérios eliminatórios do Procedimento de
# Curadoria V2 (ver curadoria.py) e devolve, para cada critério, uma resposta
# sugerida (sim / nao / incerto) e a justificativa. A recomendação é calculada
# aqui, a partir das respostas, para ser sempre coerente com elas:
#   - algum critério "nao"     -> recomendação "reprovar"
#   - algum critério "incerto" -> recomendação "revisar" (o gerente confere)
#   - todos "sim"              -> recomendação "aprovar"
#
# É só um guia: quem preenche o formulário e decide é o gerente.
#
# Em caso de falha, devolve {"erro": "<motivo legível>"} em vez de levantar exceção.
from datetime import datetime, timezone

import config
import curadoria
from banco.repositorio import DIAS_PARA_AVALIACAO, DIAS_PARA_SUBMISSAO, _data_de_texto, hoje_local
from resumo.resumoGemini import (
    TAMANHO_MAXIMO_PDF_INLINE,
    FalhaResumo,
    _gemini,
    _ler_json,
    baixar_pdf,
    extrair_texto,
    limitar_texto,
)

RESPOSTAS_IA = ["sim", "nao", "incerto"]
SEM_MOTIVO = "Nenhum"

# Prazo mínimo (em dias até o fim das submissões) para a instituição se mobilizar:
# o prazo interno de submissão de projetos + o da avaliação pelos gerentes + folga
# para a montagem da proposta na plataforma da agência.
DIAS_MINIMOS_MOBILIZACAO = DIAS_PARA_SUBMISSAO + DIAS_PARA_AVALIACAO + 5

SCHEMA_RESPOSTA = {
    "type": "object",
    "properties": {
        "criterios": {
            "type": "object",
            "properties": {
                chave: {
                    "type": "object",
                    "properties": {
                        "resposta": {"type": "string", "enum": RESPOSTAS_IA},
                        "justificativa": {"type": "string"},
                    },
                    "required": ["resposta", "justificativa"],
                }
                for chave in curadoria.CHAVES_CRITERIOS
            },
            "required": curadoria.CHAVES_CRITERIOS,
        },
        "motivo_reprovacao": {
            "type": "string",
            "enum": curadoria.MOTIVOS_REPROVACAO + [curadoria.MOTIVO_OUTRO, SEM_MOTIVO],
        },
        "parecer": {"type": "string"},
    },
    "required": ["criterios", "motivo_reprovacao", "parecer"],
}

# Campos do edital (já revisados pelo gerente) enviados junto com o PDF.
CAMPOS_CONTEXTO = [
    ("titulo", "Título"),
    ("codigo", "Número"),
    ("organizacao", "Agência de fomento"),
    ("prazo_inicial", "Abertura das submissões"),
    ("prazo_final", "Prazo final das submissões"),
    ("resumo_prazos", "Cronograma"),
    ("resumo", "Resumo"),
    ("objetivo_principal", "Objetivo principal"),
    ("area_atuacao", "Área de atuação"),
    ("financiamento", "Financiamento"),
    ("custos", "Custos e contrapartidas"),
    ("bolsas", "Bolsas"),
    ("elegibilidade", "Elegibilidade"),
    ("requisitos", "Requisitos"),
    ("desclassificacao", "Motivos de desclassificação"),
    ("submissao", "Processo de submissão"),
    ("outras_informacoes_relevantes", "Outras informações"),
]


def _situacao_prazo(edital):
    prazo = _data_de_texto(edital.get("prazo_final"))
    hoje = hoje_local()
    if prazo is None:
        return f"Hoje é {hoje:%d/%m/%Y}. O prazo final não foi identificado no cadastro: procure-o no texto do edital."
    dias = (prazo - hoje).days
    if dias < 0:
        return f"Hoje é {hoje:%d/%m/%Y}. O prazo final ({prazo:%d/%m/%Y}) JÁ PASSOU há {-dias} dia(s)."
    return f"Hoje é {hoje:%d/%m/%Y}. Faltam {dias} dia(s) para o prazo final ({prazo:%d/%m/%Y})."


def montar_instrucoes(edital):
    criterios = "\n".join(
        f"- {chave}: {pergunta}" for chave, pergunta in curadoria.CRITERIOS
    )
    motivos = "\n".join(f"- {m}" for m in curadoria.MOTIVOS_REPROVACAO)
    contexto = "\n".join(
        f"- {rotulo}: {edital.get(campo)}"
        for campo, rotulo in CAMPOS_CONTEXTO
        if edital.get(campo) not in (None, "", "--", "Não informado")
    )
    return f"""
Você é analista do Núcleo de Inovação Tecnológica (NIT) e aplica o "Procedimento de
Curadoria e Elegibilidade de Editais para Divulgação Institucional". Responda SEMPRE
em português e baseie-se SOMENTE no edital e no perfil da instituição abaixo.
Não invente informações.

PERFIL DA INSTITUIÇÃO
{config.PERFIL_INSTITUCIONAL}

PRAZO
{_situacao_prazo(edital)}
Para mobilização interna e elaboração de uma proposta competitiva, a instituição precisa
de pelo menos {DIAS_MINIMOS_MOBILIZACAO} dias até o prazo final.

CRITÉRIOS ELIMINATÓRIOS (avalie cada um)
{criterios}

Para cada critério devolva:
- resposta: "sim" (atendido), "nao" (não atendido) ou "incerto" (o edital não traz
  informação suficiente para decidir; use só quando realmente faltar informação).
- justificativa: 1 a 2 frases, citando o trecho ou dado do edital que embasa a resposta.

motivo_reprovacao: se algum critério for "nao", o motivo principal, escolhido entre:
{motivos}
- {curadoria.MOTIVO_OUTRO}
Se nenhum critério for "nao", use "{SEM_MOTIVO}".

parecer: visão geral da curadoria em até 3 frases, direta, para orientar o gerente.

DADOS DO EDITAL JÁ CADASTRADOS (revisados pelo gerente)
{contexto or "- (nenhum)"}

Retorne EXCLUSIVAMENTE um JSON (sem markdown) no formato pedido.
"""


def normalizar_resposta(dados):
    if not isinstance(dados, dict) or not isinstance(dados.get("criterios"), dict):
        raise FalhaResumo("A IA respondeu fora do formato esperado (sem 'criterios').")

    criterios = {}
    for chave in curadoria.CHAVES_CRITERIOS:
        item = dados["criterios"].get(chave)
        if not isinstance(item, dict):
            raise FalhaResumo(f"A IA não avaliou o critério '{chave}'.")
        resposta = str(item.get("resposta") or "").strip().lower()
        if resposta not in RESPOSTAS_IA:
            resposta = "incerto"
        criterios[chave] = {
            "resposta": resposta,
            "justificativa": str(item.get("justificativa") or "").strip(),
        }

    respostas = [c["resposta"] for c in criterios.values()]
    if "nao" in respostas:
        recomendacao = "reprovar"
    elif "incerto" in respostas:
        recomendacao = "revisar"
    else:
        recomendacao = "aprovar"

    motivo = str(dados.get("motivo_reprovacao") or "").strip()
    validos = curadoria.MOTIVOS_REPROVACAO + [curadoria.MOTIVO_OUTRO]
    if recomendacao != "reprovar" or motivo not in validos:
        motivo = None

    return {
        "atendidos": respostas.count("sim"),
        "recomendacao": recomendacao,
        "criterios": criterios,
        "motivo_reprovacao": motivo,
        "parecer": str(dados.get("parecer") or "").strip(),
    }


def _chamar_gemini(conteudo):
    from google.genai import errors, types

    try:
        resposta = _gemini().models.generate_content(
            model=config.GEMINI_MODELO,
            contents=conteudo,
            config=types.GenerateContentConfig(
                temperature=0.1,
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


def avaliar_edital(edital):
    """Avalia o edital (dict do banco) pelos critérios de curadoria.

    Devolve {"atendidos", "recomendacao", "criterios", "motivo_reprovacao", "parecer",
    "avisos", "modelo", "gerado_em"} ou {"erro": "..."}.
    """
    from google.genai import types

    avisos = []
    instrucoes = montar_instrucoes(edital)
    try:
        conteudo = None
        link = (edital.get("edital_link") or "").strip()
        if link:
            try:
                pdf = baixar_pdf(link)
                texto = extrair_texto(pdf)
                if texto.strip():
                    texto, cortado = limitar_texto(texto, config.GEMINI_MAX_CARACTERES)
                    if cortado:
                        avisos.append("Edital muito longo: a IA leu só os primeiros e os últimos trechos.")
                    conteudo = [instrucoes + "\nTEXTO DO EDITAL (PDF):\n" + texto]
                elif len(pdf) <= TAMANHO_MAXIMO_PDF_INLINE:
                    conteudo = [types.Part.from_bytes(data=pdf, mime_type="application/pdf"), instrucoes]
                    avisos.append("PDF escaneado: a IA avaliou pela leitura do documento.")
                else:
                    avisos.append("PDF escaneado grande demais: a IA avaliou só pelos dados cadastrados.")
            except FalhaResumo as e:
                print(f"   PDF indisponível para a curadoria: {e}")
                avisos.append("Não foi possível ler o PDF do edital: a IA avaliou só pelos dados cadastrados.")
        if conteudo is None:
            conteudo = [instrucoes]

        print(f"   Curadoria com IA do edital {edital.get('id')}...")
        resultado = normalizar_resposta(_chamar_gemini(conteudo))
    except FalhaResumo as e:
        print(f"   FALHA na curadoria com IA: {e}")
        return {"erro": str(e)}

    resultado["avisos"] = avisos
    resultado["modelo"] = config.GEMINI_MODELO
    resultado["gerado_em"] = datetime.now(timezone.utc).isoformat()
    return resultado
