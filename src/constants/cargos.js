import { ShieldCheckIcon, UserIcon, GlobeAltIcon } from "@heroicons/react/24/solid";

// Cargos dos usuários (coluna usuarios.cargo): nome exibido e ícone.
export const CARGO_EXTERNO = "PESQUISADOR_EXTERNO";

export const CARGOS = {
  GERENTE: { nome: "Gerente", Icone: ShieldCheckIcon },
  COLABORADOR: { nome: "Colaborador", Icone: UserIcon },
  [CARGO_EXTERNO]: { nome: "Pesquisador externo", Icone: GlobeAltIcon },
};

export function cargoDe(cargo) {
  return CARGOS[cargo] ?? { nome: cargo ? cargo.charAt(0) + cargo.slice(1).toLowerCase() : "", Icone: UserIcon };
}
