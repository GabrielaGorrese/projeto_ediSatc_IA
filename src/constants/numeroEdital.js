// Número do edital em destaque (ex.: "N° 47/2026").
//
// As chamadas da FINEP não têm número oficial: o WebNIT as numera como
// "FINEP-01/2026" (sequência por ano de publicação). Nos números grandes, a
// agência já aparece logo acima, então o prefixo sai e fica só "N° 01/2026";
// o código completo continua no banco, na busca e nas notificações.
const PREFIXO_INTERNO = /^FINEP-/;

export function numeroInterno(codigo) {
  return PREFIXO_INTERNO.test(codigo ?? "");
}

export function numeroEmDestaque(codigo) {
  return `N°\u00a0${(codigo ?? "").replace(PREFIXO_INTERNO, "")}`;
}

// title do número: explica de onde vem a numeração interna
export function dicaNumero(codigo) {
  return numeroInterno(codigo)
    ? `Numeração interna do WebNIT (${codigo}): a FINEP não numera as chamadas públicas.`
    : undefined;
}
