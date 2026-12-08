import { CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/solid";

export default function PerguntaModal({
  aberto,
  titulo = "Sucesso!",
  mensagem,
  aoFechar,
  aoConfirmar,
  textoConfirmar = "Confirmar",
  textoCancelar = "Cancelar",
  tipo = "sucesso", // "sucesso" | "confirmacao"
  variante = "perigo", // cor do botão de confirmar: "perigo" (vermelho) | "positivo" (verde)
}) {
  if (!aberto) return null;

  const ehConfirmacao = tipo === "confirmacao" && typeof aoConfirmar === "function";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
      onClick={aoFechar}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pergunta-modal-titulo"
        className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {ehConfirmacao ? (
          <ExclamationTriangleIcon className="mx-auto h-12 w-12 text-amber-500" />
        ) : (
          <CheckCircleIcon className="mx-auto h-12 w-12 text-primaria" />
        )}

        <h3 id="pergunta-modal-titulo" className="mt-4 text-lg font-bold text-texto">{titulo}</h3>

        {mensagem && (
          <p className="mt-2 text-sm text-gray-500">{mensagem}</p>
        )}

        {ehConfirmacao ? (
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={aoFechar}
              className="w-full rounded-md border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              {textoCancelar}
            </button>
            <button
              type="button"
              onClick={aoConfirmar}
              className={
                "w-full rounded-md px-4 py-2 text-sm font-semibold text-white transition " +
                (variante === "positivo"
                  ? "bg-primaria hover:bg-primaria-escura"
                  : "bg-red-600 hover:bg-red-700")
              }
            >
              {textoConfirmar}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={aoFechar}
            className="mt-6 w-full rounded-md bg-primaria px-4 py-2 text-sm font-semibold text-white transition hover:bg-primaria-escura"
          >
            Ok
          </button>
        )}
      </div>
    </div>
  );
}