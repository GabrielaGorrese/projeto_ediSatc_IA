// Datas e prazos de editais. A API manda datas como "dd/mm/aaaa" (prazos) ou
// ISO (datas de criação); "--" ou vazio significa "sem data".

export function parseData(valor) {
  if (!valor || valor === "--") return null;
  const m = String(valor).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  const d = new Date(valor);
  return isNaN(d) ? null : d;
}

export function formatarData(valor) {
  const d = parseData(valor);
  return d ? d.toLocaleDateString("pt-BR") : "—";
}

function hoje() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** "A vencer", "Vencido" ou "Sem prazo". */
export function statusEdital(prazoFinal) {
  const d = parseData(prazoFinal);
  if (!d) return "Sem prazo";
  return d >= hoje() ? "A vencer" : "Vencido";
}

/** Dias até o prazo (negativo se já passou) ou null sem prazo. */
export function diasRestantes(prazoFinal) {
  const d = parseData(prazoFinal);
  if (!d) return null;
  return Math.ceil((d - hoje()) / (1000 * 60 * 60 * 24));
}

export function textoUrgencia(dias, status) {
  if (status === "Sem prazo") return "Sem prazo";
  if (dias === null) return status;
  if (dias < 0) return "Vencido";
  if (dias === 0) return "Vence hoje";
  if (dias === 1) return "Vence amanhã";
  if (dias <= 15) return `Vence em ${dias} dias`;
  return "A vencer";
}

export function textoDiasRestantes(dias) {
  if (dias === 0) return "hoje";
  if (dias === 1) return "amanhã";
  return `faltam ${dias} dias`;
}

// Prazo para submeter projetos: o que vencer primeiro entre o prazo interno
// (15 dias após o edital ser aceito) e o prazo oficial. Calculado pela API;
// editais sem ele (ex.: em triagem) usam o prazo oficial.
export function prazoSubmissao(edital) {
  return edital?.prazo_submissao || edital?.prazo_final;
}
