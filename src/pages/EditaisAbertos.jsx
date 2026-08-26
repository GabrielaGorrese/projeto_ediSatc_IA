import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../api/client.js";
import EditalCard, { parseData, statusEdital, CategoriaTag } from "../components/EditalCard.jsx";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import AvisoVazio from "../components/AvisoVazio.jsx";

const POR_PAGINA = 9;
const FONTES = ["FAPESC"];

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
function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="6.5" cy="6.5" r="4.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 10l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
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
          ? "border-[#348953] bg-[#348953]/10 text-[#348953] "
          : "border-[#D3D3D3] bg-white text-[#2C382D] hover:bg-gray-50 ") +
        className
      }
    >
      {icon}
      {children}
      {sufixo && <span className="ml-0.5">{sufixo}</span>}
    </button>
  );
}

export default function Editais() {
  const [modo, setModo] = useState("aberto"); // "aberto" | "arquivado"

  const [editais, setEditais] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [pagina, setPagina] = useState(1);

  const [ordemPrazo, setOrdemPrazo] = useState(null);
  const [ordemOrg, setOrdemOrg] = useState(null);
  const [filtroStatus, setFiltroStatus] = useState(null);

  const [buscando, setBuscando] = useState(false);
  const [msgBusca, setMsgBusca] = useState("");
  const [fonte, setFonte] = useState("FAPESC");

  const [busca, setBusca] = useState("");

  const TITULOS = {
    aberto: "Abertos",
    arquivado: "Arquivados",
  };

  function carregarEditais() {
    setCarregando(true);
    apiFetch("/editais")
      .then((todos) => {
        setEditais(todos);
      })
      .catch((err) => {
        console.error("Erro ao carregar editais:", err);
      })
      .finally(() => {
        setCarregando(false);
      });
  }

  useEffect(() => {
    carregarEditais();
  }, []);

  async function buscarNovosEditais() {
    setBuscando(true);
    setMsgBusca("");
    try {
      const res = await apiFetch(
        `/pipeline/executar?fonte=${encodeURIComponent(fonte)}`,
        { method: "POST" }
      );
      setMsgBusca(res.mensagem || "Busca iniciada! Recarregue em alguns minutos.");
    } catch (err) {
      setMsgBusca("Erro ao iniciar busca: " + err.message);
    } finally {
      setBuscando(false);
    }
  }

  function trocarModo(novoModo) {
    if (novoModo === modo) return;
    setModo(novoModo);
    setPagina(1);
  }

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

  function isEditalArquivado(edital) {
    return edital.isarquivado || statusEdital(edital.prazo_final) === "Vencido";
  }

  function handleEditalArquivado(id) {
    setEditais((prev) =>
      prev.map((e) => (e.id === id ? { ...e, isarquivado: true } : e))
    );
  }

  function handleEditalDesarquivado(id) {
    setEditais((prev) =>
      prev.map((e) => (e.id === id ? { ...e, isarquivado: false } : e))
    );
  }

  const editaisFiltrados = useMemo(() => {
    let lista = editais.filter((e) =>
      modo === "arquivado" ? isEditalArquivado(e) : !isEditalArquivado(e)
    );

    if (busca.trim()) {
      const termo = busca.trim().toLowerCase();
      lista = lista.filter((e) => e.titulo?.toLowerCase().includes(termo));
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
  }, [editais, modo, busca, ordemPrazo, ordemOrg, filtroStatus]);

  const contagem = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const filtrados = termo
      ? editais.filter((e) => e.titulo?.toLowerCase().includes(termo))
      : editais;

    const abertos = filtrados.filter((e) => !isEditalArquivado(e)).length;
    const arquivados = filtrados.filter((e) => isEditalArquivado(e)).length;
    return { aberto: abertos, arquivado: arquivados };
  }, [editais, busca]);

  const idMaisRecente = editais.length
    ? Math.max(...editais.map((e) => e.id))
    : null;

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

        <div className="flex justify-between">
       <div className="mb-6">
          <h1 className="text-3xl font-bold text-[#2C382D] mb-4">
            Editais
          </h1>

          <div className="flex items-center gap-8">
            {Object.entries(TITULOS).map(([key, titulo]) => (
              <button
                key={key}
                onClick={() => trocarModo(key)}
                className={
                  "mt-2 -mb-1 pb-0.5 text-lg font-medium transition-all border-b-2 cursor-pointer flex items-center gap-2 " +
                  (modo === key
                    ? "border-[#2C382D] text-[#2C382D]"
                    : "border-transparent text-[#2C382D]/40 hover:text-[#2C382D]/70")
                }
              >
                {titulo}
                <span
                  className={
                    "rounded-full px-2 py-0.5 text-xs font-semibold " +
                    (modo === key
                      ? "bg-[#2C382D]/10 text-[#2C382D]"
                      : "bg-[#2C382D]/5 text-[#2C382D]/40")
                  }
                >
                  {contagem[key]}
                </span>
              </button>
            ))}
          </div>
        </div>
        
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-2">
                <select
                  value={fonte}
                  onChange={(e) => setFonte(e.target.value)}
                  disabled={buscando}
                  aria-label="Fonte dos editais"
                  className="rounded-md border border-[#D3D3D3] bg-white px-3 py-1 text-sm font-semibold text-[#2C382D] outline-none transition focus:border-[#348953] focus:ring-2 focus:ring-[#348953]/30 disabled:opacity-50"
                >
                  {FONTES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={buscarNovosEditais}
                  disabled={buscando}
                  className="inline-flex items-center gap-2 rounded-md border border-[#348953] bg-[#348953] px-4 py-1 text-sm font-semibold text-white transition hover:bg-[#2a7044] disabled:opacity-50"
                >
                  <SearchIcon />
                  {buscando ? "Buscando..." : "Buscar novos editais"}
                </button>
              </div>
              {msgBusca && (
                <p className="text-xs text-gray-500 max-w-xs text-right">{msgBusca}</p>
              )}
            </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-borda bg-cinza p-4">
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
          <p className="mt-10 text-center text-gray-500">Carregando editais...</p>
        ) : editaisFiltrados.length === 0 ? (
          <AvisoVazio
            mensagem={
              modo === "arquivado"
                ? "Nenhum edital arquivado encontrado."
                : "Nenhum edital aberto encontrado."
            }
          />
        ) : (
          <>
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {paginaAtual.map((e) => (
                <EditalCard
                  key={e.id}
                  edital={e}
                  modo={modo}
                  novo={modo === "aberto" && e.id === idMaisRecente}
                  onArquivado={handleEditalArquivado}
                  onDesarquivado={handleEditalDesarquivado}
                />
              ))}
            </div>

            {totalPaginas > 1 && (
              <div className="mt-10 flex items-center justify-center gap-5">
                <button
                  type="button"
                  aria-label="Página anterior"
                  onClick={() => setPagina((p) => Math.max(1, p - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#2C382D] transition hover:bg-gray-100 disabled:opacity-30"
                  disabled={pagina === 1}
                >
                  <Chevron dir="left" />
                </button>
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#348953] text-lg font-semibold text-white">
                  {pagina}
                </span>
                <button
                  type="button"
                  aria-label="Próxima página"
                  onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#2C382D] transition hover:bg-gray-100 disabled:opacity-30"
                  disabled={pagina === totalPaginas}
                >
                  <Chevron dir="right" />
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}