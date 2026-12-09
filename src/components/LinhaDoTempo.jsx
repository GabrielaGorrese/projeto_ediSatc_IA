import Selo from "./Selo.jsx";

export function dataDe(texto) {
  const [dd, mm, aa] = (texto || "").split("/").map(Number);
  return dd && mm && aa ? new Date(aa, mm - 1, dd) : null;
}

// Datas em linha do tempo (prazos do edital, cronograma do projeto): as datas em
// destaque, a próxima etapa marcada e as que já passaram em cinza.
//   prazos: [{ label, data: "dd/mm/aaaa", concluida?, nota? }]
//     concluida: já aconteceu, mesmo que seja hoje; nota: texto curto abaixo da data
export default function LinhaDoTempo({ prazos, rotuloProxima = "Próxima etapa" }) {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const proxima = prazos.findIndex((p) => {
    const d = dataDe(p.data);
    return !p.concluida && d && d >= hoje;
  });

  return (
    <ol className="grid grid-cols-1 gap-6 sm:auto-cols-fr sm:grid-flow-col sm:gap-0">
      {prazos.map((p, i) => {
        const d = dataDe(p.data);
        const passou = p.concluida || (d && d < hoje);
        const atual = i === proxima;
        const [dd, mm, aa] = p.data.split("/");
        return (
          <li key={p.label} className="min-w-0">
            {proxima >= 0 && <div className="mb-2 h-5">{atual && <Selo tom="sucesso">{rotuloProxima}</Selo>}</div>}
            <div className="flex items-center" aria-hidden="true">
              <span
                className={
                  "h-3 w-3 shrink-0 rounded-full " +
                  (atual ? "bg-primaria ring-4 ring-primaria/20" : passou ? "bg-gray-400" : "border-2 border-primaria bg-white")
                }
              />
              {i < prazos.length - 1 && <span className="hidden h-px flex-1 bg-divisor sm:block" />}
            </div>
            <div className="mt-3 pr-6">
              <p className="text-sm text-gray-600">{p.label}</p>
              {d ? (
                <p className={`mt-1 font-titulo text-4xl tabular-nums 2xl:text-5xl ${passou ? "text-gray-400" : "text-texto"}`}>
                  {dd}/{mm}
                  <span className={`ml-2 font-corpo text-base font-medium ${passou ? "text-gray-400" : "text-gray-500"}`}>{aa}</span>
                </p>
              ) : (
                <p className="mt-1 text-lg font-semibold text-texto">{p.data}</p>
              )}
              {p.nota && <p className="mt-1 text-xs text-gray-500">{p.nota}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
