// Esqueletos de carregamento: blocos cinzas no formato do conteúdo, no lugar
// de "Carregando...". Todos são anunciados a leitores de tela como "Carregando".

export default function Esqueleto({ className = "" }) {
  return <div className={`animate-pulse rounded-md bg-gray-200/80 ${className}`} />;
}

function Carregando({ children, className = "" }) {
  return (
    <div role="status" aria-label="Carregando" className={className}>
      {children}
      <span className="sr-only">Carregando...</span>
    </div>
  );
}

// Grade de cards (listas de editais e projetos).
export function EsqueletoCards({ quantidade = 6, className = "" }) {
  return (
    <Carregando className={`grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3 ${className}`}>
      {Array.from({ length: quantidade }, (_, i) => (
        <div key={i} className="rounded-xl border border-borda bg-white p-5">
          <Esqueleto className="h-6 w-40" />
          <Esqueleto className="mt-5 h-3 w-24" />
          <Esqueleto className="mt-3 h-4 w-full" />
          <Esqueleto className="mt-2 h-4 w-4/5" />
          <Esqueleto className="mt-4 h-3 w-full" />
          <Esqueleto className="mt-2 h-3 w-2/3" />
          <div className="mt-5 flex justify-between border-t border-borda pt-4">
            <Esqueleto className="h-3 w-32" />
            <Esqueleto className="h-8 w-8" />
          </div>
        </div>
      ))}
    </Carregando>
  );
}

// Lista de linhas (notificações, triagem, históricos).
export function EsqueletoLista({ linhas = 5, className = "" }) {
  return (
    <Carregando className={`space-y-2 ${className}`}>
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-lg border border-borda bg-white px-4 py-3">
          <Esqueleto className="h-5 w-5 rounded-full" />
          <div className="flex-1">
            <Esqueleto className="h-4 w-2/3" />
            <Esqueleto className="mt-2 h-3 w-1/3" />
          </div>
          <Esqueleto className="h-5 w-16" />
        </div>
      ))}
    </Carregando>
  );
}

// Página de detalhe: cabeçalho + seções cinzas.
export function EsqueletoPagina({ secoes = 3 }) {
  return (
    <Carregando>
      <Esqueleto className="h-3 w-32" />
      <Esqueleto className="mt-3 h-8 w-3/4 max-w-2xl" />
      <Esqueleto className="mt-3 h-4 w-1/2 max-w-xl" />
      {Array.from({ length: secoes }, (_, i) => (
        <div key={i} className="mt-6 rounded-xl border border-borda bg-cinza p-6">
          <Esqueleto className="h-5 w-40" />
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <Esqueleto className="h-16" />
            <Esqueleto className="h-16" />
          </div>
        </div>
      ))}
    </Carregando>
  );
}

// Indicadores + gráficos (dashboard).
export function EsqueletoPainel() {
  return (
    <Carregando>
      <div className="space-y-6">
        <Esqueleto className="h-44 rounded-2xl" />
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Esqueleto key={i} className="h-40 rounded-2xl" />
          ))}
        </div>
        <Esqueleto className="h-64 rounded-2xl" />
      </div>
    </Carregando>
  );
}
