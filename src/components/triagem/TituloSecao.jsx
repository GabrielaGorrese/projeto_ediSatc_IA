import { ChevronRightIcon } from "@heroicons/react/24/outline";

// Cabeçalho das seções (quadros cinzas) da revisão de editais: título verde com
// ícone. `children` fica à direita (ações, selos).
// Com `onAlternar`, a seção é recolhível: o título vira um botão com uma setinha.
export default function TituloSecao({ Icone, titulo, children, aberto = true, onAlternar }) {
  const conteudoTitulo = (
    <>
      {onAlternar && (
        <ChevronRightIcon
          className={`h-4 w-4 shrink-0 transition-transform ${aberto ? "rotate-90" : ""}`}
          aria-hidden="true"
        />
      )}
      {Icone && <Icone className="h-5 w-5 shrink-0" aria-hidden="true" />}
      {titulo}
    </>
  );
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold text-primaria">
        {onAlternar ? (
          <button
            type="button"
            onClick={onAlternar}
            aria-expanded={aberto}
            className="-ml-1 flex cursor-pointer items-center gap-2 rounded-md px-1 hover:text-primaria-escura"
          >
            {conteudoTitulo}
          </button>
        ) : (
          <span className="flex items-center gap-2">{conteudoTitulo}</span>
        )}
      </h2>
      {children}
    </div>
  );
}

// Subtítulo dentro de uma seção (ex.: "Critérios eliminatórios").
export function Subtitulo({ Icone, children }) {
  return (
    <h3 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-gray-500">
      {Icone && <Icone className="h-4 w-4 text-primaria" aria-hidden="true" />}
      {children}
    </h3>
  );
}
