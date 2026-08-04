import { useState, useRef, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  FolderIcon,
  UserCircleIcon,
  ChevronRightIcon,
  EllipsisVerticalIcon,
  CheckCircleIcon,
  FolderArrowDownIcon,
} from "@heroicons/react/24/solid";
import { apiFetch } from "../api/client.js";
import ConfirmacaoModal from "./ConfirmacaoModal"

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

function ProjetoItem({ projeto, isGerente, onAprovar, onArquivar, onSucesso }) {
  const [menuAberto, setMenuAberto] = useState(false);
  const [processando, setProcessando] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    function handleClickFora(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuAberto(false);
      }
    }
    document.addEventListener("mousedown", handleClickFora);
    return () => document.removeEventListener("mousedown", handleClickFora);
  }, []);

  function handleAbrirMenu(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto((prev) => !prev);
  }

  async function handleAprovar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);
    if (processando) return;
    setProcessando(true);
    try {
      await apiFetch(`/projetos/${projeto.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "aprovado" }),
      });
      onSucesso?.("aprovar");
      onAprovar?.(projeto.id);
    } catch (err) {
      console.error("Erro ao aprovar projeto:", err);
      alert("Não foi possível aprovar o projeto. Tente novamente.");
    } finally {
      setProcessando(false);
    }
  }

  async function handleArquivar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);
    if (processando) return;
    setProcessando(true);
    try {
      await apiFetch(`/projetos/${projeto.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "arquivado" }),
      });
      onSucesso?.("arquivar");
      onArquivar?.(projeto.id);
    } catch (err) {
      console.error("Erro ao arquivar projeto:", err);
      alert("Não foi possível arquivar o projeto. Tente novamente.");
    } finally {
      setProcessando(false);
    }
  }

  return (
    
  <li className="flex items-center justify-between gap-2">
    <Link
      to={`/projetos/${projeto.id}`}
      className="flex flex-1 min-w-0 items-center justify-between gap-2 cursor-pointer rounded-lg border border-borda bg-[#FFFFFF] px-3 py-2 hover:border-[#348953] hover:shadow-sm transition"
    >
      <span className="flex items-center w-86 gap-2 min-w-0">
        <FolderIcon className="h-5 w-5 shrink-0 text-[#B1B1B1]" />
        <span className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-semibold text-[#2C382D]">{projeto.nome}</p>
          <p className="text-xs text-gray-500">
            {new Date(projeto.criado_em).toLocaleDateString("pt-BR")}
          </p>
        </span>
      </span>

      <span className="flex w-56 items-center justify-end gap-2">
        <p className="text-xs text-gray-500">{projeto.solicitante}</p>
        <UserCircleIcon className="h-6 w-6 text-[#B1B1B1]" />
        <ChevronRightIcon className="h-4 w-4 text-[#B1B1B1]" />
      </span>
    </Link>

      {isGerente && (
        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            aria-label="Mais opções"
            onClick={handleAbrirMenu}
            className="-mr-0.5 rounded-full transition hover:bg-gray-100"
          >
            <EllipsisVerticalIcon className="h-5 w-5 text-gray-400" />
          </button>

          {menuAberto && (
            <div className="absolute right-0 top-8 z-50 min-w-[180px] rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
              {projeto.status === "pendente" && (
                <button
                  type="button"
                  onClick={handleAprovar}
                  disabled={processando}
                  className="w-full rounded-md px-3 py-2 text-left text-xs text-[#348953] hover:bg-gray-50 disabled:opacity-50"
                >
                  <CheckCircleIcon className="mr-2 inline h-3 w-3" />
                  {processando ? "Aprovando..." : "Aprovar"}
                </button>
              )}

              {projeto.status !== "arquivado" && (
                <button
                  type="button"
                  onClick={handleArquivar}
                  disabled={processando}
                  className="w-full rounded-md px-3 py-2 text-left text-xs text-red-600 hover:bg-gray-50 disabled:opacity-50"
                >
                  <FolderArrowDownIcon className="mr-2 inline h-3 w-3" />
                  {processando ? "Arquivando..." : "Arquivar"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export default function EditalCardLista({ edital, novo = false, projetos = [], onAprovarProjeto, onArquivarProjeto, onSucessoProjeto }) {
  const status = statusEdital(edital.prazo_final);
  const [modalAberto, setModalAberto] = useState(false);
  const isarquivado = edital.isarquivado || status === "Vencido";

  const usuario = useMemo(
    () => JSON.parse(localStorage.getItem("usuario") || "{}"),
    []
  );
  const isGerente = usuario?.cargo === "GERENTE";

  return (
    <div>
      <div
        className={
          "relative z-10 -mb-6 w-full flex flex-col rounded-2xl border border-bordaDark bg-white p-5 transition hover:border-[#348953] shadow-sm hover:shadow-lg " +
          (novo ? "border-[#348953] ring-2 ring-[#348953]/30" : "border-[#B1B1B1]")
        }
      >
        <Link to={`/editais/${edital.id}`} className="flex flex-col">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs text-[#313B31]">
              <span
                className={
                  "h-2.5 w-2.5 rounded-full " +
                  (isarquivado
                    ? "bg-gray-400"
                    : status === "A vencer"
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
            <span
              className={
                "rounded px-2.5 py-1 text-sm font-semibold " +
                (isarquivado
                  ? "text-gray-600 bg-gray-400/20"
                  : status === "A vencer"
                  ? "text-yellow-800 bg-[#FFA500]/20"
                  : status === "Vencido"
                  ? "text-red-700 bg-red-400/20"
                  : "text-gray-800 bg-gray-400/20")
              }
            >
              {formatarData(edital.prazo_final)}
            </span>
          </div>

          <div
            className={
              "mt-3 h-0.5 rounded " +
              (isarquivado
                ? "bg-gray-400"
                : status === "A vencer"
                ? "bg-[#FFA500]"
                : status === "Vencido"
                ? "bg-red-400"
                : "bg-gray-400")
            }
          />

          <h3 className="mt-4 font-bold leading-snug text-[#2C382D]">{edital.titulo}</h3>
        </Link>
      </div>

      <div className="flex flex-col border border-borda rounded-xl bg-cinza p-5 pt-8 max-h-64">
        <div className="overflow-y-auto -mr-4">
          {projetos.length === 0 ? (
          <p className="mt-2 text-xs text-gray-400">Nenhum projeto cadastrado ainda.</p>
        ) : (
          <ul className="mt-2 space-y-2 mr-2">
            {projetos.map((p) => (
              <ProjetoItem
                key={p.id}
                projeto={p}
                isGerente={isGerente}
                onAprovar={onAprovarProjeto}
                onArquivar={onArquivarProjeto}
                onSucesso={onSucessoProjeto}
              />
            ))}
          </ul>
        )}
        </div>
      </div>

      <ConfirmacaoModal
        aberto={modalAberto}
        titulo="Projeto aprovado!"
        mensagem="O projeto foi aprovado com sucesso."
        aoFechar={() => setModalAberto(false)}
      />
    </div>
  );
}

export { parseData, formatarData, statusEdital, CategoriaTag };