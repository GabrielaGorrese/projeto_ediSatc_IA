// Opções dos campos de cadastro de projetos (os valores são os que vão para o banco).

export const REPASSE_RECURSO = [
  { valor: "CNPJ_SATC", label: "Para CNPJ SATC" },
  { valor: "CPF_COORDENADOR", label: "Para CPF do coordenador" },
];

export function labelRepasse(valor) {
  return REPASSE_RECURSO.find((r) => r.valor === valor)?.label ?? "";
}

// Objetivos de Desenvolvimento Sustentável da ONU (Agenda 2030).
export const ODS = [
  { numero: 1, nome: "Erradicação da pobreza" },
  { numero: 2, nome: "Fome zero e agricultura sustentável" },
  { numero: 3, nome: "Saúde e bem-estar" },
  { numero: 4, nome: "Educação de qualidade" },
  { numero: 5, nome: "Igualdade de gênero" },
  { numero: 6, nome: "Água potável e saneamento" },
  { numero: 7, nome: "Energia limpa e acessível" },
  { numero: 8, nome: "Trabalho decente e crescimento econômico" },
  { numero: 9, nome: "Indústria, inovação e infraestrutura" },
  { numero: 10, nome: "Redução das desigualdades" },
  { numero: 11, nome: "Cidades e comunidades sustentáveis" },
  { numero: 12, nome: "Consumo e produção responsáveis" },
  { numero: 13, nome: "Ação contra a mudança global do clima" },
  { numero: 14, nome: "Vida na água" },
  { numero: 15, nome: "Vida terrestre" },
  { numero: 16, nome: "Paz, justiça e instituições eficazes" },
  { numero: 17, nome: "Parcerias e meios de implementação" },
];

export const OPCOES_ODS = ODS.map((o) => ({ valor: o.numero, label: `${o.numero}. ${o.nome}` }));

export function labelOds(numero) {
  const ods = ODS.find((o) => o.numero === numero);
  return ods ? `ODS ${ods.numero} · ${ods.nome}` : `ODS ${numero}`;
}

// Mesmas áreas usadas no cadastro de usuários e na triagem de editais.
export const AREAS_INTERESSE = [
  "Inovação",
  "Empreendedorismo",
  "Biotecnologia",
  "Sustentabilidade",
  "Industrial",
  "Marketing",
  "Computação",
  "Mecânica",
  "Elétrica",
];

export const MAX_ODS = 3;
export const MAX_AREAS = 3;

export const PLACEHOLDER_ESCOPO =
  "Acrescente informações adicionais do seu projeto, como descrições breves, contrapartidas, entidades envolvidas, entre outros.";
