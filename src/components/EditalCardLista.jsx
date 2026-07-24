import { Link } from "react-router-dom";
import { FolderIcon, UserCircleIcon, ChevronRightIcon } from "@heroicons/react/24/solid";

function parseData(valor) {
  if (!valor || valor === "--") return null;
  const m = String(valor).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  const d = new Date(valor);
  return isNaN(d) ? null : d;
}

function formatarData(valor) {
  const d = parseData(valor);
  return d ? d.toLocaleDateString("pt-BR") : "—";
}

function statusEdital(prazoFinal) {
  const d = parseData(prazoFinal);
  if (!d) return "Sem prazo";
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return d >= hoje ? "A vencer" : "Vencido";
}

function CategoriaTag({ children }) {
  return (
    <span className="inline-block rounded border border-[#4DB577] bg-[#C0E5BA]/25 px-3 py-1 text-xs font-bold tracking-wide text-[#348953]">
      {children}
    </span>
  );
}

export default function EditalCardLista({ edital, novo = false, projetos = [] }) {
  const status = statusEdital(edital.prazo_final);

  return (
    <div>
    <div
      className={
        "relative z-10 -mb-6 w-full flex flex-col rounded-2xl border border-bordaDark bg-white p-5 transition hover:border-[#348953] shadow-sm hover:shadow-lg " +
        (novo ? "border-[#348953] ring-2 ring-[#348953]/30" : "border-[#B1B1B1]")
      }
    >
      {/* Cabeçalho do edital: versão simplificada (só status/prazo + título) */}
      <Link to={`/editais/${edital.id}`} className="flex flex-col">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs text-[#313B31]">
            <span
              className={
                "h-2.5 w-2.5 rounded-full " +
                (status === "A vencer"
                  ? "bg-[#FFA500]"
                  : status === "Vencido"
                  ? "bg-red-400"
                  : "bg-gray-400")
              }
            />
            {status}
            {novo && (
              <span className="rounded-full bg-[#348953] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                Novo
              </span>
            )}
          </span>
          <span className={"rounded px-2.5 py-1 text-sm font-semibold " +
            (status === "A vencer" ? "text-yellow-800 bg-[#FFA500]/20" : status === "Vencido" ? "text-red-700 bg-red-400/20" : "text-gray-800 bg-gray-400/20")
          }>
            {formatarData(edital.prazo_final)}
          </span>
        </div>
  
        <div className={"mt-3 h-0.5 rounded " +
          (status === "A vencer" ? "bg-[#FFA500]" : status === "Vencido" ? "bg-red-400" : "bg-gray-400")
        }
          />

        <h3 className="mt-4 font-bold leading-snug text-[#2C382D]">{edital.titulo}</h3>
      </Link>

      {/* Projetos cadastrados sob este edital 
      
      */}
    </div>
    <div className={
        "flex flex-col border border-borda rounded-xl bg-cinza p-5 pt-8 "
      }>

        {projetos.length === 0 ? (
          <p className="mt-2 text-xs text-gray-400">Nenhum projeto cadastrado ainda.</p>
        ) : (
          <ul className="mt-2 space-y-2 ">
            {projetos.map((p) => (
              <li
                key={p.id}
                className="flex justify-between rounded-lg border border-borda bg-[#FFFFFF] px-3 py-2 hover:border-[#348953] hover:shadow-sm hover:cursor-pointer transition"
              >
                <Link to={`/projetos/${p.id}`} className="flex w-full items-center justify-between gap-2">
                  <span className="flex items-center w-86 gap-2 min-w-0">
                    <FolderIcon className="h-5 w-5 shrink-0 text-[#B1B1B1]" />
                    <span className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold text-[#2C382D]">{p.nome}</p>
                        <p className="text-xs text-gray-500">{new Date(p.criado_em).toLocaleDateString('pt-BR')}</p>
                    </span>
                  </span>
                  
                  <span className="flex w-56 items-center justify-end gap-2">
                    <p className="text-xs text-gray-500">{p.solicitante}</p>
                    <UserCircleIcon className="h-6 w-6 text-[#B1B1B1]" />
                    <ChevronRightIcon className="h-4 w-4 text-[#B1B1B1]" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export { parseData, formatarData, statusEdital, CategoriaTag };
