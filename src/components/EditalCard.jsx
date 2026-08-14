import { apiFetch } from "../api/client.js";

import { useState, useRef, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FolderPlusIcon, EllipsisVerticalIcon, EyeIcon, ArchiveBoxIcon, TrashIcon, CalendarIcon, ArrowUturnLeftIcon } from "@heroicons/react/24/solid";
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

function diasRestantes(prazoFinal) {
  const d = parseData(prazoFinal);
  if (!d) return null;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const diff = Math.ceil((d - hoje) / (1000 * 60 * 60 * 24));
  return diff;
}

function corUrgencia(dias, isarquivado) {
  if (isarquivado) return { badge: "text-gray-600 bg-gray-100", dot: "bg-gray-400" };
  if (dias === null) return { badge: "text-gray-600 bg-gray-100", dot: "bg-gray-400" };
  if (dias < 0) return { badge: "text-red-800 bg-red-50", dot: "bg-red-500" };
  if (dias <= 5) return { badge: "text-red-800 bg-red-50", dot: "bg-red-500" };
  if (dias <= 15) return { badge: "text-amber-800 bg-amber-50", dot: "bg-amber-500" };
  return { badge: "text-green-800 bg-green-50", dot: "bg-green-500" };
}

function textoUrgencia(dias, status) {
  if (status === "Sem prazo") return "Sem prazo";
  if (dias === null) return status;
  if (dias < 0) return "Vencido";
  if (dias === 0) return "Vence hoje";
  if (dias === 1) return "Vence amanhã";
  if (dias <= 15) return `Vence em ${dias} dias`;
  return "A vencer";
}

function CategoriaTag({ children }) {
  return (
    <span className="inline-block rounded border border-[#4DB577] bg-[#C0E5BA]/25 px-3 py-1 text-xs font-bold tracking-wide text-[#348953]">
      {children}
    </span>
  );
}

