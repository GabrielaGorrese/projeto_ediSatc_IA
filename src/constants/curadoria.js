import { CheckCircleIcon, QuestionMarkCircleIcon, XCircleIcon } from "@heroicons/react/24/solid";

// Procedimento de Curadoria e Elegibilidade de Editais (V2).
// Cópia das listas de backend/curadoria.py: mudou lá, mude aqui.

// Critérios eliminatórios: o edital só é aprovado se TODOS forem "sim".
export const CRITERIOS_CURADORIA = [
  { chave: "elegibilidade", pergunta: "A SATC atende aos requisitos de elegibilidade previstos no edital?" },
  {
    chave: "aderencia",
    pergunta:
      "O tema e os objetivos do edital possuem aderência às áreas de atuação e interesses estratégicos da instituição?",
  },
  {
    chave: "interesse",
    pergunta: "Existe potencial interesse de pesquisadores, grupos de pesquisa ou áreas institucionais no tema proposto?",
  },
  {
    chave: "prazo",
    pergunta: "O prazo disponível é suficiente para mobilização interna e elaboração de propostas competitivas?",
  },
  {
    chave: "capacidade",
    pergunta: "As exigências de contrapartida, infraestrutura ou equipe são compatíveis com a capacidade institucional?",
  },
  {
    chave: "potencial",
    pergunta:
      "O potencial de captação de recursos, geração de conhecimento, inovação ou fortalecimento institucional justifica sua divulgação?",
  },
];

// Motivo principal em caso de reprovação ("Outro" tem texto livre).
export const MOTIVOS_REPROVACAO = [
  "Instituição não elegível",
  "Tema sem aderência estratégica",
  "Prazo insuficiente para preparação da proposta",
  "Contrapartida inviável",
  "Exigências técnicas incompatíveis",
  "Impedimento jurídico ou regulatório",
  "Público-alvo incompatível",
];

/** "aprovado" (todos sim), "reprovado" (algum não) ou "incompleto". */
export function resultadoCuradoria(curadoria) {
  const respostas = CRITERIOS_CURADORIA.map((c) => curadoria?.criterios?.[c.chave] ?? null);
  if (respostas.includes("nao")) return "reprovado";
  if (respostas.every((r) => r === "sim")) return "aprovado";
  return "incompleto";
}

/** O que falta para o edital poder ser aceito (lista vazia = pode aceitar). */
export function pendenciasCuradoria(curadoria) {
  const falta = [];
  const resultado = resultadoCuradoria(curadoria);
  if (resultado === "reprovado") falta.push("há critérios marcados como \"Não\" (edital reprovado)");
  if (resultado === "incompleto") falta.push("responda todos os critérios eliminatórios");
  return falta;
}

/** Motivo de descarte sugerido pela curadoria (texto gravado no edital). */
export function motivoDaCuradoria(curadoria) {
  if (resultadoCuradoria(curadoria) !== "reprovado") return "";
  if (curadoria.motivo_reprovacao === "Outro") return (curadoria.motivo_outro || "").trim() || "Outro";
  return curadoria.motivo_reprovacao || "";
}

// Sugestões da IA: um confere (atendido), um X (não atendido) ou uma interrogação
// (o edital não traz informação suficiente para decidir).
export const RESPOSTA_IA = {
  sim: { texto: "Atendido", Icone: CheckCircleIcon, cor: "text-primaria", fundo: "border-transparent bg-primaria/12 text-primaria-escura" },
  nao: { texto: "Não atendido", Icone: XCircleIcon, cor: "text-red-600", fundo: "border-transparent bg-red-100/80 text-red-800" },
  incerto: {
    texto: "Sem informação suficiente",
    Icone: QuestionMarkCircleIcon,
    cor: "text-amber-600",
    fundo: "border-transparent bg-amber-100 text-amber-900",
  },
};

export const RECOMENDACAO_IA = {
  aprovar: { ...RESPOSTA_IA.sim, texto: "Recomenda aprovar", curto: "IA: aprovar", tom: "sucesso" },
  revisar: { ...RESPOSTA_IA.incerto, texto: "Requer revisão", curto: "IA: revisar", tom: "alerta" },
  reprovar: { ...RESPOSTA_IA.nao, texto: "Recomenda reprovar", curto: "IA: reprovar", tom: "perigo" },
};

/** Quantos critérios a IA considerou atendidos. */
export const criteriosAtendidosIA = (avaliacao) =>
  CRITERIOS_CURADORIA.filter((c) => avaliacao?.criterios?.[c.chave]?.resposta === "sim").length;

export const RESULTADO_CURADORIA = {
  aprovado: { texto: "Curadoria aprovada", tom: "sucesso" },
  reprovado: { texto: "Curadoria reprovada", tom: "perigo" },
  incompleto: { texto: "Curadoria incompleta", tom: "neutro" },
};
