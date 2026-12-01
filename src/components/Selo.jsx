// Selo (badge) padrão do WebNIT SATC. Use sempre este componente para status,
// prazos e etiquetas curtas, para que tamanho e cores sejam iguais no site todo.
//
//   tom:     "sucesso" | "alerta" | "perigo" | "neutro" | "marca"
//   tamanho: "sm" (listas e cards) | "md" (cabeçalhos de página)
//   Icone:   componente de ícone opcional (heroicons); `ponto` mostra uma bolinha no lugar.

const TONS = {
  sucesso: { caixa: "border-green-200 bg-green-50 text-green-800", ponto: "bg-green-500" },
  alerta: { caixa: "border-amber-200 bg-amber-50 text-amber-800", ponto: "bg-amber-500" },
  perigo: { caixa: "border-red-200 bg-red-50 text-red-800", ponto: "bg-red-500" },
  neutro: { caixa: "border-gray-200 bg-gray-50 text-gray-600", ponto: "bg-gray-400" },
  marca: { caixa: "border-primaria/25 bg-primaria/10 text-primaria-escura", ponto: "bg-primaria" },
};

const TAMANHOS = {
  sm: { caixa: "gap-1 px-2 py-0.5 text-[11px]", icone: "h-3 w-3" },
  md: { caixa: "gap-1.5 px-2.5 py-1 text-xs", icone: "h-3.5 w-3.5" },
};

export default function Selo({ tom = "neutro", tamanho = "sm", Icone, ponto = false, quebrar = false, title, className = "", children }) {
  const t = TONS[tom] ?? TONS.neutro;
  const z = TAMANHOS[tamanho] ?? TAMANHOS.sm;
  return (
    <span
      title={title}
      className={`inline-flex w-fit items-center rounded-md border font-medium ${quebrar ? "max-w-full" : "shrink-0 whitespace-nowrap"} ${z.caixa} ${t.caixa} ${className}`}
    >
      {Icone && <Icone className={`${z.icone} shrink-0`} aria-hidden="true" />}
      {!Icone && ponto && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.ponto}`} />}
      {children}
    </span>
  );
}

// Classes de cor de um tom, para caixas maiores que seguem o mesmo padrão (ex.: avisos).
export function classesDoTom(tom) {
  return (TONS[tom] ?? TONS.neutro).caixa;
}

const STATUS_PROJETO = {
  aprovado: { tom: "sucesso", rotulo: "Aprovado" },
  pendente: { tom: "alerta", rotulo: "Pendente" },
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
