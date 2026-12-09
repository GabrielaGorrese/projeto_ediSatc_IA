// Selo (badge) padrão do WebNIT SATC. Use sempre este componente para status,
// prazos e etiquetas curtas, para que tamanho e cores sejam iguais no site todo.
//
//   tom:     "sucesso" | "alerta" | "perigo" | "neutro" | "marca" | "info"
//   tamanho: "sm" (listas e cards) | "md" (cabeçalhos de página)
//   Icone:   componente de ícone opcional (heroicons); `ponto` mostra uma bolinha no lugar.

// `selo`: fundo chapado, sem borda; vale para os selos e para as caixas de aviso
// (classesDoTom). `icone`: cor do ícone/ponto, um tom acima do texto.
const TONS = {
  sucesso: {
    selo: "bg-primaria/12 text-primaria-escura",
    icone: "text-primaria",
    ponto: "bg-primaria",
  },
  alerta: {
    selo: "bg-amber-100 text-amber-900",
    icone: "text-amber-600",
    ponto: "bg-amber-500",
  },
  perigo: {
    selo: "bg-red-100/80 text-red-800",
    icone: "text-red-600",
    ponto: "bg-red-500",
  },
  neutro: {
    selo: "bg-cinza-medio text-gray-700",
    icone: "text-gray-500",
    ponto: "bg-gray-400",
  },
  marca: {
    selo: "bg-primaria/12 text-primaria-escura",
    icone: "text-primaria",
    ponto: "bg-primaria",
  },
  info: {
    selo: "bg-sky-100 text-sky-900",
    icone: "text-sky-600",
    ponto: "bg-sky-500",
  },
};

const TAMANHOS = {
  sm: { caixa: "gap-1.5 px-2 py-[3px] text-[11.5px]", icone: "h-3.5 w-3.5" },
  md: { caixa: "gap-1.5 px-2.5 py-1 text-xs", icone: "h-4 w-4" },
};

export default function Selo({ tom = "neutro", tamanho = "sm", Icone, ponto = false, quebrar = false, title, className = "", children }) {
  const t = TONS[tom] ?? TONS.neutro;
  const z = TAMANHOS[tamanho] ?? TAMANHOS.sm;
  return (
    <span
      title={title}
      className={`inline-flex w-fit items-center rounded font-semibold leading-tight ${quebrar ? "max-w-full" : "shrink-0 whitespace-nowrap"} ${z.caixa} ${t.selo} ${className}`}
    >
      {Icone && <Icone className={`${z.icone} shrink-0 ${t.icone}`} aria-hidden="true" />}
      {!Icone && ponto && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.ponto}`} />}
      {children}
    </span>
  );
}

// Classes de cor de um tom, para caixas maiores no mesmo visual dos selos (ex.: avisos).
// A borda fica transparente: quem usa pode manter a classe `border` sem mudar o tamanho.
export function classesDoTom(tom) {
  return `border-transparent ${(TONS[tom] ?? TONS.neutro).selo}`;
}

// Cor do ícone de um tom, para acompanhar classesDoTom.
export function iconeDoTom(tom) {
  return (TONS[tom] ?? TONS.neutro).icone;
}

const STATUS_PROJETO = {
  aprovado: { tom: "sucesso", rotulo: "Aprovado" },
  pendente: { tom: "alerta", rotulo: "Pendente" },
  alteracoes_solicitadas: { tom: "info", rotulo: "Alterações solicitadas" },
  arquivado: { tom: "neutro", rotulo: "Arquivado" },
};

export function SeloStatusProjeto({ status, tamanho = "sm", className = "" }) {
  const s = STATUS_PROJETO[status] ?? { tom: "neutro", rotulo: status || "—" };
  return (
    <Selo tom={s.tom} tamanho={tamanho} ponto className={className}>
      {s.rotulo}
    </Selo>
  );
}

// Tom de um prazo pelos dias que faltam: vencido/até 5 dias = perigo; até 15 = alerta.
export function tomDoPrazo(dias, encerrado = false) {
  if (encerrado || dias == null) return "neutro";
  if (dias <= 5) return "perigo";
  if (dias <= 15) return "alerta";
  return "sucesso";
}
