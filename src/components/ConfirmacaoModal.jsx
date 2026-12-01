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
        <CheckCircleIcon className="mx-auto h-12 w-12 text-primaria" />

        <h3 className="mt-4 text-lg font-bold text-texto">{titulo}</h3>

        {mensagem && (
          <p className="mt-2 text-sm text-gray-500">{mensagem}</p>
        )}

        <button
          type="button"
          onClick={aoFechar}
          className="mt-6 w-full rounded-md bg-primaria px-4 py-2 text-sm font-semibold text-white transition hover:bg-primaria-escura"
        >
          Ok
        </button>
      </div>
    </div>
  );
}
