import { Link } from "react-router-dom";
import { numeroEmDestaque, dicaNumero } from "../constants/numeroEdital.js";

// Identificação de um edital, igual em todo o site: agência em cima, o número
// do edital em destaque (ex.: "N° 47/2026") e o título logo abaixo/ao lado.
//   variante "card":   dentro dos cards de listagem
//   variante "pagina": no topo de páginas ligadas a um edital (cadastrar/editar/ver projeto),
//                      com link para a página do edital
export default function IdentificacaoEdital({ edital, variante = "card", linhas = 3, className = "" }) {
  if (!edital) return null;
  const clamp = { 2: "line-clamp-2", 3: "line-clamp-3", 4: "line-clamp-4" }[linhas] ?? "line-clamp-3";
  const agencia = edital.organizacao && (
    <p className="text-xs font-semibold text-primaria">{edital.organizacao}</p>
  );

  if (variante === "pagina") {
    const titulo = (
      <Link
        to={`/editais/${edital.id}`}
        className="block max-w-3xl text-sm leading-snug text-gray-600 hover:text-primaria line-clamp-2"
      >
        {edital.titulo}
      </Link>
    );
    return (
      <div className={className}>
        {agencia}
        {edital.codigo ? (
          <div className="mt-1 flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
            <Link
              to={`/editais/${edital.id}`}
              className="shrink-0 font-titulo text-3xl font-bold tracking-tight text-texto hover:text-primaria sm:text-4xl"
              title={dicaNumero(edital.codigo)}
            >
              {numeroEmDestaque(edital.codigo)}
            </Link>
            <div className="hidden w-px self-stretch bg-divisor sm:block" />
            {titulo}
          </div>
        ) : (
          <div className="mt-1">{titulo}</div>
        )}
      </div>
    );
  }

  return (
    <div className={className}>
      {agencia}
      {edital.codigo ? (
        <>
          <p className="mt-1 font-titulo text-3xl font-bold tracking-tight text-texto" title={dicaNumero(edital.codigo)}>{numeroEmDestaque(edital.codigo)}</p>
          <h3 className={`mt-2 text-[15px] font-semibold leading-snug text-texto ${clamp}`}>{edital.titulo}</h3>
        </>
      ) : (
        <h3 className={`mt-1 text-base font-bold leading-snug text-texto ${clamp}`}>{edital.titulo}</h3>
      )}
    </div>
  );
}
