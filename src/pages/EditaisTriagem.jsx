import { EsqueletoLista } from "../components/Esqueleto.jsx";
import { numeroEmDestaque, dicaNumero } from "../constants/numeroEdital.js";
import useTitulo from "../hooks/useTitulo.js";
import { useState, useEffect, useMemo, useCallback } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ChevronRightIcon, CalendarIcon } from "@heroicons/react/24/solid";
import {
  ArrowUturnLeftIcon,
  CheckCircleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { apiFetch, usuarioAtual } from "../api/client.js";
import LayoutPagina from "../components/LayoutPagina.jsx";
import Header from "../components/Header.jsx";
import AvisoVazio from "../components/AvisoVazio.jsx";
import PerguntaModal from "../components/PerguntaModal.jsx";
import Selo from "../components/Selo.jsx";
import BarraFiltros, { BotaoOrdenar, CampoBusca, SeletorAgencia, daAgencia, proximaOrdem, ordenarEditais } from "../components/BarraFiltros.jsx";
import { formatarData, statusEdital } from "../utils/datas.js";
import { RECOMENDACAO_IA, RESULTADO_CURADORIA } from "../constants/curadoria.js";
import useExecucaoPipeline, { TOM_STATUS, horaDe } from "../hooks/useExecucaoPipeline.js";

// Página exclusiva de gerentes: editais coletados pela IA que ainda aguardam
// revisão (Pendentes) e os que foram descartados (Arquivados). O servidor também
// confere o cargo; este redirecionamento é só conforto.
export default function EditaisTriagem() {
  useTitulo("Triagem de editais");
  const usuario = usuarioAtual();
  if (!usuario.id) return <Navigate to="/" replace />;
  if (usuario.cargo !== "GERENTE") return <Navigate to="/editais-abertos" replace />;
  return <ListaTriagem usuarioId={usuario.id} />;
}

// Agências que o pipeline sabe buscar: a lista vem do servidor (GET /pipeline/status).
const FONTES_PADRAO = ["FAPESC"];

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
  const [fontes, setFontes] = useState(FONTES_PADRAO);
  const [fonte, setFonte] = useState(FONTES_PADRAO[0]);
  const [iniciando, setIniciando] = useState(false);
  const [msgBusca, setMsgBusca] = useState("");
  const [ultimaBusca, setUltimaBusca] = useState(null);
  const [proximaBusca, setProximaBusca] = useState(null);
  const [ordemPrazo, setOrdemPrazo] = useState(null);
  const [agencia, setAgencia] = useState("");
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [aviso, setAviso] = useState(location.state?.aviso || "");

  // limpa o aviso do histórico para ele não voltar a aparecer ao recarregar a página
  useEffect(() => {
    if (location.state?.aviso) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const carregarListas = useCallback(() => {
    const buscar = (situacao) =>
      apiFetch(`/triagem/editais?situacao=${situacao}`);
    return Promise.all([buscar("pendentes"), buscar("arquivados")])
      .then(([pendentes, arquivados]) => setListas({ pendentes, arquivados }))
      .catch((err) => setErro(err.message))
      .finally(() => setCarregando(false));
  }, []);

  useEffect(() => {
    carregarListas();
  }, [usuarioId, carregarListas]);

  // a busca roda em segundo plano: acompanha até terminar e recarrega as listas
  const { execucao, acompanhar, executando } = useExecucaoPipeline((final) => {
    if (final.tipo === "busca") setUltimaBusca(final);
    setMsgBusca("");
    carregarListas();
  });

  useEffect(() => {
    apiFetch("/pipeline/status")
      .then((st) => {
        if (st.fontes?.length) {
          setFontes(st.fontes);
          setFonte((f) => (st.fontes.includes(f) ? f : st.fontes[0]));
        }
        setUltimaBusca(st.ultima_busca);
        setProximaBusca(st.proxima_busca_automatica);
        if (st.em_andamento) acompanhar(st.em_andamento);
      })
      .catch(() => {}); // sem o status, a página segue funcionando
  }, [acompanhar]);

  // a busca vale para as duas abas, para os contadores refletirem o filtro
  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const filtrar = (lista) =>
      lista.filter(
        (e) =>
          daAgencia(e, agencia) &&
          (!termo || [e.titulo, e.codigo, e.organizacao].some((v) => v?.toLowerCase().includes(termo)))
      );
    return { pendentes: filtrar(listas.pendentes), arquivados: filtrar(listas.arquivados) };
  }, [listas, busca, agencia]);

  const editais = listas[aba];
  const filtrados = useMemo(
    () => ordenarEditais(filtradas[aba], { ordemPrazo }),
    [filtradas, aba, ordemPrazo]
  );

  function limparFiltros() {
    setOrdemPrazo(null);
    setAgencia("");
  }

  // o pipeline roda em segundo plano: a página acompanha e avisa quando terminar
  async function buscarNovosEditais() {
    setIniciando(true);
    setMsgBusca("");
    try {
      const res = await apiFetch(
        `/pipeline/executar?fonte=${encodeURIComponent(fonte)}`,
        { method: "POST" }
      );
      acompanhar(res.execucao);
    } catch (err) {
      setMsgBusca(err.message);
    } finally {
      setIniciando(false);
    }
  }
  const buscando = iniciando || executando;

  async function confirmarDesarquivar() {
    const edital = desarquivar;
    setDesarquivar(null);
    setErro("");
    setDesarquivando(true);
    try {
      await apiFetch(`/triagem/editais/${edital.id}/desarquivar`, {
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
    <>
      <LayoutPagina cabecalho={<Header faixa />}>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tight text-texto">Triagem de editais</h1>

          <div className="flex flex-wrap items-center justify-end gap-2">
              <StatusBusca
                execucao={executando ? execucao : null}
                ultima={ultimaBusca}
                proxima={proximaBusca}
                erro={msgBusca}
              />
              <select
                value={fonte}
                onChange={(e) => setFonte(e.target.value)}
                disabled={buscando}
                aria-label="Agência dos editais"
                className="rounded-md border border-divisor bg-white px-3 py-2 text-sm font-semibold text-texto outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30 disabled:opacity-50"
              >
                {fontes.map((f) => (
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
        </div>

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
          temFiltro={Boolean(ordemPrazo || agencia)}
          onLimpar={limparFiltros}
          busca={<CampoBusca valor={busca} aoMudar={setBusca} placeholder="Pesquisar editais" />}
        >
          <BotaoOrdenar
            ordem={ordemPrazo}
            onClick={() => setOrdemPrazo(proximaOrdem(ordemPrazo))}
          >
            Prazos
          </BotaoOrdenar>
          <SeletorAgencia valor={agencia} aoMudar={setAgencia} />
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
              const vencido = statusEdital(e.prazo_final) === "Vencido";
              // agência e número do edital à esquerda, no mesmo visual dos cards de
              // /editais-abertos (IdentificacaoEdital), separados do resto por uma linha
              const codigo = (
                <>
                  <div className="flex w-[10.5rem] shrink-0 flex-col justify-center">
                    {e.organizacao && <p className="text-xs font-semibold text-primaria">{e.organizacao}</p>}
                    {e.codigo ? (
                      <p className="mt-1 break-words font-titulo text-3xl font-bold tracking-tight text-texto" title={dicaNumero(e.codigo)}>{numeroEmDestaque(e.codigo)}</p>
                    ) : (
                      <p className="mt-1 text-sm font-semibold text-gray-400">Sem número</p>
                    )}
                  </div>
                  <div className="w-px shrink-0 self-stretch bg-borda" />
                </>
              );
              const conteudo = (
                <div className="min-w-0 flex-1 self-center">
                  <div className="flex flex-wrap items-center gap-2 text-xs empty:hidden">
                    {vencido && (
                      <Selo tom="alerta" ponto>Prazo vencido</Selo>
                    )}
                    {e.resumo_status === "falhou" && (
                      <Selo tom="perigo" ponto title={e.resumo_erro || undefined}>Resumo da IA falhou</Selo>
                    )}
                    {RECOMENDACAO_IA[e.curadoria_ia?.recomendacao] && (
                      <Selo
                        tom={RECOMENDACAO_IA[e.curadoria_ia.recomendacao].tom}
                        Icone={RECOMENDACAO_IA[e.curadoria_ia.recomendacao].Icone}
                        title={`Guia com IA: ${RECOMENDACAO_IA[e.curadoria_ia.recomendacao].texto.toLowerCase()}`}
                      >
                        {RECOMENDACAO_IA[e.curadoria_ia.recomendacao].curto}
                      </Selo>
                    )}
                    {e.curadoria?.resultado && e.curadoria.resultado !== "incompleto" && (
                      <Selo tom={RESULTADO_CURADORIA[e.curadoria.resultado].tom} ponto>
                        {RESULTADO_CURADORIA[e.curadoria.resultado].texto}
                      </Selo>
                    )}
                  </div>
                  <h3 className="mt-1.5 text-[15px] font-semibold leading-snug text-texto line-clamp-2">
                    {e.titulo}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-gray-500 line-clamp-2">
                    {e.resumo || "Sem resumo gerado."}
                  </p>
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-500">
                    <CalendarIcon className="h-3.5 w-3.5" />
                    Prazo final: {formatarData(e.prazo_final)}
                  </p>
                </div>
              );

              // Arquivados não são editáveis: só podem voltar para os pendentes.
              if (aba === "arquivados") {
                return (
                  <li
                    key={e.id}
                    className="flex items-stretch gap-5 rounded-xl border border-borda bg-white p-4"
                  >
                    {codigo}
                    {conteudo}
                    <button
                      type="button"
                      onClick={() => setDesarquivar(e)}
                      disabled={desarquivando}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-2 self-center rounded-md border border-primaria bg-white px-4 py-2 text-sm font-semibold text-primaria transition hover:bg-primaria/10 disabled:opacity-50"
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
                    className="flex items-stretch gap-5 rounded-xl border border-borda bg-white p-4 transition hover:border-primaria"
                  >
                    {codigo}
                    {conteudo}
                    <span className="flex shrink-0 items-center gap-1 self-center text-sm font-semibold text-primaria">
                      Revisar
                      <ChevronRightIcon className="h-4 w-4" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </LayoutPagina>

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
    </>
  );
}


// Cor do resultado da última busca: neutro quando deu certo, destacado se falhou.
const COR_STATUS = { sucesso: "text-gray-500", marca: "text-gray-500", alerta: "text-amber-700", perigo: "text-perigo" };

// Situação da busca, em texto pequeno ao lado do seletor de agência:
// em andamento, resultado da última ou erro ao iniciar.
// "hoje às 14:00" / "amanhã às 14:00" / "10/12 às 14:00"
function quandoProxima(iso) {
  const data = new Date(iso);
  const dia = (d) => d.toLocaleDateString("pt-BR");
  const hoje = new Date();
  const amanha = new Date(hoje.getTime() + 24 * 60 * 60 * 1000);
  const hora = data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const quando = dia(data) === dia(hoje) ? "hoje" : dia(data) === dia(amanha) ? "amanhã" : data.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  return `${quando} às ${hora}`;
}

function StatusBusca({ execucao, ultima, proxima, erro }) {
  if (erro) {
    return <p className="max-w-64 text-right text-[11px] leading-snug text-perigo">{erro}</p>;
  }
  if (execucao) {
    const quem = execucao.automatica
      ? " automaticamente"
      : execucao.iniciado_por_nome ? ` por ${execucao.iniciado_por_nome}` : "";
    return (
      <p
        role="status"
        title="Pode sair da página: você será notificado quando terminar."
        className="max-w-64 text-right text-[11px] leading-snug text-gray-500"
      >
        <span className="block font-semibold text-primaria">Busca em andamento</span>
        <span className="block">
          Iniciada{quem} em {horaDe(execucao.iniciado_em)}
        </span>
      </p>
    );
  }
  if (!ultima && !proxima) return null;
  return (
    <p
      className={`max-w-64 text-right text-[11px] leading-snug ${ultima ? COR_STATUS[TOM_STATUS[ultima.status]] ?? "text-gray-500" : "text-gray-500"}`}
    >
      {ultima && (
        <>
          <span className="block font-semibold text-gray-600">
            Última busca{ultima.automatica ? " automática" : ""} em {horaDe(ultima.concluido_em || ultima.iniciado_em)}
          </span>
          <span className="block">{ultima.mensagem || "Sem detalhes."}</span>
        </>
      )}
      {proxima && (
        <span className="block text-gray-500" title="Todos os dias a API busca editais novos em todas as agências.">
          Próxima busca automática {quandoProxima(proxima)}.
        </span>
      )}
    </p>
  );
}
