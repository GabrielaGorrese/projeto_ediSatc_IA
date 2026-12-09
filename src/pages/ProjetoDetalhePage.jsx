import { avisar } from "../components/Avisos.jsx";
import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import { apiFetch, API_URL, baixarArquivo, usuarioAtual } from "../api/client.js";
import { CARGO_EXTERNO } from "../constants/cargos.js";
import LayoutPagina from "../components/LayoutPagina.jsx";
import Header from "../components/Header.jsx";
import ConfirmacaoModal from "../components/ConfirmacaoModal.jsx";
import { UserIcon, PaperClipIcon, PencilSquareIcon, TrashIcon, ChevronRightIcon, ArrowDownTrayIcon } from "@heroicons/react/24/solid";
import { CheckCircleIcon, ArchiveBoxIcon, DocumentTextIcon, ExclamationCircleIcon, PaperAirplaneIcon } from "@heroicons/react/24/outline";
import MensagemAnexosModal from "../components/projeto/MensagemAnexosModal.jsx";
import {
  DocumentTextIcon as IconeEscopo,
  InformationCircleIcon as IconeInformacoes,
  UserGroupIcon as IconeEquipe,
  PaperClipIcon as IconeArquivos,
} from "@heroicons/react/24/outline";
import useTitulo from "../hooks/useTitulo.js";
import Secao, { BOTAO } from "../components/Secao.jsx";
import IdentificacaoEdital from "../components/IdentificacaoEdital.jsx";
import CategoriaTag from "../components/CategoriaTag.jsx";
import { EsqueletoPagina } from "../components/Esqueleto.jsx";
import PerguntaModal from "../components/PerguntaModal.jsx";
import MotivoModal from "../components/MotivoModal.jsx";
import { MOTIVOS_ARQUIVAMENTO_PROJETO } from "../constants/motivos.js";
import SecaoHistorico from "../components/SecaoHistorico.jsx";
import PrazoAvaliacao from "../components/PrazoAvaliacao.jsx";
import { SeloStatusProjeto } from "../components/Selo.jsx";
import { labelRepasse, labelOds } from "../constants/projeto.js";
import { formatarTamanho } from "../utils/formato.js";


