import { parseData, prazoSubmissao } from "../utils/datas.js";

// Barra cinza de filtros/ordenação usada nas listas de editais.

function SortIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2 4h12M3.5 8h9M5 12h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.5 4h11M6 4V2.8A.8.8 0 0 1 6.8 2h2.4a.8.8 0 0 1 .8.8V4M4 4l.6 8.2a1 1 0 0 0 1 .8h4.8a1 1 0 0 0 1-.8L12 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChevronUpDown({ dir }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d={dir === "asc" ? "M2 8l4-4 4 4" : "M2 4l4 4 4-4"}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FiltroBotao({ icon, children, ativo = false, sufixo, onClick, className = "" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition " +
        (ativo
          ? "border-primaria bg-primaria/10 text-primaria "
          : "border-divisor bg-white text-texto hover:bg-gray-50 ") +
        className
      }
    >
      {icon}
      {children}
      {sufixo && <span className="ml-0.5">{sufixo}</span>}
    </button>
  );
}

// `ordem`: null (sem ordenação) | "asc" | "desc"
export function BotaoOrdenar({ ordem, onClick, children }) {
  return (
    <FiltroBotao
      icon={<SortIcon />}
      ativo={!!ordem}
      sufixo={ordem ? <ChevronUpDown dir={ordem} /> : null}
      onClick={onClick}
    >
      {children}
    </FiltroBotao>
  );
}

// Cada clique passa por: sem ordenação -> crescente -> decrescente -> sem ordenação.
export function proximaOrdem(atual) {
  return atual === null ? "asc" : atual === "asc" ? "desc" : null;
}

// Ordena pelo prazo de submissão (sem prazo vai para o fim) ou por organização. Não altera `lista`.
export function ordenarEditais(lista, { ordemPrazo, ordemOrg }) {
  if (ordemPrazo) {
    return [...lista].sort((a, b) => {
      const da = parseData(prazoSubmissao(a));
      const db = parseData(prazoSubmissao(b));
      if (!da && !db) return 0;
      if (!da) return 1;
      if (!db) return -1;
      return ordemPrazo === "asc" ? da - db : db - da;
    });
  }
  if (ordemOrg) {
    return [...lista].sort((a, b) => {
      const oa = a.organizacao || "";
      const ob = b.organizacao || "";
      return ordemOrg === "asc" ? oa.localeCompare(ob, "pt-BR") : ob.localeCompare(oa, "pt-BR");
    });
  }
  return lista;
}

export default function BarraFiltros({ children, temFiltro, onLimpar, className = "" }) {
  return (
    <div className={"flex flex-wrap items-center gap-3 rounded-lg border border-borda bg-cinza p-4 " + className}>
      {children}
      {temFiltro && (
        <FiltroBotao icon={<TrashIcon />} onClick={onLimpar} className="ml-auto">
          Limpar filtros
        </FiltroBotao>
      )}
    </div>
  );
}
