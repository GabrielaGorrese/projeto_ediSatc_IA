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
}) {
  if (!aberto) return null;

  const ehConfirmacao = tipo === "confirmacao" && typeof aoConfirmar === "function";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
      onClick={aoFechar}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {ehConfirmacao ? (
          <ExclamationTriangleIcon className="mx-auto h-12 w-12 text-amber-500" />
        ) : (
          <CheckCircleIcon className="mx-auto h-12 w-12 text-[#348953]" />
        )}

        <h3 className="mt-4 text-lg font-bold text-[#2C382D]">{titulo}</h3>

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
              className="w-full rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700"
            >
              {textoConfirmar}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={aoFechar}
            className="mt-6 w-full rounded-md bg-[#348953] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2a7044]"
          >
            Ok
          </button>
        )}
      </div>
    </div>
  );
}