import logo from "../assets/webnit-logo.png";
import logoBranca from "../assets/webnit-logo-branca.png";

// Moldura das telas de acesso (login e cadastro): painel da marca à esquerda, no
// mesmo verde da barra lateral, e o formulário à direita. Em telas pequenas o
// painel some e a logo colorida vai para cima do formulário.

// Campos e rótulos das telas de acesso (mesmo visual dos formulários internos).
export const ROTULO = "block text-sm font-semibold text-texto";
export const CAMPO =
  "mt-1.5 w-full rounded-md border border-borda bg-white px-3 py-2.5 text-sm text-texto placeholder:text-gray-400 outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30";

export default function LayoutAcesso({ titulo, descricao, antes, children, rodape }) {
  return (
    <div className="flex min-h-screen w-full bg-white">
      <aside className="relative hidden w-[44%] max-w-2xl shrink-0 flex-col justify-between overflow-hidden bg-gradient-to-b from-marca to-marca-escura p-12 text-white lg:flex xl:p-16">
        {/* faixas diagonais discretas, ecoando o "W" da logo */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.06]">
          <div className="absolute -right-24 top-0 h-[140%] w-40 origin-top -rotate-[20deg] bg-white" />
          <div className="absolute right-32 top-0 h-[140%] w-40 origin-top -rotate-[20deg] bg-white" />
        </div>

        <div className="relative flex flex-1 flex-col items-center justify-center">
          <img src={logoBranca} alt="WebNIT SATC" className="w-96 max-w-full select-none xl:w-[26rem]" draggable={false} />
          <p className="mt-8 max-w-sm text-left text-lg leading-snug text-white/80">
            A plataforma estratégica de inteligência em oportunidades de fomento
          </p>
        </div>

        <p className="relative text-xs text-white/50">Núcleo de Inovação Tecnológica · SATC</p>
      </aside>

      <main className="flex flex-1 items-center justify-center px-6 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <img src={logo} alt="WebNIT SATC" className="mb-10 w-56 select-none lg:hidden" draggable={false} />
          {antes}
          <h1 className="text-2xl font-bold tracking-tight text-texto sm:text-3xl">{titulo}</h1>
          {descricao && <p className="mt-2 text-sm leading-relaxed text-gray-600">{descricao}</p>}
          <div className="mt-8">{children}</div>
          {rodape && <p className="mt-8 border-t border-borda pt-6 text-center text-sm text-gray-600">{rodape}</p>}
        </div>
      </main>
    </div>
  );
}
