// Seleção múltipla em chips (mesmo visual das áreas na triagem de editais),
// com limite de itens: ao atingir o máximo, os chips não marcados ficam desabilitados.
export default function SeletorChips({ opcoes, selecionados, onChange, maximo }) {
  const cheio = maximo != null && selecionados.length >= maximo;

  function alternar(valor) {
    if (selecionados.includes(valor)) {
      onChange(selecionados.filter((v) => v !== valor));
    } else if (!cheio) {
      onChange([...selecionados, valor]);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {opcoes.map(({ valor, label }) => {
          const ativo = selecionados.includes(valor);
          const bloqueado = !ativo && cheio;
          return (
            <button
              key={valor}
              type="button"
              aria-pressed={ativo}
              disabled={bloqueado}
              onClick={() => alternar(valor)}
              className={
                "rounded border px-3 py-1.5 text-left text-sm font-bold transition " +
                (ativo
                  ? "cursor-pointer border-primaria-clara bg-primaria-suave/40 text-primaria"
                  : bloqueado
                    ? "cursor-not-allowed border-borda bg-white text-gray-300"
                    : "cursor-pointer border-borda bg-white text-gray-500 hover:border-primaria-clara hover:text-primaria")
              }
            >
              {label}
            </button>
          );
        })}
      </div>
      {maximo != null && (
        <p className="mt-2 text-xs text-gray-500">
          {selecionados.length} de {maximo} selecionados
          {cheio && " — desmarque um para escolher outro."}
        </p>
      )}
    </div>
  );
}
