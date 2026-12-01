import { avisar } from "../components/Avisos.jsx";
import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import { apiFetch, API_URL } from "../api/client.js";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import ConfirmacaoModal from "../components/ConfirmacaoModal.jsx";
import { UserIcon, PaperClipIcon, CurrencyDollarIcon, CalendarDaysIcon, PencilSquareIcon, TrashIcon, BuildingLibraryIcon, ChevronRightIcon } from "@heroicons/react/24/solid";
import { CheckCircleIcon, ArchiveBoxIcon } from "@heroicons/react/24/outline";
import useTitulo from "../hooks/useTitulo.js";
import Secao, { CabecalhoPagina, BOTAO } from "../components/Secao.jsx";
import IdentificacaoEdital from "../components/IdentificacaoEdital.jsx";
import { CategoriaTag } from "../components/EditalCard.jsx";
import { EsqueletoPagina } from "../components/Esqueleto.jsx";
import PerguntaModal from "../components/PerguntaModal.jsx";
import MotivoModal from "../components/MotivoModal.jsx";
import { MOTIVOS_ARQUIVAMENTO_PROJETO } from "../constants/motivos.js";
import SecaoHistorico from "../components/SecaoHistorico.jsx";
import PrazoAvaliacao from "../components/PrazoAvaliacao.jsx";
import { SeloStatusProjeto } from "../components/Selo.jsx";
import { labelRepasse, labelOds } from "../constants/projeto.js";

function formatarTamanho(bytes) {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Bloco "rótulo + valor" usado no resumo do projeto.
function Info({ Icone, rotulo, children }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-borda bg-white px-4 py-3">
      <Icone className="h-6 w-6 shrink-0 text-icone" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-xs text-gray-500">{rotulo}</p>
        <p className="truncate text-base font-bold text-texto">{children}</p>
      </div>
    </div>
  );
}

function formatarDataBR(dataISO) {
  return new Date(dataISO).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
  });
}

