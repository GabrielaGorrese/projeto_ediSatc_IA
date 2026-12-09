import { useEffect, useState } from "react";
import { ExclamationTriangleIcon } from "@heroicons/react/24/solid";
import { MOTIVO_OUTRO } from "../constants/motivos.js";

// Confirmação com escolha de motivo (opcional). Chama aoConfirmar(motivo | null).
// `motivoInicial` já vem selecionado (um texto fora da lista entra como "Outro").
export default function MotivoModal({
  aberto,
  titulo,
  mensagem,
  motivos,
  motivoInicial = "",
  textoConfirmar = "Confirmar",
  textoCancelar = "Cancelar",
  aoConfirmar,
  aoFechar,
}) {
  const [escolha, setEscolha] = useState("");
  const [outro, setOutro] = useState("");

  useEffect(() => {
    if (aberto) {
      // motivo já escolhido antes (ex.: no formulário de curadoria)
      const inicial = (motivoInicial || "").trim();
      const conhecido = !inicial || motivos.includes(inicial) || inicial === MOTIVO_OUTRO;
      setEscolha(conhecido ? inicial : MOTIVO_OUTRO);
      setOutro(conhecido ? "" : inicial);
    }
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!aberto) return null;

  const opcoes = [...motivos, MOTIVO_OUTRO];
  const motivo = escolha === MOTIVO_OUTRO ? outro.trim() || MOTIVO_OUTRO : escolha || null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4" onClick={aoFechar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="motivo-modal-titulo"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-center">
          <ExclamationTriangleIcon className="mx-auto h-12 w-12 text-amber-500" />
          <h3 id="motivo-modal-titulo" className="mt-4 text-lg font-bold text-texto">{titulo}</h3>
          {mensagem && <p className="mt-2 text-sm text-gray-500">{mensagem}</p>}
        </div>

        <fieldset className="mt-5">
          <legend className="mb-2 text-sm font-semibold text-texto">
            Motivo <span className="font-normal text-gray-500">(opcional)</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {opcoes.map((op) => {
              const ativo = escolha === op;
              return (
                <button
                  key={op}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => setEscolha(ativo ? "" : op)}
                  className={
                    "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition " +
                    (ativo
                      ? "border-primaria bg-primaria/10 text-primaria"
                      : "border-borda bg-white text-gray-600 hover:bg-gray-50")
                  }
                >
                  {op}
                </button>
              );
            })}
          </div>
          {escolha === MOTIVO_OUTRO && (
            <input
              type="text"
              autoFocus
              maxLength={300}
              value={outro}
              onChange={(e) => setOutro(e.target.value)}
              placeholder="Descreva o motivo"
              className="mt-3 w-full rounded-md border border-borda bg-white px-3 py-2 text-sm text-texto outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30"
            />
          )}
        </fieldset>

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={aoFechar}
            className="w-full cursor-pointer rounded-md border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            {textoCancelar}
          </button>
          <button
            type="button"
            onClick={() => aoConfirmar(motivo)}
            className="w-full cursor-pointer rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700"
          >
            {textoConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
