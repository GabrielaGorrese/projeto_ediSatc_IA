import { MOTIVOS_REPROVACAO } from "./curadoria.js";

// Motivos sugeridos ao descartar um edital na triagem ou arquivar um projeto.
// Alimentam os indicadores do Dashboard interno; "Outro" abre um campo livre.
// Os do edital são os mesmos da reprovação no Procedimento de Curadoria.
export const MOTIVOS_DESCARTE_EDITAL = MOTIVOS_REPROVACAO;

export const MOTIVOS_ARQUIVAMENTO_PROJETO = [
  "Documentação incompleta",
  "Fora do escopo do edital",
  "Inviabilidade técnica ou financeira",
  "Equipe insuficiente",
  "Prazo do edital encerrado",
];

export const MOTIVO_OUTRO = "Outro";
