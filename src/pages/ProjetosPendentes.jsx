import { EsqueletoCards } from "../components/Esqueleto.jsx";
import useTitulo from "../hooks/useTitulo.js";
import { useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { apiFetch } from "../api/client.js";
import EditalCardLista, { parseData, statusEdital } from "../components/EditalCardLista.jsx";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import ConfirmacaoModal from "../components/ConfirmacaoModal.jsx";
import AvisoVazio from "../components/AvisoVazio.jsx";

const POR_PAGINA = 9;

function SortIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2 4h12M3.5 8h9M5 12h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
function TrashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.5 4h11M6 4V2.8A.8.8 0 0 1 6.8 2h2.4a.8.8 0 0 1 .8.8V4M4 4l.6 8.2a1 1 0 0 0 1 .8h4.8a1 1 0 0 0 1-.8L12 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function Chevron({ dir = "left" }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d={dir === "left" ? "M12.5 4L7 10l5.5 6" : "M7.5 4L13 10l-5.5 6"}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function ChevronUpDown({ dir }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d={dir === "asc" ? "M2 8l4-4 4 4" : "M2 4l4 4 4-4"}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function FiltroBotao({ icon, children, ativo = false, sufixo, onClick, className = "" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition " +
        (ativo
          ? "border-primaria bg-primaria/10 text-primaria "
          : "border-divisor bg-white text-texto hover:bg-gray-50 ") +
        className
      }
    >
      {icon}
      {children}
      {sufixo && <span className="ml-0.5">{sufixo}</span>}
    </button>
  );
}

const TITULOS = {
  pendente: "Pendentes",
  aprovado: "Aprovados",
  arquivado: "Arquivados",
};

const MENSAGENS_VAZIO = {
  pendente: "Nenhum projeto pendente encontrado.",
  aprovado: "Nenhum projeto aprovado encontrado.",
  arquivado: "Nenhum projeto arquivado encontrado.",
};

export default function Projetos() {
  useTitulo("Projetos");
  const location = useLocation();
  const navigate = useNavigate();

  const [modo, setModo] = useState("pendente"); // "pendente" | "aprovado" | "arquivado"

  const [editais, setEditais] = useState([]);
  const [projetos, setProjetos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [pagina, setPagina] = useState(1);

  const [ordemPrazo, setOrdemPrazo] = useState(null);
  const [ordemOrg, setOrdemOrg] = useState(null);
  const [filtroStatus, setFiltroStatus] = useState(null);

  const [busca, setBusca] = useState("");

  const [modalAberto, setModalAberto] = useState(false); // "Projeto cadastrado!"
  const [modal, setModal] = useState(null); // null | "aprovar" | "arquivar"

  // Mostra o popup de confirmação se veio de um cadastro de projeto bem-sucedido
  useEffect(() => {
    if (location.state?.projetoCriado) {
      setModalAberto(true);
      // Limpa o state da navegação pra não reabrir o modal num refresh/voltar
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, location.pathname, navigate]);

  function carregarDados() {
    setCarregando(true);
    Promise.all([apiFetch("/editais"), apiFetch("/projetos")])
      .then(([todosEditais, todosProjetos]) => {
        setEditais(todosEditais);
        setProjetos(todosProjetos);
      })
      .catch((err) => {
        console.error("Erro ao carregar projetos cadastrados:", err);
      })
      .finally(() => {
        setCarregando(false);
      });
  }

  useEffect(() => {
    carregarDados();
  }, []);

  function handleAprovarProjeto(id) {
    setProjetos((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status: "aprovado" } : p))
    );
  }

  function handleArquivarProjeto(id) {
    setProjetos((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status: "arquivado" } : p))
    );
  }

  function trocarModo(novoModo) {
    if (novoModo === modo) return;
    setModo(novoModo);
    setPagina(1);
  }

  const projetosPorEdital = useMemo(() => {
    const mapa = {};
    projetos
      .filter((p) => p.status === modo)
      .forEach((p) => {
        if (!mapa[p.edital_id]) mapa[p.edital_id] = [];
        mapa[p.edital_id].push(p);
      });
    return mapa;
  }, [projetos, modo]);

  const contagem = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const filtrados = termo
      ? projetos.filter((p) => p.nome?.toLowerCase().includes(termo))
      : projetos;

    return {
      pendente: filtrados.filter((p) => p.status === "pendente").length,
      aprovado: filtrados.filter((p) => p.status === "aprovado").length,
      arquivado: filtrados.filter((p) => p.status === "arquivado").length,
    };
  }, [projetos, busca]);

  const editaisComProjeto = useMemo(
    () => editais.filter((e) => (projetosPorEdital[e.id] || []).length > 0),
    [editais, projetosPorEdital]
  );

  function ciclarOrdem(atual, setter, outroCampoSetter) {
    outroCampoSetter(null);
    setter(atual === null ? "asc" : atual === "asc" ? "desc" : null);
    setPagina(1);
  }

  function ciclarStatus() {
    setFiltroStatus((s) =>
      s === null ? "A vencer" : s === "A vencer" ? "Vencido" : null
    );
    setPagina(1);
  }

  function limparFiltros() {
    setOrdemPrazo(null);
    setOrdemOrg(null);
    setFiltroStatus(null);
    setPagina(1);
  }

  function projetosParaExibir(editalId) {
    const todos = projetosPorEdital[editalId] || [];
    const termo = busca.trim().toLowerCase();
    if (!termo) return todos;
    return todos.filter((p) => p.nome?.toLowerCase().includes(termo));
  }

  const editaisFiltrados = useMemo(() => {
    let lista = [...editaisComProjeto];

    const termo = busca.trim().toLowerCase();
    if (termo) {
      lista = lista.filter((e) =>
        (projetosPorEdital[e.id] || []).some((p) => p.nome?.toLowerCase().includes(termo))
      );
    }

    if (filtroStatus) {
      lista = lista.filter((e) => statusEdital(e.prazo_final) === filtroStatus);
    }

    if (ordemPrazo) {
      lista.sort((a, b) => {
        const da = parseData(a.prazo_final);
        const db = parseData(b.prazo_final);
        if (!da && !db) return 0;
        if (!da) return 1;
        if (!db) return -1;
        return ordemPrazo === "asc" ? da - db : db - da;
      });
    } else if (ordemOrg) {
      lista.sort((a, b) => {
        const oa = a.organizacao || "";
        const ob = b.organizacao || "";
        return ordemOrg === "asc"
          ? oa.localeCompare(ob, "pt-BR")
          : ob.localeCompare(oa, "pt-BR");
      });
    }

    return lista;
  }, [editaisComProjeto, projetosPorEdital, busca, ordemPrazo, ordemOrg, filtroStatus]);

  const totalPaginas = Math.max(1, Math.ceil(editaisFiltrados.length / POR_PAGINA));
  const paginaAtual = editaisFiltrados.slice(
    (pagina - 1) * POR_PAGINA,
    pagina * POR_PAGINA
  );

  const temFiltro = ordemPrazo || ordemOrg || filtroStatus;

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "#fff" }}>
      <SideBar className="h-full flex-shrink-0" />
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 py-6 sm:px-8 sm:py-6">
        <Header modo="pesquisa" valorBusca={busca} aoBuscar={setBusca} />
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-texto mb-4">
            Projetos
          </h1>

          <div className="-mx-1 flex items-center gap-5 overflow-x-auto px-1 pb-1 sm:gap-8">
            {Object.entries(TITULOS).map(([key, titulo]) => (
              <button
                key={key}
                onClick={() => trocarModo(key)}
                className={
                  "mt-2 -mb-1 pb-0.5 text-lg font-medium transition-all border-b-2 cursor-pointer flex shrink-0 items-center gap-2 whitespace-nowrap " +
                  (modo === key
                    ? "border-texto text-texto"
                    : "border-transparent text-texto/40 hover:text-texto/70")
                }
              >
                {titulo}
                <span
                  className={
                    "rounded-full px-2 py-0.5 text-xs font-semibold " +
                    (modo === key
                      ? "bg-texto/10 text-texto"
                      : "bg-texto/5 text-texto/40")
                  }
                >
                  {contagem[key]}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-lg border border-borda bg-cinza p-4">
          <FiltroBotao
            icon={<SortIcon />}
            ativo={!!ordemPrazo}
            sufixo={ordemPrazo ? <ChevronUpDown dir={ordemPrazo} /> : null}
            onClick={() => ciclarOrdem(ordemPrazo, setOrdemPrazo, setOrdemOrg)}
          >
            Prazos
          </FiltroBotao>

          <FiltroBotao
            icon={<SortIcon />}
            ativo={!!ordemOrg}
            sufixo={ordemOrg ? <ChevronUpDown dir={ordemOrg} /> : null}
            onClick={() => ciclarOrdem(ordemOrg, setOrdemOrg, setOrdemPrazo)}
          >
            Organização
          </FiltroBotao>

          {/*
          <FiltroBotao icon={<SortIcon />} ativo={!!filtroStatus} onClick={ciclarStatus}>
            {filtroStatus ?? "Status"}
          </FiltroBotao>
          */}

          {temFiltro && (
            <FiltroBotao icon={<TrashIcon />} onClick={limparFiltros} className="ml-auto">
              Limpar filtros
            </FiltroBotao>
          )}
        </div>

        {carregando ? (
          <EsqueletoCards className="mt-6" quantidade={4} />
        ) : editaisFiltrados.length === 0 ? (
          <AvisoVazio mensagem={MENSAGENS_VAZIO[modo]} />
        ) : (
          <>
            <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-2">
              {paginaAtual.map((e) => (
                <EditalCardLista
                  key={e.id}
                  edital={e}
                  projetos={projetosParaExibir(e.id)}
                  onAprovarProjeto={handleAprovarProjeto}
                  onArquivarProjeto={handleArquivarProjeto}
                  onSucessoProjeto={setModal}
                />
              ))}
            </div>

            {totalPaginas > 1 && (
              <div className="mt-10 flex items-center justify-center gap-5">
                <button
                  type="button"
                  aria-label="Página anterior"
                  onClick={() => setPagina((p) => Math.max(1, p - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-texto transition hover:bg-gray-100 disabled:opacity-30"
                  disabled={pagina === 1}
                >
                  <Chevron dir="left" />
                </button>
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primaria text-lg font-semibold text-white">
                  {pagina}
                </span>
                <button
                  type="button"
                  aria-label="Próxima página"
                  onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-texto transition hover:bg-gray-100 disabled:opacity-30"
                  disabled={pagina === totalPaginas}
                >
                  <Chevron dir="right" />
                </button>
              </div>
            )}
          </>
        )}
      </main>

      <ConfirmacaoModal
        aberto={modalAberto}
        titulo="Projeto cadastrado!"
        mensagem="Seu projeto foi enviado com sucesso!"
        aoFechar={() => setModalAberto(false)}
      />

      <ConfirmacaoModal
        aberto={modal !== null}
        titulo={modal === "aprovar" ? "Projeto aprovado!" : "Projeto arquivado!"}
        mensagem={
          modal === "aprovar"
            ? "O projeto foi aprovado com sucesso."
            : "O projeto foi arquivado com sucesso."
        }
        aoFechar={() => setModal(null)}
      />
    </div>
  );
}