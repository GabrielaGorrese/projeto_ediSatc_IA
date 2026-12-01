import { avisar } from "./Avisos.jsx";
import { useState, useRef, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import {
  FolderIcon,
  ChevronRightIcon,
  EllipsisVerticalIcon,
  CheckCircleIcon,
  ArchiveBoxIcon,
  CalendarIcon,
  EyeIcon,
  FolderPlusIcon,
  TrashIcon,
  PencilSquareIcon
} from "@heroicons/react/24/solid";
import { apiFetch, API_URL } from "../api/client.js";
import ConfirmacaoModal from "./ConfirmacaoModal"
import MotivoModal from "./MotivoModal.jsx";
import { MOTIVOS_ARQUIVAMENTO_PROJETO } from "../constants/motivos.js";
import PrazoAvaliacao from "./PrazoAvaliacao.jsx";
import IdentificacaoEdital from "./IdentificacaoEdital.jsx";
import Selo, { SeloStatusProjeto } from "./Selo.jsx";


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

function CategoriaTag({ children }) {
  return (
    <span className="inline-block rounded border border-primaria-clara bg-primaria-suave/25 px-3 py-1 text-xs font-bold tracking-wide text-primaria">
      {children}
    </span>
  );
}

function ProjetoItem({ projeto, isGerente, onAprovar, onArquivar, onSucesso }) {
  const [menuAberto, setMenuAberto] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const [processando, setProcessando] = useState(false);
  const [perguntarArquivar, setPerguntarArquivar] = useState(false);
  const menuRef = useRef(null);
  const botaoRef = useRef(null);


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
      avisar("Não foi possível aprovar o projeto. Tente novamente.", "erro");
    } finally {
      setProcessando(false);
    }
  }

  function pedirArquivar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);
    setPerguntarArquivar(true);
  }

  async function handleArquivar(motivo) {
    setPerguntarArquivar(false);
    if (processando) return;
    setProcessando(true);
    try {
      const usuarioId = JSON.parse(localStorage.getItem("usuario") || "{}").id;
      await apiFetch(`/projetos/${projeto.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "arquivado", motivo_arquivamento: motivo, usuario_id: usuarioId }),
      });
      onSucesso?.("arquivar");
      onArquivar?.(projeto.id);
    } catch (err) {
      console.error("Erro ao arquivar projeto:", err);
      avisar("Não foi possível arquivar o projeto. Tente novamente.", "erro");
    } finally {
      setProcessando(false);
    }
  }

  return (
    <li className="flex items-center justify-between gap-2">
      <Link
        to={`/projetos/${projeto.id}`}
        className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 cursor-pointer rounded-lg border border-borda bg-white px-3 py-2 shadow-sm hover:border-primaria hover:shadow-md transition"
      >
        <span className="flex min-w-40 flex-1 items-center gap-2">
          <FolderIcon className="h-5 w-5 shrink-0 text-icone" />
          <span className="min-w-0 flex-1">
            <p className="line-clamp-2 w-full text-sm font-semibold text-texto">{projeto.nome}</p>
            <p className="text-xs text-gray-500">
              {new Date(projeto.criado_em).toLocaleDateString("pt-BR")}
            </p>
          </span>
        </span>

        <span className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
          <PrazoAvaliacao projeto={projeto} />
          <SeloStatusProjeto status={projeto.status} className="mr-1" />
          <span className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-avatar">
            <img
              src={`${API_URL}/usuarios/${projeto.solicitante_id}/foto`}
              alt={projeto.solicitante_nome}
              className="bg-primaria-fundo h-full w-full object-cover"
              onError={(e) => {}}
            />
          </span>
          <ChevronRightIcon className="h-4 w-4 text-icone" />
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
            <EllipsisVerticalIcon className="h-5 w-5 text-gray-500" />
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
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-primaria hover:bg-primaria/10"
                  >
                    <CheckCircleIcon className="text-primaria mr-2 inline size-4" />
                    {processando ? "Aprovando..." : "Aprovar"}
                  </button>
                )}

                {projeto.status !== "arquivado" && (
                  <button
                    type="button"
                    onClick={pedirArquivar}
                    disabled={processando}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-perigo hover:bg-perigo/10"
                  >
                    <ArchiveBoxIcon className="text-perigo mr-2 inline size-4" />
                    {processando ? "Arquivando..." : "Arquivar"}
                  </button>
                )}
              </div>,
              document.body
            )}
        </div>
      )}
      {perguntarArquivar &&
        createPortal(
          <MotivoModal
            aberto
            titulo="Arquivar projeto?"
            mensagem={`"${projeto.nome}" sai da avaliação e vai para Arquivados.`}
            motivos={MOTIVOS_ARQUIVAMENTO_PROJETO}
            textoConfirmar="Arquivar"
            aoConfirmar={handleArquivar}
            aoFechar={() => setPerguntarArquivar(false)}
          />,
          document.body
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
  onEditalDeletado,
}) {
  const navigate = useNavigate();
  const [deletando, setDeletando] = useState(false);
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

  function handleDeletar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);

    if (deletando) return;
    setModalDeletarAberto(true);
  }

  async function confirmarDelecao() {
    setModalDeletarAberto(false);
    setDeletando(true);

    try {
      await apiFetch(`/editais/${edital.id}`, {
        method: "DELETE",
      });
      onEditalDeletado?.(edital.id);
    } catch (err) {
      console.error("Erro ao deletar edital:", err);
      avisar("Não foi possível deletar o edital. Tente novamente.", "erro");
    } finally {
      setDeletando(false);
    }
  }

  function handleAbrirMenu(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto((prev) => !prev);
  }

  function handleEditar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);
    navigate(`/editais/${edital.id}/editar`);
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
          "relative z-10 -mb-6 w-full flex flex-col rounded-t-2xl border bg-white p-5 transition hover:border-primaria hover:shadow-md " +
          (novo ? "border-primaria" : "border-borda")
        }
      >
        <div className="absolute right-4 top-4 z-20" ref={menuRef}>
          <button
            type="button"
            aria-label="Mais opções"
            onClick={handleAbrirMenu}
            className="rounded-full p-1 transition hover:bg-gray-100"
          >
            <EllipsisVerticalIcon className="h-5 w-5 text-gray-500" />
          </button>

          {menuAberto && (
            <div className="absolute right-0 top-full mt-2 z-50 min-w-[210px] rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
              <button
                type="button"
                onClick={handleAcessarDetalhes}
                className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-texto-suave hover:bg-texto-suave/10"
              >
                <EyeIcon className="text-texto-suave mr-2 inline size-4" />
                Acessar detalhes
              </button>

              <button
                type="button"
                onClick={handleEnviarProjeto}
                className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-texto-suave hover:bg-texto-suave/10"
              >
                <FolderPlusIcon className="text-texto-suave mr-2 inline size-4" />
                Cadastrar projeto
              </button>

              {isGerente && <div className="my-1 h-px bg-gray-200" />}

              {isGerente && (
                <button
                  type="button"
                  onClick={handleEditar}
                  className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-texto-suave hover:bg-texto-suave/10"
                >
                  <PencilSquareIcon className="text-texto-suave mr-2 inline size-4" />
                  Editar edital
                </button>
              )}

              {isGerente && (
                <button
                  type="button"
                  onClick={handleDeletar}
                  className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-perigo hover:bg-perigo/10"
                >
                  <TrashIcon className="text-perigo mr-2 inline size-4" />
                  {deletando ? "Deletando..." : "Deletar"}
                </button>
              )}
            </div>
          )}
        </div>

        <Link to={`/editais/${edital.id}`} className="flex flex-col">
          {novo && (
            <Selo tom="marca">Novo</Selo>
          )}

          <IdentificacaoEdital edital={edital} className={novo ? "mt-2 pr-8" : "mt-1 pr-8"} />
          <span className="mt-3 flex items-center gap-1.5 text-xs text-gray-500" title="Prazo oficial do edital">
            <CalendarIcon className="h-3.5 w-3.5" />
            {parseData(edital.prazo_final)
              ? `Prazo do edital: ${formatarData(edital.prazo_final)}`
              : "Prazo do edital não informado"}
          </span>
        </Link>
      </div>

      <div className="flex flex-col border border-borda rounded-xl bg-cinza p-5 pt-8 max-h-64">
        <div className="overflow-y-auto -mr-4">
          {projetos.length === 0 ? (
            <p className="mt-2 text-xs text-gray-500">Nenhum projeto cadastrado ainda.</p>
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