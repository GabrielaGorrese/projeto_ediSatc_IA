import SideBar from "./SideBar.jsx";

// Moldura das páginas logadas: barra lateral, cabeçalho numa faixa branca e o
// conteúdo numa caixa branca sobre o fundo cinza.
//   cabecalho: o <Header ... faixa /> da página
// Rodapés fixos (classe "rodape-fixo", sticky) ficam dentro da caixa e ocupam a
// largura dela com -mx-5 sm:-mx-8, o mesmo recuo da caixa.
export default function LayoutPagina({ cabecalho, className = "", children }) {
  return (
    <div className="flex h-screen overflow-hidden bg-cinza-medio">
      <SideBar className="h-full flex-shrink-0" />
      <main className="relative flex-1 overflow-y-auto">
        {cabecalho}
        <div className="p-3 sm:p-4">
          <div
            className={`rounded-xl border border-borda bg-white p-5 sm:p-8 has-[.rodape-fixo]:pb-0 ${className}`}
          >
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