function formatarDataBR(dataISO) {
  return new Date(dataISO).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// Meses entre o início e o término previstos: { meses: 31, texto: "2 anos e 7 meses" }.
function duracaoPrevista(inicio, termino) {
  if (!inicio || !termino) return null;
  const dias = (Date.parse(termino.slice(0, 10)) - Date.parse(inicio.slice(0, 10))) / 86_400_000;
  const meses = Math.round(dias / 30.44); // arredonda para o mês mais próximo
  if (meses <= 0) return null;
  const anos = Math.floor(meses / 12);
  const resto = meses % 12;
  const partes = [];
  if (anos) partes.push(`${anos} ${anos === 1 ? "ano" : "anos"}`);
  if (resto) partes.push(`${resto} ${resto === 1 ? "mês" : "meses"}`);
  return { meses, texto: partes.join(" e ") };
}

function formatarMoeda(valor) {
  const n = Number(valor);
  const centavos = Math.round(n * 100) % 100 !== 0;
  return n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: centavos ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

// Célula da faixa de números: rótulo, valor grande e uma linha de apoio.
function Numero({ rotulo, apoio, destaque = false, children }) {
  return (
    <div className="bg-white px-5 py-4">
      <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{rotulo}</dt>
      <dd
        className={`mt-1 whitespace-nowrap font-titulo text-3xl tabular-nums 2xl:text-4xl ${
          destaque ? "text-primaria-escura" : "text-texto"
        }`}
      >
        {children}
      </dd>
      <p className="mt-1 min-h-5 text-sm text-gray-500">{apoio}</p>
    </div>
  );
}

const Vazio = () => <span className="font-corpo text-lg font-semibold text-gray-400">Não informado</span>;

// "2027-02-01" -> { diaMes: "01/02", ano: "2027" }
function partesData(iso) {
  const [aa, mm, dd] = String(iso || "").slice(0, 10).split("-");
  return aa && mm && dd ? { diaMes: `${dd}/${mm}`, ano: aa } : null;
}

function FotoMembro({ usuarioId, nome }) {
  const [erro, setErro] = useState(false);
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-avatar">
      {erro ? (
        <UserIcon className="h-4 w-4 text-icone" />
      ) : (
        <img
          src={`${API_URL}/usuarios/${usuarioId}/foto`}
          alt=""
          onError={() => setErro(true)}
          className="h-full w-full bg-primaria-fundo object-cover"
        />
      )}
    </span>
  );
}

export default function ProjetoDetalhePage() {
  const navigate = useNavigate();

  const { id } = useParams();
  const usuarioLocal = usuarioAtual();

  const [processando, setProcessando] = useState(false);

  const [projeto, setProjeto] = useState(null);
  const [edital, setEdital] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);

  const location = useLocation();

  const [membros, setMembros] = useState([]);
  const [arquivos, setArquivos] = useState([]);

  const [modalEdicaoAberto, setModalEdicaoAberto] = useState(false);

  const [modalExclusaoAberto, setModalExclusaoAberto] = useState(false);
  const [excluindo, setExcluindo] = useState(false);

  const [historico, setHistorico] = useState([]);
  const [carregandoHistorico, setCarregandoHistorico] = useState(true);

  const usuario = useMemo(
    () => usuarioAtual(),
    []
  );

  const isGerente = usuario?.cargo === "GERENTE";

  // janelas de "Solicitar alterações" (gerente) e "Submeter novamente" (equipe)
  const [modalSolicitar, setModalSolicitar] = useState(false);
  const [modalReenviar, setModalReenviar] = useState(false);
  const [versaoHistorico, setVersaoHistorico] = useState(0);

  useEffect(() => {
    async function carregarHistorico() {
      setCarregandoHistorico(true);
      try {
        const dados = await apiFetch(`/projetos/${id}/historico`);
        setHistorico(dados || []);
      } catch (err) {
        console.error("Erro ao carregar histórico:", err);
      } finally {
        setCarregandoHistorico(false);
      }
    }
    carregarHistorico();
  }, [id, versaoHistorico]);

  // mensagem + anexos num FormData (campo "arquivos" repetido)
  function formulario(mensagem, arquivos) {
    const dados = new FormData();
    dados.append("mensagem", mensagem);
    arquivos.forEach((a) => dados.append("arquivos", a));
    return dados;
  }

  async function atualizarProjetoEHistorico() {
    setVersaoHistorico((v) => v + 1);
    setProjeto(await apiFetch(`/projetos/${id}`));
  }

  async function handleSolicitarAlteracoes(mensagem, arquivos) {
    await apiFetch(`/projetos/${id}/solicitacoes`, { method: "POST", body: formulario(mensagem, arquivos) });
    setModalSolicitar(false);
    avisar("Alterações solicitadas. A equipe do projeto foi avisada.");
    await atualizarProjetoEHistorico();
  }

  async function handleReenviar(mensagem, arquivos) {
    await apiFetch(`/projetos/${id}/reenvio`, { method: "POST", body: formulario(mensagem, arquivos) });
    setModalReenviar(false);
    avisar("Projeto submetido novamente. Os gerentes foram avisados.");
    await atualizarProjetoEHistorico();
  }

  useEffect(() => {
    if (location.state?.projetoEditado) {
      setModalEdicaoAberto(true);
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, location.pathname, navigate]);


  


  async function handleAprovar() {
    if (processando) return;
    setProcessando(true);
    try {
      await apiFetch(`/projetos/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "aprovado" }),
      });
      setProjeto((prev) => ({ ...prev, status: "aprovado" }));
      avisar("Projeto aprovado.");
    } catch (err) {
      console.error("Erro ao aprovar projeto:", err);
      avisar("Não foi possível aprovar o projeto. Tente novamente.", "erro");
    } finally {
      setProcessando(false);
    }
  }

  const [perguntarArquivar, setPerguntarArquivar] = useState(false);

  async function handleArquivar(motivo) {
    setPerguntarArquivar(false);
    if (processando) return;
    setProcessando(true);
    try {
      await apiFetch(`/projetos/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "arquivado", motivo_arquivamento: motivo }),
      });
      setProjeto((prev) => ({ ...prev, status: "arquivado" }));
      avisar("Projeto arquivado.");
    } catch (err) {
      console.error("Erro ao arquivar projeto:", err);
      avisar("Não foi possível arquivar o projeto. Tente novamente.", "erro");
    } finally {
      setProcessando(false);
    }
  }

  async function handleExcluir() {
    if (excluindo) return;
    setExcluindo(true);
    try {
      await apiFetch(`/projetos/${id}`, { method: "DELETE" });
      navigate("/projetos", { state: { projetoExcluido: true } });
    } catch (err) {
      console.error("Erro ao excluir projeto:", err);
      avisar("Não foi possível excluir o projeto. Tente novamente.", "erro");
      setExcluindo(false);
      setModalExclusaoAberto(false);
    }
  }

  useEffect(() => {
    async function carregar() {
      setCarregando(true);
      setErro(null);
      try {
        const dadosProjeto = await apiFetch(`/projetos/${id}`);
        setProjeto(dadosProjeto);

        if (dadosProjeto.edital_id) {
          const edital = await apiFetch(`/editais/${dadosProjeto.edital_id}`);
          setEdital(edital);
        }

        const [membrosData, arquivosData] = await Promise.all([
          apiFetch(`/projetos/${id}/membros`),
          dadosProjeto.pode_ver_anexos ? apiFetch(`/projetos/${id}/arquivos`) : Promise.resolve([]),
        ]);
        setMembros(membrosData || []);
        setArquivos(arquivosData || []);
      } catch (err) {
        console.error("Erro ao carregar projeto:", err);
        setErro("Não foi possível carregar os dados do projeto.");
      } finally {
        setCarregando(false);
      }
    }

    carregar();
  }, [id]);

  useTitulo(projeto?.nome || "Projeto");
  // datas da coluna DATE lidas como texto (sem Date, que poderia voltar um dia pelo fuso)
  const inicio = partesData(projeto?.previsao_inicio);
  const termino = partesData(projeto?.previsao_termino);
  const repasse = projeto?.repasse_recurso
    ? `Repasse ${labelRepasse(projeto.repasse_recurso).replace(/^Para /, "para ")}`
    : null;
  const duracao = duracaoPrevista(projeto?.previsao_inicio, projeto?.previsao_termino);
  const podeDecidir = isGerente && projeto && projeto.status !== "arquivado";
  const podeEditar = Boolean(projeto?.pode_editar);
  const podeVerAnexos = Boolean(projeto?.pode_ver_anexos);
  const aguardandoAlteracoes = projeto?.status === "alteracoes_solicitadas";

  return (
    <>
      <LayoutPagina cabecalho={<Header modo="voltar" voltarPara="/projetos" faixa />}>

        {carregando ? (
          <EsqueletoPagina secoes={4} />
        ) : erro ? (
          <p className="mt-10 text-center text-red-600">{erro}</p>
        ) : !projeto ? (
          <p className="mt-10 text-center text-gray-500">Projeto não encontrado.</p>
        ) : (
          <>
            {/* Cabeçalho do projeto: situação, nome e ações */}
            <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between lg:gap-8">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <SeloStatusProjeto status={projeto.status} tamanho="md" />
                  <PrazoAvaliacao projeto={projeto} />
                </div>
                <h1 className="mt-3 max-w-4xl text-2xl font-bold leading-snug tracking-tight text-texto sm:text-3xl">
                  {projeto.nome}
                </h1>
                <p className="mt-2 text-sm text-gray-600">
                  Submetido por{" "}
                  {projeto.solicitante_id ? (
                    <Link to={`/perfil/${projeto.solicitante_id}`} className="font-semibold text-texto hover:text-primaria">
                      {projeto.solicitante_nome || "—"}
                    </Link>
                  ) : (
                    <span className="font-semibold text-texto">{projeto.solicitante_nome || "—"}</span>
                  )}
                  {projeto.criado_em && <> em {formatarDataBR(projeto.criado_em)}</>}
                </p>
              </div>
              {podeEditar && (
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button type="button" onClick={() => navigate(`/projetos/${id}/editar`)} className={BOTAO.neutro}>
                    <PencilSquareIcon className="h-4 w-4" />
                    Editar projeto
                  </button>
                  {projeto.pode_excluir && (
                    <button type="button" onClick={() => setModalExclusaoAberto(true)} className={BOTAO.perigo}>
                      <TrashIcon className="h-4 w-4" />
                      Excluir
                    </button>
                  )}
                </div>
              )}
            </header>

            {/* Alterações solicitadas: a equipe edita e submete de novo */}
            {projeto.pode_reenviar && (
              <div className="mt-6 flex flex-col gap-4 rounded-xl border border-sky-300 bg-sky-50 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <ExclamationCircleIcon className="h-6 w-6 shrink-0 text-sky-600" aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-sky-950">Um gerente solicitou alterações neste projeto</p>
                    <p className="mt-0.5 text-sm text-sky-900">
                      Veja o pedido no histórico, edite o projeto e submeta novamente para uma nova avaliação.
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button type="button" onClick={() => navigate(`/projetos/${id}/editar`)} className={BOTAO.neutro}>
                    <PencilSquareIcon className="h-4 w-4" />
                    Editar projeto
                  </button>
                  <button type="button" onClick={() => setModalReenviar(true)} className={BOTAO.primario}>
                    <PaperAirplaneIcon className="h-4 w-4" />
                    Submeter novamente
                  </button>
                </div>
              </div>
            )}

            {/* Números do projeto em uma faixa única */}
            <dl className="mt-6 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-borda bg-borda sm:grid-cols-2 xl:grid-cols-4">
              <Numero rotulo="Valor total" apoio={repasse} destaque>
                {projeto.valor != null ? formatarMoeda(projeto.valor) : <Vazio />}
              </Numero>
              <Numero rotulo="Início previsto" apoio={inicio?.ano}>
                {inicio ? inicio.diaMes : <Vazio />}
              </Numero>
              <Numero rotulo="Término previsto" apoio={termino?.ano}>
                {termino ? termino.diaMes : <Vazio />}
              </Numero>
              <Numero rotulo="Duração prevista" apoio={duracao?.texto}>
                {duracao ? (
                  <>
                    {duracao.meses}
                    <span className="ml-2 font-corpo text-base font-medium text-gray-500">
                      {duracao.meses === 1 ? "mês" : "meses"}
                    </span>
                  </>
                ) : (
                  <Vazio />
                )}
              </Numero>
            </dl>

            {/* linha separando os números do conteúdo do projeto */}
            <hr className="mt-8 border-borda" />

            {/* Conteúdo à esquerda; edital, equipe e arquivos na coluna lateral */}
            <div className="mt-8 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
              <div className="min-w-0">
                {projeto.descricao && (
                  <Secao titulo="Escopo" Icone={IconeEscopo} className="mt-0!">
                    <p className="whitespace-pre-line text-sm leading-relaxed text-gray-600">{projeto.descricao}</p>
                  </Secao>
                )}

                <Secao titulo="Informações do projeto" Icone={IconeInformacoes} className={projeto.descricao ? "" : "mt-0!"}>
                  <dl className="space-y-5">
                    <div>
                      <dt className="text-sm font-semibold text-texto">Coordenador</dt>
                      <dd className="mt-1 text-sm text-gray-600">{projeto.coordenador || "Não informado"}</dd>
                    </div>
                    <div>
                      <dt className="text-sm font-semibold text-texto">Áreas de interesse</dt>
                      <dd className="mt-2 flex flex-wrap gap-2">
                        {projeto.areas_interesse?.length > 0 ? (
                          projeto.areas_interesse.map((a) => <CategoriaTag key={a}>{a}</CategoriaTag>)
                        ) : (
                          <span className="text-sm text-gray-600">Nenhuma informada</span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm font-semibold text-texto">Objetivos de desenvolvimento sustentável</dt>
                      <dd className="mt-2 flex flex-wrap gap-2">
                        {projeto.ods?.length > 0 ? (
                          projeto.ods.map((n) => <CategoriaTag key={n}>{labelOds(n)}</CategoriaTag>)
                        ) : (
                          <span className="text-sm text-gray-600">Nenhum informado</span>
                        )}
                      </dd>
                    </div>
                  </dl>
                </Secao>

              <SecaoHistorico
                historico={historico}
                carregando={carregandoHistorico}
                usuarioLogadoId={usuarioLocal.id}
                projetoId={id}
                aguardandoAlteracoes={aguardandoAlteracoes}
                verMensagens={podeVerAnexos}
              />
              </div>

              <aside className="space-y-6">
                {edital && (
                  <Secao titulo="Edital" Icone={DocumentTextIcon} className="mt-0!">
                    <Link
                      to={`/editais/${edital.id}`}
                      className="group block rounded-lg border border-borda bg-white p-4 transition hover:border-primaria"
                    >
                      <IdentificacaoEdital edital={edital} linhas={3} />
                      <span className="mt-3 flex items-center gap-1 text-xs font-semibold text-primaria group-hover:underline">
                        Ver o edital
                        <ChevronRightIcon className="h-3.5 w-3.5" />
                      </span>
                    </Link>
                  </Secao>
                )}

                <Secao
                  titulo="Equipe"
                  Icone={IconeEquipe}
                  className="mt-0!"
                  acao={<span className="text-sm text-gray-500">{membros.length}</span>}
                >
                  {membros.length === 0 ? (
                    <p className="text-sm text-gray-500">Nenhum integrante cadastrado.</p>
                  ) : (
                    <ul className="space-y-2">
                      {membros.map((m) => (
                        <li key={m.id}>
                          <Link
                            to={m.usuario_id === usuarioLocal.id ? "/perfil" : `/perfil/${m.usuario_id}`}
                            className="flex items-center gap-3 rounded-lg border border-borda bg-white px-3 py-2 text-sm text-texto transition hover:border-primaria"
                          >
                            <FotoMembro usuarioId={m.usuario_id} nome={m.nome} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold">{m.nome}</span>
                              {m.eh_solicitante ? (
                                <span className="block text-xs text-gray-500">Solicitante</span>
                              ) : m.cargo === CARGO_EXTERNO ? (
                                <span className="block truncate text-xs text-gray-500">
                                  Pesquisador externo{m.instituicao && ` · ${m.instituicao}`}
                                </span>
                              ) : null}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </Secao>

                <Secao
                  titulo="Arquivos"
                  Icone={IconeArquivos}
                  className="mt-0!"
                  acao={podeVerAnexos && arquivos.length > 0 && <span className="text-sm text-gray-500">{arquivos.length}</span>}
                >
                  {!podeVerAnexos ? (
                    <p className="text-sm text-gray-500">Disponíveis só para a equipe do projeto e os gerentes.</p>
                  ) : arquivos.length === 0 ? (
                    <p className="text-sm text-gray-500">Nenhum arquivo enviado.</p>
                  ) : (
                    <ul className="space-y-2">
                      {arquivos.map((a) => (
                        <li key={a.id}>
                          <button
                            type="button"
                            onClick={() =>
                              baixarArquivo(`/projetos/${id}/arquivos/${a.id}/download`, a.nome_arquivo).catch((err) =>
                                avisar(err.message || "Não foi possível baixar o arquivo.", "erro")
                              )
                            }
                            className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-borda bg-white px-3 py-2 text-left text-sm text-texto transition hover:border-primaria"
                          >
                            <PaperClipIcon className="h-4 w-4 shrink-0 text-icone" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold">{a.nome_arquivo}</span>
                              <span className="block text-xs text-gray-500">{formatarTamanho(a.tamanho_bytes)}</span>
                            </span>
                            <ArrowDownTrayIcon className="h-4 w-4 shrink-0 text-icone" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Secao>
              </aside>
            </div>

            {podeDecidir && (
              <div className="rodape-fixo sticky bottom-0 rounded-b-xl z-20 -mx-5 mt-8 border-t border-borda bg-white px-5 py-4 sm:-mx-8 sm:px-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-gray-600">
                    {aguardandoAlteracoes ? "Aguardando a equipe fazer as alterações solicitadas" : "Avaliação do gerente"}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => setPerguntarArquivar(true)} disabled={processando} className={BOTAO.perigo}>
                      <ArchiveBoxIcon className="h-4 w-4" />
                      {processando ? "Salvando..." : "Arquivar"}
                    </button>
                    {projeto.pode_solicitar_alteracoes && (
                      <button type="button" onClick={() => setModalSolicitar(true)} disabled={processando} className={BOTAO.secundario}>
                        <PencilSquareIcon className="h-4 w-4" />
                        Solicitar alterações
                      </button>
                    )}
                    {projeto.status === "pendente" && (
                      <button type="button" onClick={handleAprovar} disabled={processando} className={BOTAO.primario}>
                        <CheckCircleIcon className="h-4 w-4" />
                        {processando ? "Salvando..." : "Aprovar"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
        <MotivoModal
          aberto={perguntarArquivar}
          titulo="Arquivar projeto?"
          mensagem="O projeto sai da avaliação e vai para Arquivados."
          motivos={MOTIVOS_ARQUIVAMENTO_PROJETO}
          textoConfirmar="Arquivar"
          aoConfirmar={handleArquivar}
          aoFechar={() => setPerguntarArquivar(false)}
        />
      </LayoutPagina>

      <ConfirmacaoModal
        aberto={modalEdicaoAberto}
        titulo="Projeto editado!"
        mensagem={
          aguardandoAlteracoes && projeto?.pode_reenviar
            ? "As alterações foram salvas. Quando terminar, clique em \"Submeter novamente\" para enviar o projeto para avaliação."
            : "As alterações foram salvas com sucesso!"
        }
        aoFechar={() => setModalEdicaoAberto(false)}
      />

      <MensagemAnexosModal
        aberto={modalSolicitar}
        titulo="Solicitar alterações"
        descricao="A equipe do projeto recebe o pedido, edita o projeto e o submete de novo. Só a equipe e os gerentes veem esta mensagem."
        rotulo="O que precisa ser alterado"
        placeholder="Descreva as alterações necessárias..."
        obrigatoria
        textoConfirmar="Solicitar alterações"
        aoFechar={() => setModalSolicitar(false)}
        aoEnviar={handleSolicitarAlteracoes}
      />

      <MensagemAnexosModal
        aberto={modalReenviar}
        titulo="Submeter novamente"
        descricao="O projeto volta para a avaliação dos gerentes, com um novo prazo de 2 dias."
        rotulo="Mensagem para o gerente"
        placeholder="Conte o que foi alterado..."
        textoConfirmar="Submeter novamente"
        aoFechar={() => setModalReenviar(false)}
        aoEnviar={handleReenviar}
      />

      <PerguntaModal
        aberto={modalExclusaoAberto}
        tipo="confirmacao"
        titulo="Excluir projeto?"
        mensagem="Essa ação não pode ser desfeita. Todos os dados do projeto, incluindo membros e arquivos, serão removidos permanentemente."
        aoFechar={() => setModalExclusaoAberto(false)}
        aoConfirmar={handleExcluir}
        textoConfirmar={excluindo ? "Excluindo..." : "Excluir"}
      />

    </>
  );
}
