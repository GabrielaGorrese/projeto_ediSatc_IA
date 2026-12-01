import { EsqueletoCards } from "../components/Esqueleto.jsx";
import useTitulo from "../hooks/useTitulo.js";
import { useState, useEffect, useMemo } from "react";
import { apiFetch } from "../api/client.js";
import EditalCard, { statusEdital, prazoSubmissao } from "../components/EditalCard.jsx";
import BarraFiltros, { BotaoOrdenar, proximaOrdem, ordenarEditais } from "../components/BarraFiltros.jsx";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import AvisoVazio from "../components/AvisoVazio.jsx";

const POR_PAGINA = 9;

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
export default function Editais() {
  useTitulo("Editais");
  const [modo, setModo] = useState("aberto"); // "aberto" | "vencido"

  const [editais, setEditais] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [pagina, setPagina] = useState(1);

  const [ordemPrazo, setOrdemPrazo] = useState(null);
  const [ordemOrg, setOrdemOrg] = useState(null);
  const [filtroStatus, setFiltroStatus] = useState(null);

  const [busca, setBusca] = useState("");

  // Os descartados na triagem nem chegam aqui: ficam na aba Arquivados da triagem.
  const TITULOS = {
    aberto: "Abertos",
    vencido: "Vencidos",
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

  function trocarModo(novoModo) {
    if (novoModo === modo) return;
    setModo(novoModo);
    setPagina(1);
  }

  function ciclarOrdem(atual, setter, outroCampoSetter) {
    outroCampoSetter(null);
    setter(proximaOrdem(atual));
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

  function isEditalVencido(edital) {
    return statusEdital(prazoSubmissao(edital)) === "Vencido";
  }

  function handleEditalRemovido(id) {
    setEditais((prev) => prev.filter((e) => e.id !== id));
  }

  const editaisFiltrados = useMemo(() => {
    let lista = editais.filter((e) =>
      modo === "vencido" ? isEditalVencido(e) : !isEditalVencido(e)
    );

    if (busca.trim()) {
      const termo = busca.trim().toLowerCase();
      lista = lista.filter((e) => e.titulo?.toLowerCase().includes(termo));
    }

    if (filtroStatus) {
      lista = lista.filter((e) => statusEdital(prazoSubmissao(e)) === filtroStatus);
    }

    return ordenarEditais(lista, { ordemPrazo, ordemOrg });
  }, [editais, modo, busca, ordemPrazo, ordemOrg, filtroStatus]);

  const contagem = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const filtrados = termo
      ? editais.filter((e) => e.titulo?.toLowerCase().includes(termo))
      : editais;

    const vencidos = filtrados.filter((e) => isEditalVencido(e)).length;
    return { aberto: filtrados.length - vencidos, vencido: vencidos };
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

        <div className="mb-6">
          <h1 className="text-3xl font-bold text-texto mb-4">
            Editais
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

        <BarraFiltros temFiltro={temFiltro} onLimpar={limparFiltros}>
          <BotaoOrdenar
            ordem={ordemPrazo}
            onClick={() => ciclarOrdem(ordemPrazo, setOrdemPrazo, setOrdemOrg)}
          >
            Prazos
          </BotaoOrdenar>

          <BotaoOrdenar
            ordem={ordemOrg}
            onClick={() => ciclarOrdem(ordemOrg, setOrdemOrg, setOrdemPrazo)}
          >
            Organização
          </BotaoOrdenar>

          {/*
          <FiltroBotao icon={<SortIcon />} ativo={!!filtroStatus} onClick={ciclarStatus}>
            {filtroStatus ?? "Status"}
          </FiltroBotao>
          */}
        </BarraFiltros>

        {carregando ? (
          <EsqueletoCards className="mt-6" />
        ) : editaisFiltrados.length === 0 ? (
          <AvisoVazio
            mensagem={
              modo === "vencido"
                ? "Nenhum edital vencido encontrado."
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
                  onRemovido={handleEditalRemovido}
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
    </div>
  );
}