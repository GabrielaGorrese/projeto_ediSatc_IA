# Regras do Procedimento de Curadoria e Elegibilidade de Editais (V2).
#
# Usado pela API (validar o formulário e bloquear o aceite de editais reprovados)
# e pelo guia com IA (mesmos critérios). O front tem uma cópia destas listas em
# src/constants/curadoria.js: mudou aqui, mude lá.

# Critérios eliminatórios (item 4 do procedimento). O edital só é aprovado se
# TODOS forem atendidos.
CRITERIOS = [
    ("elegibilidade", "A SATC atende aos requisitos de elegibilidade previstos no edital?"),
    ("aderencia", "O tema e os objetivos do edital possuem aderência às áreas de atuação e interesses estratégicos da instituição?"),
    ("interesse", "Existe potencial interesse de pesquisadores, grupos de pesquisa ou áreas institucionais no tema proposto?"),
    ("prazo", "O prazo disponível é suficiente para mobilização interna e elaboração de propostas competitivas?"),
    ("capacidade", "As exigências de contrapartida, infraestrutura ou equipe são compatíveis com a capacidade institucional?"),
    ("potencial", "O potencial de captação de recursos, geração de conhecimento, inovação ou fortalecimento institucional justifica sua divulgação?"),
]
CHAVES_CRITERIOS = [chave for chave, _ in CRITERIOS]

# Motivo principal em caso de reprovação ("Outro" tem texto livre).
MOTIVOS_REPROVACAO = [
    "Instituição não elegível",
    "Tema sem aderência estratégica",
    "Prazo insuficiente para preparação da proposta",
    "Contrapartida inviável",
    "Exigências técnicas incompatíveis",
    "Impedimento jurídico ou regulatório",
    "Público-alvo incompatível",
]
MOTIVO_OUTRO = "Outro"

RESPOSTAS = ("sim", "nao")


def resultado(curadoria):
    """'aprovado' (todos sim), 'reprovado' (algum não) ou 'incompleto'."""
    respostas = (curadoria or {}).get("criterios") or {}
    valores = [respostas.get(chave) for chave in CHAVES_CRITERIOS]
    if "nao" in valores:
        return "reprovado"
    if all(v == "sim" for v in valores):
        return "aprovado"
    return "incompleto"


def pendencias_para_aceite(curadoria):
    """Lista do que falta para o edital poder ser aceito (vazia = pode aceitar)."""
    if not curadoria:
        return ["preencha o formulário de curadoria"]
    falta = []
    situacao = resultado(curadoria)
    if situacao == "reprovado":
        falta.append("há critérios eliminatórios marcados como \"Não\" (o edital está reprovado)")
    elif situacao == "incompleto":
        falta.append("responda todos os critérios eliminatórios")
    return falta


def com_resultado(curadoria):
    """Cópia da curadoria com o resultado calculado (para o front)."""
    if not curadoria:
        return None
    return {**curadoria, "resultado": resultado(curadoria)}
