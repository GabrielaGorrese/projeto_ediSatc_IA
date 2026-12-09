// Peças do padrão de página do WebNIT SATC (o mesmo da triagem de editais):
// cabeçalho com título e ações, e seções em quadrados cinzas com título.

export function CabecalhoPagina({ antes, titulo, descricao, acoes, children, className = "" }) {
  return (
    <header className={className}>
      {antes}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold leading-snug tracking-tight text-texto sm:text-3xl">{titulo}</h1>
          {descricao && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-gray-600">{descricao}</p>}
        </div>
        {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
      </div>
      {children}
    </header>
  );
}

export default function Secao({ titulo, Icone, descricao, acao, className = "", children }) {
  return (
    <section className={`mt-6 rounded-xl border border-borda bg-cinza p-5 sm:p-6 ${className}`}>
      {(titulo || acao) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            {titulo && (
              <h2 className="flex items-center gap-2 text-lg text-primaria">
                {Icone && <Icone className="h-5 w-5 shrink-0" aria-hidden="true" />}
                {titulo}
              </h2>
            )}
            {descricao && <p className="mt-0.5 text-xs text-gray-500">{descricao}</p>}
          </div>
          {acao}
        </div>
      )}
      {children}
    </section>
  );
}

// Classes dos botões, para manter o mesmo visual em todas as páginas.
export const BOTAO = {
  primario:
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border border-primaria bg-primaria px-4 py-2 text-sm font-semibold text-white transition hover:bg-primaria-escura disabled:cursor-not-allowed disabled:opacity-50",
  secundario:
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border border-primaria bg-white px-4 py-2 text-sm font-semibold text-primaria transition hover:bg-primaria/10 disabled:cursor-not-allowed disabled:opacity-50",
  neutro:
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border border-borda bg-white px-4 py-2 text-sm font-semibold text-texto transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50",
  perigo:
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border border-borda bg-white px-4 py-2 text-sm font-semibold text-perigo transition hover:bg-perigo/10 disabled:cursor-not-allowed disabled:opacity-50",
};
