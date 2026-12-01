import { EsqueletoLista } from "../components/Esqueleto.jsx";
import useTitulo from "../hooks/useTitulo.js";
import { useState, useEffect, useMemo } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ChevronRightIcon, CalendarIcon } from "@heroicons/react/24/solid";
import {
  ArrowUturnLeftIcon,
  CheckCircleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { apiFetch } from "../api/client.js";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import AvisoVazio from "../components/AvisoVazio.jsx";
import PerguntaModal from "../components/PerguntaModal.jsx";
import Selo from "../components/Selo.jsx";
import BarraFiltros, { BotaoOrdenar, proximaOrdem, ordenarEditais } from "../components/BarraFiltros.jsx";
import { CategoriaTag, formatarData, statusEdital } from "../components/EditalCard.jsx";

// Página exclusiva de gerentes: editais coletados pela IA que ainda aguardam
// revisão (Pendentes) e os que foram descartados (Arquivados). O servidor também
// confere o cargo; este redirecionamento é só conforto.
export default function EditaisTriagem() {
  useTitulo("Triagem de editais");
  const usuario = JSON.parse(localStorage.getItem("usuario") || "{}");
  if (!usuario.id) return <Navigate to="/" replace />;
  if (usuario.cargo !== "GERENTE") return <Navigate to="/editais-abertos" replace />;
  return <ListaTriagem usuarioId={usuario.id} />;
}

// Agências que o pipeline sabe buscar (o servidor também aceita FINEP, CNPQ e CAPES).
const FONTES = ["FAPESC"];

const ABAS = {
  pendentes: "Pendentes",
  arquivados: "Arquivados",
};

const VAZIO = {
  pendentes: "Nenhum edital aguardando triagem.",
  arquivados: "Nenhum edital arquivado.",
};

function ListaTriagem({ usuarioId }) {
  const location = useLocation();
  const navigate = useNavigate();

  const [aba, setAba] = useState("pendentes");
  const [listas, setListas] = useState({ pendentes: [], arquivados: [] });
  const [carregando, setCarregando] = useState(true);
  const [desarquivar, setDesarquivar] = useState(null); // edital aguardando confirmação
  const [desarquivando, setDesarquivando] = useState(false);
  const [fonte, setFonte] = useState(FONTES[0]);
  const [buscando, setBuscando] = useState(false);
  const [msgBusca, setMsgBusca] = useState("");
  const [ordemPrazo, setOrdemPrazo] = useState(null);
  const [ordemOrg, setOrdemOrg] = useState(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [aviso, setAviso] = useState(location.state?.aviso || "");

  // limpa o aviso do histórico para ele não voltar a aparecer ao recarregar a página
  useEffect(() => {
    if (location.state?.aviso) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const buscar = (situacao) =>
      apiFetch(`/triagem/editais?usuario_id=${usuarioId}&situacao=${situacao}`);
    Promise.all([buscar("pendentes"), buscar("arquivados")])
      .then(([pendentes, arquivados]) => setListas({ pendentes, arquivados }))
      .catch((err) => setErro(err.message))
      .finally(() => setCarregando(false));
  }, [usuarioId]);

  // a busca vale para as duas abas, para os contadores refletirem o filtro
  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const filtrar = (lista) =>
      termo
        ? lista.filter((e) =>
            [e.titulo, e.codigo, e.organizacao].some((v) => v?.toLowerCase().includes(termo))
          )
        : lista;
    return { pendentes: filtrar(listas.pendentes), arquivados: filtrar(listas.arquivados) };
  }, [listas, busca]);

  const editais = listas[aba];
  const filtrados = useMemo(
    () => ordenarEditais(filtradas[aba], { ordemPrazo, ordemOrg }),
    [filtradas, aba, ordemPrazo, ordemOrg]
  );

  // ordenar por um campo desliga a ordenação pelo outro
  function ciclarOrdem(atual, setter, outroSetter) {
    outroSetter(null);
    setter(proximaOrdem(atual));
  }

  function limparFiltros() {
    setOrdemPrazo(null);
    setOrdemOrg(null);
  }

  // o pipeline roda em segundo plano: os editais encontrados entram nos pendentes depois
  async function buscarNovosEditais() {
    setBuscando(true);
    setMsgBusca("");
    try {
      const res = await apiFetch(
        `/pipeline/executar?usuario_id=${usuarioId}&fonte=${encodeURIComponent(fonte)}`,
        { method: "POST" }
      );
      setMsgBusca(res.mensagem || "Busca iniciada! Recarregue em alguns minutos.");
    } catch (err) {
      setMsgBusca("Erro ao iniciar busca: " + err.message);
    } finally {
      setBuscando(false);
    }
  }

  async function confirmarDesarquivar() {
    const edital = desarquivar;
    setDesarquivar(null);
    setErro("");
    setDesarquivando(true);
    try {
      await apiFetch(`/triagem/editais/${edital.id}/desarquivar?usuario_id=${usuarioId}`, {
        method: "POST",
      });
      setListas((l) => ({
        pendentes: [edital, ...l.pendentes].sort((a, b) => b.id - a.id),
        arquivados: l.arquivados.filter((e) => e.id !== edital.id),
      }));
      setAviso("Edital desarquivado. Ele voltou para os pendentes da triagem.");
    } catch (err) {
      setAviso("");
      setErro(err.message);
    } finally {
      setDesarquivando(false);
    }
  }

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "#fff" }}>
      <SideBar className="h-full flex-shrink-0" />
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 py-6 sm:px-8 sm:py-6">
        <Header modo="pesquisa" valorBusca={busca} aoBuscar={setBusca} />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tight text-texto">Triagem de editais</h1>

          <div className="flex flex-col items-end gap-1">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <select
                value={fonte}
                onChange={(e) => setFonte(e.target.value)}
                disabled={buscando}
                aria-label="Agência dos editais"
                className="rounded-md border border-divisor bg-white px-3 py-2 text-sm font-semibold text-texto outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30 disabled:opacity-50"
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
                className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-primaria bg-primaria px-4 py-2 text-sm font-semibold text-white transition hover:bg-primaria-escura disabled:opacity-50"
              >
                <MagnifyingGlassIcon className="h-4 w-4" />
                {buscando ? "Buscando..." : "Buscar novos editais"}
              </button>
              <span aria-hidden="true" className="mx-1 h-8 w-px bg-divisor" />
              <Link
                to="/editais-triagem/novo"
                className="inline-flex items-center gap-2 rounded-md border border-primaria bg-primaria px-4 py-2 text-sm font-semibold text-white transition hover:bg-primaria-escura"
              >
                <PlusIcon className="h-4 w-4" />
                Cadastrar novo edital
              </Link>
            </div>
            {msgBusca && <p className="max-w-xs text-right text-xs text-gray-500">{msgBusca}</p>}
          </div>
        </div>
        <p className="mt-2 max-w-3xl text-sm text-gray-500">
          Editais coletados automaticamente e resumidos pela IA. Só gerentes veem esta página: revise,
          corrija o que for preciso e aceite (o edital passa a aparecer para todos) ou descarte (vai
          para Arquivados, de onde pode voltar para os pendentes).
        </p>

        <div className="-mx-1 mt-4 flex items-center gap-5 overflow-x-auto px-1 pb-1 sm:gap-8">
          {Object.entries(ABAS).map(([chave, titulo]) => (
            <button
              key={chave}
              type="button"
              onClick={() => setAba(chave)}
              className={
                "mt-2 -mb-1 pb-0.5 text-lg font-medium transition-all border-b-2 cursor-pointer flex items-center gap-2 " +
                (aba === chave
                  ? "border-texto text-texto"
                  : "border-transparent text-texto/40 hover:text-texto/70")
              }
            >
              {titulo}
              {!carregando && !erro && (
                <span
                  className={
                    "rounded-full px-2 py-0.5 text-xs font-semibold " +
                    (aba === chave
                      ? "bg-texto/10 text-texto"
                      : "bg-texto/5 text-texto/40")
                  }
                >
                  {filtradas[chave].length}
                </span>
              )}
            </button>
          ))}
        </div>

        <BarraFiltros
          className="mt-6"
          temFiltro={Boolean(ordemPrazo || ordemOrg)}
          onLimpar={limparFiltros}
        >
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
        </BarraFiltros>

        {aviso && (
          <div
            role="status"
            className="mt-6 flex items-center gap-2 rounded-lg border border-primaria-clara bg-primaria-suave/25 px-4 py-3 text-sm font-medium text-primaria-escura"
          >
            <CheckCircleIcon className="h-5 w-5 shrink-0" />
            <span className="flex-1">{aviso}</span>
            <button type="button" aria-label="Fechar aviso" onClick={() => setAviso("")}>
              <XMarkIcon className="h-4 w-4" />
            </button>
          </div>
        )}

        {carregando ? (
          <EsqueletoLista className="mt-6" />
        ) : erro ? (
          <p className="mt-10 text-center text-red-600">{erro}</p>
        ) : filtrados.length === 0 ? (
          <AvisoVazio
            mensagem={
              editais.length === 0 ? VAZIO[aba] : "Nenhum edital encontrado para essa busca."
            }
          />
        ) : (
          <ul className="mt-6 space-y-4">
            {filtrados.map((e) => {
              const tags = Array.isArray(e.tags) ? e.tags : [];
              const vencido = statusEdital(e.prazo_final) === "Vencido";
              const conteudo = (
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {e.organizacao && (
                      <span className="font-semibold text-primaria">{e.organizacao}</span>
                    )}
                    {e.codigo && <span className="text-gray-500">N° {e.codigo}</span>}
                    {vencido && (
                      <Selo tom="alerta" ponto>Prazo vencido</Selo>
                    )}
                  </div>
                  <h3 className="mt-1.5 text-[15px] font-semibold leading-snug text-texto line-clamp-2">
                    {e.titulo}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-gray-500 line-clamp-2">
                    {e.resumo || "Sem resumo gerado."}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {tags.map((t) => (
                      <CategoriaTag key={t}>{t}</CategoriaTag>
                    ))}
                    <span className="flex items-center gap-1.5 text-xs text-gray-500">
                      <CalendarIcon className="h-3.5 w-3.5" />
                      {formatarData(e.prazo_final)}
                    </span>
                  </div>
                </div>
              );

              // Arquivados não são editáveis: só podem voltar para os pendentes.
              if (aba === "arquivados") {
                return (
                  <li
                    key={e.id}
                    className="flex items-start gap-4 rounded-xl border border-borda bg-white p-5 shadow-sm"
                  >
                    {conteudo}
                    <button
                      type="button"
                      onClick={() => setDesarquivar(e)}
                      disabled={desarquivando}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-md border border-primaria bg-white px-4 py-2 text-sm font-semibold text-primaria transition hover:bg-primaria/10 disabled:opacity-50"
                    >
                      <ArrowUturnLeftIcon className="h-4 w-4" />
                      Desarquivar
                    </button>
                  </li>
                );
              }

              return (
                <li key={e.id}>
                  <Link
                    to={`/editais-triagem/${e.id}`}
                    className="flex items-start gap-4 rounded-xl border border-borda bg-white p-5 shadow-sm transition hover:border-primaria hover:shadow-md"
                  >
                    {conteudo}
                    <span className="mt-1 flex shrink-0 items-center gap-1 text-sm font-semibold text-primaria">
                      Revisar
                      <ChevronRightIcon className="h-4 w-4" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      <PerguntaModal
        aberto={Boolean(desarquivar)}
        tipo="confirmacao"
        variante="positivo"
        titulo="Desarquivar edital?"
        mensagem="Ele voltará para os pendentes da triagem, para ser revisado e aceito ou descartado de novo."
        textoConfirmar="Desarquivar"
        textoCancelar="Cancelar"
        aoConfirmar={confirmarDesarquivar}
        aoFechar={() => setDesarquivar(null)}
      />
    </div>
  );
}