export default function EditalCard({ edital, novo = false, modo = "completo", onArquivado, onDesarquivado }) {
  const navigate = useNavigate();
  const status = statusEdital(edital.prazo_final);
  const isarquivado = modo === "arquivado" || edital.isarquivado || status === "Vencido";
  const dias = diasRestantes(edital.prazo_final);
  const cor = corUrgencia(dias, isarquivado);
  const [arquivando, setArquivando] = useState(false);
  const [modalDeletarAberto, setModalDeletarAberto] = useState(false);
  const [modalArquivarAberto, setModalArquivarAberto] = useState(false);
  const [modalDesarquivarAberto, setModalDesarquivarAberto] = useState(false);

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

  // =======================================
  //                ARQUIVAR
  // =======================================

  async function handleArquivar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);

    if (arquivando) return;
    setModalArquivarAberto(true);
  }

  
  async function confirmarArquivamento() {
    setModalArquivarAberto(false);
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

  // =======================================
  //               DESARQUIVAR
  // =======================================

  async function handleDesarquivar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);

    if (arquivando) return;
    setModalDesarquivarAberto(true);
  }


  async function confirmarDesarquivamento() {
    setModalDesarquivarAberto(false);
    setArquivando(true);

    try {
      await apiFetch(`/editais/${edital.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isarquivado: false }),
      });
      onDesarquivado?.(edital.id);
    } catch (err) {
      console.error("Erro ao desarquivar edital:", err);
      alert("Não foi possível desarquivar o edital. Tente novamente.");
    } finally {
      setArquivando(false);
    }
  }

  // =======================================
  //                DELETAR
  // =======================================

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

  // =======================================
  //                OUTROS
  // =======================================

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
        "flex h-full flex-col rounded-xl border bg-white p-5 shadow-sm transition hover:border-[#348953] hover:shadow-md " +
        (novo ? "border-[#348953]" : "border-borda")
      }
    >
      <div className="flex items-start justify-between gap-2">
        <span className={"inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium " + cor.badge}>
          <span className={"h-1.5 w-1.5 rounded-full " + cor.dot} />
          {textoUrgencia(dias, status)}
        </span>

        <div className="flex items-center gap-1">
          {novo && (
            <span className="rounded-md bg-[#348953]/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[#348953]">
              Novo
            </span>
          )}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="Mais opções"
              onClick={handleAbrirMenu}
              className="rounded-full p-1 transition hover:bg-gray-100"
            >
              <EllipsisVerticalIcon className="h-5 w-5 text-gray-400" />
            </button>

            {menuAberto && (
              <div className="absolute right-0 top-full mt-2 z-50 min-w-[210px] rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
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

                {isGerente && <div className="my-1 h-px bg-gray-200" />}

                {isGerente && !isarquivado && (
                  <button
                    type="button"
                    onClick={handleArquivar}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#414f42] hover:bg-[#414f42]/10"
                  >
                    <ArchiveBoxIcon className="text-[#414f42] mr-2 inline size-4" />
                    {arquivando ? "Arquivando..." : "Arquivar"}
                  </button>
                )}

                {isGerente && isarquivado && (
                  <button
                    type="button"
                    onClick={handleDesarquivar}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#414f42] hover:bg-[#414f42]/10"
                  >
                    <ArrowUturnLeftIcon className="text-[#414f42] mr-2 inline size-4" />
                    {arquivando ? "Desarquivando..." : "Desarquivar"}
                  </button>
                )}


                {isGerente && (
                  <button
                    type="button"
                    onClick={handleDeletar}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#c43114] hover:bg-[#c43114]/10"
                  >
                    <TrashIcon className="text-[#c43114] mr-2 inline size-4" />
                    {arquivando ? "Deletando..." : "Deletar"}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col">
        {edital.codigo && (
          <>
            <h3 className="mt-4 text-3xl font-bold tracking-tight text-[#2C382D] mb-3">N° {edital.codigo}</h3>
            <h3 className="mt-0.5 text-[15px] font-semibold leading-snug text-[#2C382D] line-clamp-4">{edital.titulo}</h3>
          </>
        )}
        {!edital.codigo && (
          <h3 className="mt-4 text-[15px] font-semibold leading-snug text-[#2C382D] line-clamp-4">{edital.titulo}</h3>
        )}
        <p className="mt-2 text-xs leading-relaxed text-gray-500 line-clamp-3">
          {edital.resumo || "—"}
        </p>
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-gray-300 pt-4">
        <div className="flex items-center gap-3">
          {edital.tag && <CategoriaTag>{edital.tag}</CategoriaTag>}
          <span className="flex items-center gap-1.5 text-xs text-gray-500">
            <CalendarIcon className="h-3.5 w-3.5" />
            {formatarData(edital.prazo_final)}
          </span>
        </div>

        {!isarquivado && (
          <Link
            to={`/editais/${edital.id}/cadastrar-projeto`}
            onClick={(e) => e.stopPropagation()}
            aria-label="Cadastrar projeto neste edital"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 text-gray-500 transition hover:border-[#348953] hover:text-[#348953]"
          >
            <FolderPlusIcon className="h-4 w-4" />
          </Link>
        )}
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

    <PerguntaModal
      aberto={modalArquivarAberto}
      tipo="confirmacao"
      titulo="Arquivar edital?"
      mensagem="Tem certeza que deseja arquivar este edital? Ele não ficará mais visível na lista de editais abertos."
      textoConfirmar="Arquivar"
      textoCancelar="Não arquivar"
      aoConfirmar={confirmarArquivamento}
      aoFechar={() => setModalArquivarAberto(false)}
    />

    <PerguntaModal
      aberto={modalDesarquivarAberto}
      tipo="confirmacao"
      titulo="Desarquivar edital?"
      mensagem="Tem certeza que deseja desarquivar este edital? Ele voltará a ficar visível na lista de editais abertos."
      textoConfirmar="Desarquivar"
      textoCancelar="Não desarquivar"
      aoConfirmar={confirmarDesarquivamento}
      aoFechar={() => setModalDesarquivarAberto(false)}
    />
    </>
  );
}

export { parseData, formatarData, statusEdital, diasRestantes, CategoriaTag };