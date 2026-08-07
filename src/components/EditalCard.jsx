import { apiFetch } from "../api/client.js";

import { useState, useRef, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FolderPlusIcon, EllipsisVerticalIcon, EyeIcon, ArchiveBoxIcon, TrashIcon } from "@heroicons/react/24/solid";
import PerguntaModal from "./PerguntaModal";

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

export default function EditalCard({ edital, novo = false, modo = "completo", onArquivado }) {
  const navigate = useNavigate();
  const status = statusEdital(edital.prazo_final);
  const isarquivado = modo === "arquivado" || edital.isarquivado || status === "Vencido";
  const [arquivando, setArquivando] = useState(false);
  const [modalDeletarAberto, setModalDeletarAberto] = useState(false);

  const usuario = useMemo(
    () => JSON.parse(localStorage.getItem("usuario") || "{}"),
    []
  );
  const isGerente = usuario?.cargo === "GERENTE";

  const [menuAberto, setMenuAberto] = useState(false);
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

  async function handleArquivar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);

    if (arquivando) return;
    setArquivando(true);

    try {
      await apiFetch(`/editais/${edital.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isarquivado: true }),
      });
      onArquivado?.(edital.id);
    } catch (err) {
      console.error("Erro ao arquivar edital:", err);
      alert("Não foi possível arquivar o edital. Tente novamente.");
    } finally {
      setArquivando(false);
    }
  }

  function handleDeletar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);

    if (arquivando) return;
    setModalDeletarAberto(true);
  }

  async function confirmarDelecao() {
    setModalDeletarAberto(false);
    setArquivando(true);

    try {
      await apiFetch(`/editais/${edital.id}`, {
        method: "DELETE",
      });
      onArquivado?.(edital.id);
    } catch (err) {
      console.error("Erro ao deletar edital:", err);
      alert("Não foi possível deletar o edital. Tente novamente.");
    } finally {
      setArquivando(false);
    }
  }

  function handleAbrirMenu(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto((prev) => !prev);
  }

  function handleAcessarDetalhes(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);
    navigate(`/editais/${edital.id}`);
  }

  function handleEnviarProjeto(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);
    navigate(`/editais/${edital.id}/cadastrar-projeto`);
  }

  return (
    <>
    <Link
      to={`/editais/${edital.id}`}
      className={
        "flex h-full flex-col rounded-2xl border bg-white p-5 transition hover:border-[#348953] hover:shadow-md " +
        (novo ? "border-[#348953] ring-2 ring-[#348953]/30" : "border-[#B1B1B1]")
      }
    >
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
        <div className="flex items-center">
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

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="Mais opções"
              onClick={handleAbrirMenu}
              className="rounded-full p-1 ml-1 transition hover:bg-gray-100"
            >
              <EllipsisVerticalIcon className="h-5 w-5 text-gray-400" />
            </button>

            {menuAberto && (
              <div className="absolute left-full top-0 ml-2 z-50 min-w-[210px] rounded-lg border border-gray-200 bg-white p-2 shadow-lg ">

                <button
                  type="button"
                  onClick={handleAcessarDetalhes}
                  className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#414f42] hover:bg-[#414f42]/10"
                >
                  <EyeIcon className="text-[#414f42] mr-2 inline size-4" />
                  Acessar detalhes
                </button>

                <button
                  type="button"
                  onClick={handleEnviarProjeto}
                  className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#414f42] hover:bg-[#414f42]/10"
                >
                  <FolderPlusIcon className="text-[#414f42] mr-2 inline size-4" />
                  Cadastrar projeto
                </button>

                {isGerente && (
                  <>
                    <div className="my-1 h-px bg-gray-200" />
                  </>
                )}

                {isGerente && !isarquivado && (
                  <>
                    <button
                      type="button"
                      onClick={handleArquivar}
                      className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#414f42] hover:bg-[#414f42]/10"
                    >
                      <ArchiveBoxIcon className="text-[#414f42] mr-2 inline size-4" />
                      {arquivando ? "Arquivando..." : "Arquivar"}
                    </button>
                  </>
                )}

                {isGerente && (
                  <>
                    <button
                      type="button"
                      onClick={handleDeletar}
                      className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#c43114] hover:bg-[#c43114]/10"
                    >
                      <TrashIcon className="text-[#c43114] mr-2 inline size-4" />
                      {arquivando ? "Deletando..." : "Deletar"}
                    </button>
                  </>
                )}

              </div>
            )}
          </div>
        </div>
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

      <div className="flex flex-1 flex-col">
        <h3 className="mt-4 font-bold leading-snug text-[#2C382D]">{edital.titulo}</h3>
        <p className="mt-3 text-xs leading-relaxed text-gray-500 line-clamp-3">
          {edital.objetivo_principal || "—"}
        </p>
      </div>

      <div className="flex items-center justify-between pt-5 mt-auto">
        <div>
          {edital.tag && <CategoriaTag>{edital.tag}</CategoriaTag>}
        </div>
        <div className="flex items-center gap-3">

          {!isarquivado && (
            <Link
              to={`/editais/${edital.id}/cadastrar-projeto`}
              onClick={(e) => e.stopPropagation()}
            >
              <span className="flex items-center gap-1.5 rounded-full bg-[#348953] px-3 py-3 text-[10px] font-bold uppercase tracking-wide text-white">
                <FolderPlusIcon className="h-4 w-4" />
              </span>
            </Link>
          )}
        </div>
      </div>
    </Link>

    <PerguntaModal
      aberto={modalDeletarAberto}
      tipo="confirmacao"
      titulo="Deletar edital?"
      mensagem="Tem certeza que deseja deletar este edital? Todos os projetos associados serão perdidos."
      textoConfirmar="Deletar"
      textoCancelar="Não deletar"
      aoConfirmar={confirmarDelecao}
      aoFechar={() => setModalDeletarAberto(false)}
    />
    </>
  );

  
}

export { parseData, formatarData, statusEdital, CategoriaTag };