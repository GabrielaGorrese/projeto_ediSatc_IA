import { useState, useRef, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import {
  FolderIcon,
  ChevronRightIcon,
  EllipsisVerticalIcon,
  CheckCircleIcon,
  ArchiveBoxIcon,
  ArrowUturnLeftIcon,
  CalendarIcon,
  EyeIcon,
  FolderPlusIcon,
  TrashIcon
} from "@heroicons/react/24/solid";
import { apiFetch, API_URL } from "../api/client.js";
import ConfirmacaoModal from "./ConfirmacaoModal"

const STATUS_ESTILO = {
  aprovado: "border-green-200 bg-green-50 text-green-800",
  pendente: "border-amber-200 bg-amber-50 text-amber-800",
};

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

function ProjetoItem({ projeto, isGerente, onAprovar, onArquivar, onSucesso }) {
  const [menuAberto, setMenuAberto] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const [processando, setProcessando] = useState(false);
  const menuRef = useRef(null);
  const botaoRef = useRef(null);

  const estiloStatus = STATUS_ESTILO[projeto.status] ?? "border-gray-200 bg-gray-50 text-gray-600";

  useEffect(() => {
    function handleClickFora(event) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target) &&
        botaoRef.current &&
        !botaoRef.current.contains(event.target)
      ) {
        setMenuAberto(false);
      }
    }
    document.addEventListener("mousedown", handleClickFora);
    return () => document.removeEventListener("mousedown", handleClickFora);
  }, []);

  useEffect(() => {
    if (!menuAberto) return;

    function handleScroll() {
      setMenuAberto(false);
    }
    document.addEventListener("scroll", handleScroll, true);
    return () => document.removeEventListener("scroll", handleScroll, true);
  }, [menuAberto]);

  function handleAbrirMenu(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!menuAberto && botaoRef.current) {
      const rect = botaoRef.current.getBoundingClientRect();
      setMenuPos({
        top: rect.bottom + window.scrollY + 4,
        left: rect.right + window.scrollX - 180,
      });
    }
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
        className="flex flex-1 min-w-0 items-center justify-between gap-2 cursor-pointer rounded-lg border border-borda bg-[#FFFFFF] px-3 py-2 shadow-sm hover:border-[#348953] hover:shadow-md transition"
      >
        <span className="flex items-center w-86 gap-2 min-w-0">
          <FolderIcon className="h-5 w-5 shrink-0 text-[#B1B1B1]" />
          <span className="min-w-0 flex-1">
            <p className="line-clamp-2 w-full text-sm font-semibold text-[#2C382D]">{projeto.nome}</p>
            <p className="text-xs text-gray-500">
              {new Date(projeto.criado_em).toLocaleDateString("pt-BR")}
            </p>
          </span>
        </span>

        <span className="flex w-56 items-center justify-end gap-2">
          <span
            className={`mr-1 inline-block w-fit rounded-md border px-2 py-0.5 text-[11px] font-medium ${estiloStatus}`}
          >
            <p className="capitalize">{projeto.status}</p>
          </span>
          <span className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E3E6EA]">
            <img
              src={`${API_URL}/usuarios/${projeto.solicitante_id}/foto`}
              alt={projeto.solicitante_nome}
              className="h-full w-full object-cover"
              onError={(e) => {}}
            />
          </span>
          <ChevronRightIcon className="h-4 w-4 text-[#B1B1B1]" />
        </span>
      </Link>

      {isGerente && (
        <div className="relative shrink-0">
          <button
            ref={botaoRef}
            type="button"
            aria-label="Mais opções"
            onClick={handleAbrirMenu}
            className="-mr-0.5 rounded-full transition hover:bg-gray-100"
          >
            <EllipsisVerticalIcon className="h-5 w-5 text-gray-400" />
          </button>

          {menuAberto &&
            createPortal(
              <div
                ref={menuRef}
                className="fixed z-50 min-w-[180px] rounded-lg border border-gray-200 bg-white p-2 shadow-lg"
                style={{ top: menuPos.top, left: menuPos.left }}
              >
                {projeto.status === "pendente" && (
                  <button
                    type="button"
                    onClick={handleAprovar}
                    disabled={processando}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#348953] hover:bg-[#348953]/10"
                  >
                    <CheckCircleIcon className="text-[#348953] mr-2 inline size-4" />
                    {processando ? "Aprovando..." : "Aprovar"}
                  </button>
                )}

                {projeto.status !== "arquivado" && (
                  <button
                    type="button"
                    onClick={handleArquivar}
                    disabled={processando}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#c43114] hover:bg-[#c43114]/10"
                  >
                    <ArchiveBoxIcon className="text-[#c43114] mr-2 inline size-4" />
                    {processando ? "Arquivando..." : "Arquivar"}
                  </button>
                )}
              </div>,
              document.body
            )}
        </div>
      )}
    </li>
  );
}

export default function EditalCardLista({
  edital,
  novo = false,
  projetos = [],
  onAprovarProjeto,
  onArquivarProjeto,
  onSucessoProjeto,
  onEditalArquivado,
  onEditalDesarquivado,
  onEditalDeletado,
}) {
  const navigate = useNavigate();
  const status = statusEdital(edital.prazo_final);
  const isarquivado = edital.isarquivado || status === "Vencido";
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
      onEditalArquivado?.(edital.id);
    } catch (err) {
      console.error("Erro ao arquivar edital:", err);
      alert("Não foi possível arquivar o edital. Tente novamente.");
    } finally {
      setArquivando(false);
    }
  }

  async function handleDesarquivar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);

    if (arquivando) return;
    setArquivando(true);

    try {
      await apiFetch(`/editais/${edital.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isarquivado: false }),
      });
      onEditalDesarquivado?.(edital.id);
    } catch (err) {
      console.error("Erro ao desarquivar edital:", err);
      alert("Não foi possível desarquivar o edital. Tente novamente.");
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
      onEditalDeletado?.(edital.id);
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
    <div className="rounded-2xl shadow-sm">
      <div
        className={
          "relative z-10 -mb-6 w-full flex flex-col rounded-t-2xl border bg-white p-5 transition hover:border-[#348953] hover:shadow-md " +
          (novo ? "border-[#348953]" : "border-borda")
        }
      >
        <div className="absolute right-4 top-4 z-20" ref={menuRef}>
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

        <Link to={`/editais/${edital.id}`} className="flex flex-col">
          {novo && (
            <span className="w-fit rounded-md bg-[#348953]/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[#348953]">
              Novo
            </span>
          )}

          {edital.codigo && (
            <>
              <h3 className="mt-1 pr-8 text-3xl font-bold tracking-tight text-[#2C382D] mb-2">N° {edital.codigo}</h3>
              <h3 className="mt-0.5 text-[15px] font-semibold leading-snug text-[#2C382D] line-clamp-4">{edital.titulo}</h3>
            </>
          )}
          {!edital.codigo && (
            <h3 className="mt-4 pr-8 text-[15px] font-semibold leading-snug text-[#2C382D] line-clamp-4">{edital.titulo}</h3>
          )}
          <span className="flex items-center mt-3 gap-1.5 text-xs text-gray-500">
            <CalendarIcon className="h-3.5 w-3.5" />
            {formatarData(edital.prazo_final)}
          </span>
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
        aberto={modalDeletarAberto}
        titulo="Deletar edital?"
        mensagem="Essa ação não pode ser desfeita. Deseja realmente deletar este edital?"
        aoFechar={() => setModalDeletarAberto(false)}
        aoConfirmar={confirmarDelecao}
      />
    </div>
  );
}

export { parseData, formatarData, statusEdital, diasRestantes, CategoriaTag };