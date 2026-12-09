import { useEffect, useState } from "react";
import { ExclamationTriangleIcon } from "@heroicons/react/24/solid";
import { apiFetch } from "../api/client.js";

const STATUS = {
  pendente: "Pendente",
  alteracoes_solicitadas: "Alterações solicitadas",
  aprovado: "Aprovado",
  arquivado: "Arquivado",
};

// Confirmação de exclusão de edital. Antes de excluir, mostra os projetos
// vinculados (que são excluídos junto) e só libera o botão depois que o gerente
// marca que está ciente. O servidor confere a mesma quantidade.
export default function ExcluirEditalModal({ edital, aberto, aoFechar, aoExcluir }) {
  const [impacto, setImpacto] = useState(null);
  const [erro, setErro] = useState("");
  const [ciente, setCiente] = useState(false);
  const [excluindo, setExcluindo] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setImpacto(null);
    setErro("");
    setCiente(false);
    apiFetch(`/editais/${edital.id}/impacto-exclusao`)
      .then(setImpacto)
      .catch((err) => setErro(err.message));
  }, [aberto, edital.id]);

  if (!aberto) return null;

  const projetos = impacto?.projetos ?? [];
  const temProjetos = projetos.length > 0;

  async function excluir() {
    setExcluindo(true);
    setErro("");
    try {
      await apiFetch(`/editais/${edital.id}?confirmar_projetos=${projetos.length}`, { method: "DELETE" });
      aoExcluir?.(edital.id);
    } catch (err) {
      setErro(err.message);
      // a lista pode ter mudado (ex.: alguém criou um projeto): recarrega o impacto
      apiFetch(`/editais/${edital.id}/impacto-exclusao`).then(setImpacto).catch(() => {});
      setCiente(false);
    } finally {
      setExcluindo(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
      onClick={(e) => { e.stopPropagation(); if (!excluindo) aoFechar(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-excluir-edital"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <ExclamationTriangleIcon className="mx-auto h-12 w-12 text-amber-500" />
        <h3 id="titulo-excluir-edital" className="mt-4 text-center text-lg font-bold text-texto">
          Excluir edital?
        </h3>
        <p className="mt-2 text-center text-sm text-gray-500">
          <span className="font-semibold text-texto">{edital.titulo}</span> será excluído. Essa ação não pode
          ser desfeita.
        </p>

        {!impacto && !erro && <p className="mt-4 text-center text-sm text-gray-500">Verificando projetos vinculados...</p>}

        {impacto && !temProjetos && (
          <p className="mt-4 text-center text-sm text-gray-500">Nenhum projeto está vinculado a este edital.</p>
        )}

        {temProjetos && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <p className="font-semibold">
              {projetos.length === 1
                ? "1 projeto vinculado também será excluído"
                : `${projetos.length} projetos vinculados também serão excluídos`}
              , com equipe, arquivos e histórico:
            </p>
            <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
              {projetos.map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <span className="truncate">{p.nome}</span>
                  <span className="shrink-0 text-xs">
                    {STATUS[p.status] ?? p.status} · {p.solicitante_nome || "sem solicitante"}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs">As equipes desses projetos serão notificadas da exclusão.</p>
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={ciente}
                onChange={(e) => setCiente(e.target.checked)}
              />
              Estou ciente de que esses projetos serão excluídos.
            </label>
          </div>
        )}

        {erro && <p className="mt-3 text-center text-sm font-medium text-red-600">{erro}</p>}

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={aoFechar}
            disabled={excluindo}
            className="w-full rounded-md border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={excluir}
            disabled={!impacto || excluindo || (temProjetos && !ciente)}
            className="w-full rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {excluindo ? "Excluindo..." : "Excluir"}
          </button>
        </div>
      </div>
    </div>
  );
}
