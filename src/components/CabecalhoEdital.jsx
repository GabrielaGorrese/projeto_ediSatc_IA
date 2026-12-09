import { Link } from "react-router-dom";
import { numeroEmDestaque, dicaNumero } from "../constants/numeroEdital.js";
import AvisoPrazoSubmissao from "./AvisoPrazoSubmissao.jsx";

// Cabeçalho das páginas de um edital (ver o edital e cadastrar projeto), igual nas duas:
// agência, número grande e título à esquerda; o aviso do prazo de submissão à direita.
//   principal: o título do edital é o <h1> da página (na página do edital). Fora dela,
//              o título vira link para o edital e a página usa o seu próprio <h1>.
export default function CabecalhoEdital({ edital, principal = false, children, className = "" }) {
  if (!edital) return null;

  const classeTitulo = edital.codigo
    ? "mt-2 max-w-4xl font-corpo text-lg font-semibold leading-snug text-texto sm:text-xl"
    : "mt-1 max-w-4xl text-2xl leading-snug text-texto sm:text-3xl";
  const titulo = principal ? (
    <h1 className={classeTitulo}>{edital.titulo}</h1>
  ) : (
    <p className={`${classeTitulo} ${edital.codigo ? "" : "font-titulo"}`}>
      <Link to={`/editais/${edital.id}`} className="hover:text-primaria">
        {edital.titulo}
      </Link>
    </p>
  );

  return (
    <header className={className}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between lg:gap-8">
        <div className="min-w-0 flex-1">
          {edital.organizacao && <p className="text-xs font-semibold text-primaria">{edital.organizacao}</p>}
          {edital.codigo && (
            <p className="mt-1 font-titulo text-4xl text-texto sm:text-5xl" title={dicaNumero(edital.codigo)}>
              {numeroEmDestaque(edital.codigo)}
            </p>
          )}
          {titulo}
        </div>
        <AvisoPrazoSubmissao edital={edital} detalhado className="w-fit shrink-0 text-sm lg:max-w-sm" />
      </div>
      {children}
    </header>
  );
}
