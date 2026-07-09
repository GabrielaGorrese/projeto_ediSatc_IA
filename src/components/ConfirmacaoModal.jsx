import { CheckCircleIcon } from "@heroicons/react/24/solid";

export default function ConfirmacaoModal({
  aberto,
  titulo = "Sucesso!",
  mensagem,
  aoFechar,
}) {
  if (!aberto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
      onClick={aoFechar}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <CheckCircleIcon className="mx-auto h-12 w-12 text-[#348953]" />

        <h3 className="mt-4 text-lg font-bold text-[#2C382D]">{titulo}</h3>

        {mensagem && (
          <p className="mt-2 text-sm text-gray-500">{mensagem}</p>
        )}

        <button
          type="button"
          onClick={aoFechar}
          className="mt-6 w-full rounded-md bg-[#348953] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2a7044]"
        >
          Ok
        </button>
      </div>
    </div>
  );
}
