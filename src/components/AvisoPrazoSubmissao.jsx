import { ClockIcon } from "@heroicons/react/24/solid";
import Selo, { tomDoPrazo, classesDoTom, iconeDoTom } from "./Selo.jsx";
import { diasRestantes, textoDiasRestantes } from "../utils/datas.js";

// Destaque do prazo de submissão de projetos: versão `compacto` no topo do card;
// a completa na página do edital e no cadastro de projeto.
export default function AvisoPrazoSubmissao({ edital, detalhado = false, compacto = false, className = "" }) {
  if (!edital?.prazo_submissao) return null;
  const dias = diasRestantes(edital.prazo_submissao);
  const encerrado = edital.submissoes_abertas === false || dias < 0;
  const tom = encerrado ? "neutro" : tomDoPrazo(dias);
  const prazoInternoVale = edital.prazo_interno === edital.prazo_submissao;

  if (compacto) {
    // só a data (dd/mm) e os dias que faltam; a explicação completa fica no title
    const dataCurta = edital.prazo_submissao.slice(0, 5);
    const falta = dias === 0 ? "hoje" : dias === 1 ? "amanhã" : `${dias} dias`;
    const origem = prazoInternoVale ? "prazo interno de 15 dias após a aprovação" : "prazo oficial do edital";
    return (
      <Selo
        tom={tom}
        tamanho="md"
        Icone={ClockIcon}
        title={
          encerrado
            ? `Submissões encerradas em ${edital.prazo_submissao}`
            : `Submeta projetos até ${edital.prazo_submissao} (${origem})`
        }
        className={className}
      >
        {encerrado ? (
          <span>Encerrado · <strong>{dataCurta}</strong></span>
        ) : (
          <span>
            <strong>{dataCurta}</strong> · {falta}
          </span>
        )}
      </Selo>
    );
  }

  return (
    <div className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${classesDoTom(tom)} ${className}`}>
      <ClockIcon className={`mt-px h-4 w-4 shrink-0 ${iconeDoTom(tom)}`} aria-hidden="true" />
      <div>
        {encerrado ? (
          <p>
            Submissões de projetos encerradas em <strong>{edital.prazo_submissao}</strong>.
          </p>
        ) : (
          <p>
            Submeta seu projeto até <strong>{edital.prazo_submissao}</strong> ({textoDiasRestantes(dias)}).
          </p>
        )}
        {detalhado && (
          <p className="mt-0.5 opacity-80">
            {prazoInternoVale
              ? "Prazo interno: 15 dias após a aprovação do edital."
              : "Prazo oficial do edital, anterior ao prazo interno de 15 dias após a aprovação."}
          </p>
        )}
      </div>
    </div>
  );
}