export default function ProjetoDetalhePage() {
  const navigate = useNavigate();

  const { id } = useParams();
  const usuarioLocal = JSON.parse(localStorage.getItem("usuario") || "{}");

  const [processando, setProcessando] = useState(false);

  const [projeto, setProjeto] = useState(null);
  const [edital, setEdital] = useState(null);
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);

  const location = useLocation();

  const [codigoEdital, setCodigoEdital] = useState("");
  const [tituloEdital, setTituloEdital] = useState("");
  const [membros, setMembros] = useState([]);
  const [arquivos, setArquivos] = useState([]);

  const [modalEdicaoAberto, setModalEdicaoAberto] = useState(false);
  const [modal, setModal] = useState(null);

  const [modalExclusaoAberto, setModalExclusaoAberto] = useState(false);
  const [excluindo, setExcluindo] = useState(false);

  const [historico, setHistorico] = useState([]);
  const [carregandoHistorico, setCarregandoHistorico] = useState(true);

  const usuario = useMemo(
    () => JSON.parse(localStorage.getItem("usuario") || "{}"),
    []
  );

  const isGerente = usuario?.cargo === "GERENTE";

  const ehCriadorDoProjeto = projeto?.solicitante_id === usuarioLocal.id;
  const podeComentar = isGerente || membros.some((m) => m.usuario_id === usuarioLocal.id);
  const podeResponder = ehCriadorDoProjeto || isGerente;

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
  }, [id]);

  async function handleComentar(mensagem, arquivo) {
    const formData = new FormData();
    formData.append("usuario_id", usuarioLocal.id);
    formData.append("mensagem", mensagem);
    if (arquivo) formData.append("arquivo", arquivo);

    const resposta = await fetch(`${API_URL}/projetos/${id}/comentarios`, {
      method: "POST",
      body: formData,
    });
    if (!resposta.ok) throw new Error("Falha ao enviar comentário");
    const novo = await resposta.json();

    setHistorico((prev) => [
      ...prev,
      {
        id: novo.id,
        projeto_id: Number(id),
        tipo: "comentario",
        usuario_id: usuarioLocal.id,
        usuario_nome: usuarioLocal.nome,
        usuario_cargo: usuarioLocal.cargo,
        mensagem,
        anexo_nome: novo.anexo_nome,
        anexo_tamanho: novo.anexo_tamanho,
        criado_em: novo.criado_em,
      },
    ]);
  }

  async function handleResponder(comentarioId, mensagem, arquivo) {
    const formData = new FormData();
    formData.append("usuario_id", usuarioLocal.id);
    formData.append("mensagem", mensagem);
    if (arquivo) formData.append("arquivo", arquivo);

    const resposta = await fetch(`${API_URL}/projetos/${id}/comentarios/${comentarioId}/resposta`, {
      method: "POST",
      body: formData,
    });
    if (!resposta.ok) throw new Error("Falha ao enviar resposta");
    const nova = await resposta.json();

    setHistorico((prev) => [
      ...prev,
      {
        id: nova.id,
        projeto_id: Number(id),
        tipo: "resposta",
        resposta_a_id: comentarioId,
        usuario_id: usuarioLocal.id,
        usuario_nome: usuarioLocal.nome,
        usuario_cargo: usuarioLocal.cargo,
        mensagem,
        anexo_nome: nova.anexo_nome,
        anexo_tamanho: nova.anexo_tamanho,
        criado_em: nova.criado_em,
      },
    ]);
  }

  async function handleExcluirItemHistorico(itemId) {
    await apiFetch(`/projetos/${id}/historico/${itemId}?usuario_id=${usuarioLocal.id}`, {
      method: "DELETE",
    });
    setHistorico((prev) =>
      prev.filter((h) => h.id !== itemId && h.resposta_a_id !== itemId)
    );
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
        body: JSON.stringify({ status: "aprovado", usuario_id: usuarioLocal.id }),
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
        body: JSON.stringify({ status: "arquivado", motivo_arquivamento: motivo, usuario_id: usuarioLocal.id }),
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
      navigate("/projetos-pendentes", { state: { projetoExcluido: true } });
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
        setNomeUsuario(dadosProjeto.nome_usuario || "—");

        if (dadosProjeto.edital_id) {
          const edital = await apiFetch(`/editais/${dadosProjeto.edital_id}`);
          setEdital(edital);
          setTituloEdital(edital?.titulo || "—");
          setCodigoEdital(edital?.codigo || "—");
        }

        const [membrosData, arquivosData] = await Promise.all([
          apiFetch(`/projetos/${id}/membros`),
          apiFetch(`/projetos/${id}/arquivos`),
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
  const podeDecidir = isGerente && projeto && projeto.status !== "arquivado";

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "#fff" }}>
      <SideBar className="h-full flex-shrink-0" />
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 pt-6 pb-6 sm:px-8 has-[.rodape-fixo]:pb-0">
        <Header modo="voltar" voltarPara="/projetos-pendentes" />

        {carregando ? (
          <EsqueletoPagina secoes={4} />
        ) : erro ? (
          <p className="mt-10 text-center text-red-600">{erro}</p>
        ) : !projeto ? (
          <p className="mt-10 text-center text-gray-500">Projeto não encontrado.</p>
        ) : (
          <>
            <IdentificacaoEdital edital={edital} variante="pagina" className="mb-6" />

            <CabecalhoPagina
              titulo={projeto.nome}
              acoes={
                <>
                  <button type="button" onClick={() => navigate(`/projetos/${id}/editar`)} className={BOTAO.neutro}>
                    <PencilSquareIcon className="h-4 w-4" />
                    Editar
                  </button>
                  <button type="button" onClick={() => setModalExclusaoAberto(true)} className={BOTAO.perigo}>
                    <TrashIcon className="h-4 w-4" />
                    Excluir
                  </button>
                </>
              }
            >
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <SeloStatusProjeto status={projeto.status} tamanho="md" />
                <PrazoAvaliacao projeto={projeto} detalhado />
              </div>
              <p className="mt-3 text-sm text-gray-600">
                Submetido por <span className="font-semibold text-texto">{projeto.solicitante_nome || "—"}</span>
                {projeto.criado_em && <> em {formatarDataBR(projeto.criado_em)}</>}
              </p>
            </CabecalhoPagina>

            <Secao titulo="Resumo">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <Info Icone={UserIcon} rotulo="Coordenador">{projeto.coordenador || "—"}</Info>
                <Info Icone={CurrencyDollarIcon} rotulo="Valor total">
                  {projeto.valor != null
                    ? `R$ ${Number(projeto.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : "Não informado"}
                </Info>
                <Info Icone={BuildingLibraryIcon} rotulo="Repasse de recurso">
                  {projeto.repasse_recurso ? labelRepasse(projeto.repasse_recurso) : "Não informado"}
                </Info>
                <Info Icone={CalendarDaysIcon} rotulo="Previsão de início">
                  {projeto.previsao_inicio ? formatarDataBR(projeto.previsao_inicio) : "Não informada"}
                </Info>
                <Info Icone={CalendarDaysIcon} rotulo="Previsão de término">
                  {projeto.previsao_termino ? formatarDataBR(projeto.previsao_termino) : "Não informada"}
                </Info>
              </div>
            </Secao>

            {projeto.descricao && (
              <Secao titulo="Escopo">
                <p className="max-w-5xl whitespace-pre-line text-sm leading-relaxed text-gray-600">{projeto.descricao}</p>
              </Secao>
            )}

            {(projeto.ods?.length > 0 || projeto.areas_interesse?.length > 0) && (
              <Secao titulo="Classificação">
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  {projeto.ods?.length > 0 && (
                    <div>
                      <p className="text-sm font-semibold text-texto">Objetivos de desenvolvimento sustentável</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {projeto.ods.map((n) => (
                          <CategoriaTag key={n}>{labelOds(n)}</CategoriaTag>
                        ))}
                      </div>
                    </div>
                  )}
                  {projeto.areas_interesse?.length > 0 && (
                    <div>
                      <p className="text-sm font-semibold text-texto">Áreas de interesse</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {projeto.areas_interesse.map((a) => (
                          <CategoriaTag key={a}>{a}</CategoriaTag>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </Secao>
            )}

            <div className="grid grid-cols-1 gap-x-6 xl:grid-cols-2">
              <Secao titulo="Equipe executora">
                {membros.length === 0 ? (
                  <p className="text-sm text-gray-500">Nenhum integrante cadastrado.</p>
                ) : (
                  <ul className="space-y-2">
                    {membros.map((m) => (
                      <li key={m.id}>
                        <Link
                          to={m.usuario_id === usuarioLocal.id ? "/perfil" : `/perfil/${m.usuario_id}`}
                          className="flex items-center gap-2 rounded-lg border border-borda bg-white px-3 py-2 text-sm text-texto transition hover:border-primaria"
                        >
                          <span className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-avatar">
                            <img
                              src={`${API_URL}/usuarios/${m.usuario_id}/foto`}
                              alt={m.nome}
                              className="bg-primaria-fundo h-full w-full object-cover"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                                e.currentTarget.nextSibling.style.display = "flex";
                              }}
                            />
                            <UserIcon className="hidden h-3.5 w-3.5 text-icone" />
                          </span>
                          <span className="flex-1 truncate">{m.nome}</span>
                          <ChevronRightIcon className="h-4 w-4 text-icone" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Secao>

              <Secao titulo="Arquivos">
                {arquivos.length === 0 ? (
                  <p className="text-sm text-gray-500">Nenhum arquivo enviado.</p>
                ) : (
                  <ul className="space-y-2">
                    {arquivos.map((a) => (
                      <li key={a.id}>
                        <a
                          href={`${API_URL}/projetos/${id}/arquivos/${a.id}/download`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2 rounded-lg border border-borda bg-white px-3 py-2 text-sm text-texto transition hover:border-primaria"
                        >
                          <PaperClipIcon className="h-4 w-4 shrink-0 text-icone" />
                          <span className="flex-1 truncate">{a.nome_arquivo}</span>
                          <span className="shrink-0 text-xs text-gray-500">{formatarTamanho(a.tamanho_bytes)}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </Secao>
            </div>

            <SecaoHistorico
              historico={historico}
              carregando={carregandoHistorico}
              podeComentar={podeComentar}
              ehCriador={podeResponder}
              isGerente={isGerente}
              usuarioLogadoId={usuarioLocal.id}
              projetoId={id}
              autorProjetoId={projeto?.solicitante_id}
              onComentar={handleComentar}
              onResponder={handleResponder}
              onExcluir={handleExcluirItemHistorico}
            />

            {podeDecidir && (
              <div className="rodape-fixo sticky bottom-0 z-20 -mx-5 mt-8 border-t border-borda bg-white px-5 py-4 sm:-mx-8 sm:px-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-gray-600">Avaliação do gerente</p>
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => setPerguntarArquivar(true)} disabled={processando} className={BOTAO.perigo}>
                      <ArchiveBoxIcon className="h-4 w-4" />
                      {processando ? "Salvando..." : "Arquivar"}
                    </button>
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
      </main>

      <ConfirmacaoModal
        aberto={modalEdicaoAberto}
        titulo="Projeto editado!"
        mensagem="As alterações foram salvas com sucesso!"
        aoFechar={() => setModalEdicaoAberto(false)}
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

    </div>
  );
}
