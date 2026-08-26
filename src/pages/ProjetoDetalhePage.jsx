import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import { apiFetch, API_URL } from "../api/client.js";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import ConfirmacaoModal from "../components/ConfirmacaoModal.jsx";
import { UserCircleIcon, FolderIcon, UserIcon, PaperClipIcon, CurrencyDollarIcon, CalendarDaysIcon, PencilSquareIcon, TrashIcon } from "@heroicons/react/24/solid";
import PerguntaModal from "../components/PerguntaModal.jsx";
import SecaoHistorico from "../components/SecaoHistorico.jsx";

function formatarTamanho(bytes) {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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


  

  const STATUS_ESTILO = {
    aprovado: "border-green-200 bg-green-50 text-green-800",
    pendente: "border-amber-200 bg-amber-50 text-amber-800",
    arquivado: "border-gray-200 bg-gray-50 text-gray-600",
  };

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
    } catch (err) {
      console.error("Erro ao aprovar projeto:", err);
      alert("Não foi possível aprovar o projeto. Tente novamente.");
    } finally {
      setProcessando(false);
    }
  }

  async function handleArquivar() {
    if (processando) return;
    setProcessando(true);
    try {
      await apiFetch(`/projetos/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "arquivado" }),
      });
      setProjeto((prev) => ({ ...prev, status: "arquivado" }));
    } catch (err) {
      console.error("Erro ao arquivar projeto:", err);
      alert("Não foi possível arquivar o projeto. Tente novamente.");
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
      alert("Não foi possível excluir o projeto. Tente novamente.");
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

    return (
    <div className="flex h-screen overflow-hidden" style={{ background: "#fff" }}>
      <SideBar className="h-full flex-shrink-0" />
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 py-6 sm:px-8 sm:py-6">
        <Header modo="voltar"/>

        {carregando ? (
          <p className="mt-10 text-center text-gray-500">Carregando projeto...</p>
        ) : erro ? (
          <p className="mt-10 text-center text-red-500">{erro}</p>
        ) : !projeto ? (
          <p className="mt-10 text-center text-gray-500">Projeto não encontrado.</p>
        ) : (
          <>

            {tituloEdital && (
              <>
                <div className="flex items-center gap-4 mt-4 mb-8">
                  <p className="text-4xl font-bold tracking-tight text-[#2C382D] max-w-2xl line-clamp-2">N° {codigoEdital}</p>
                  <div className="hidden w-px self-stretch bg-[#CCCCCC] md:mx md:block" />
                  <p className="text-sm text-gray-600 max-w-2xl line-clamp-2">{tituloEdital}</p>
                </div>
                <div className="mt-8 border-t border-borda" />
              </>
            )}

            <div className="mt-8 flex items-center justify-between">
              <h2 className="text-3xl font-bold tracking-tight text-[#2C382D]">{projeto.nome}</h2>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/projetos/${id}/editar`)}
                  className="flex items-center gap-1.5 rounded-md border border-borda bg-white px-3 py-2 text-sm font-semibold text-[#2C382D] transition cursor-pointer hover:bg-[#2C382D]/10"
                >
                  <PencilSquareIcon className="h-4 w-4" />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => setModalExclusaoAberto(true)}
                  className="flex items-center gap-1.5 rounded-md border border-borda bg-white px-3 py-2 text-sm font-semibold text-[#c43114] transition cursor-pointer hover:bg-[#c43114]/10"
                >
                  <TrashIcon className="h-4 w-4" />
                  Excluir
                </button>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-8">

              {projeto.descricao && (
                <div>
                  <p className="text-sm max-w-5xl -mt-2 text-gray-600 text-justify">{projeto.descricao}</p>
                </div>
              )}

              <span
                className={`rounded-md border max-w-20 text-center -mt-4 px-2.5 py-1 text-xs font-semibold capitalize ${
                  STATUS_ESTILO[projeto.status] ?? "border-gray-200 bg-gray-50 text-gray-600"
                }`}
              >
                {projeto.status}
              </span>

              <div className="flex flex-col sm:flex-row gap-4">
                <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2">
                  {projeto.coordenador && (
                    <div className="flex items-center rounded-md border border-borda bg-cinza px-2 py-5">
                      <UserIcon className="mx-6 h-8 w-8 text-[#B1B1B1]" />
                      <div>
                        <p className="text-sm text-gray-500">Coordenador</p>
                        <p className="-mt-1 text-xl font-bold text-[#313B31]">{projeto.coordenador}</p>
                      </div>
                    </div>
                  )}

                  {projeto.valor && (
                    <div className="flex items-center rounded-md border border-borda bg-cinza px-2 py-5">
                      <CurrencyDollarIcon className="mx-6 h-9 w-9 text-[#B1B1B1]" />
                      <div>
                        <p className="text-sm text-gray-500">Valor</p>
                        <p className="-mt-1 text-xl font-bold text-[#313B31]">R$ {projeto.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2">
                  {projeto.previsao_inicio && (
                    <div className="flex items-center rounded-md border border-borda bg-cinza px-2 py-5">
                      <CalendarDaysIcon className="mx-6 h-8 w-8 text-[#B1B1B1]" />
                      <div>
                        <p className="text-sm text-gray-500">Previsão de Início</p>
                        <p className="-mt-1 text-xl font-bold text-[#313B31]">{formatarDataBR(projeto.previsao_inicio)}</p>
                      </div>
                    </div>
                  )}

                  {projeto.previsao_termino && (
                    <div className="flex items-center rounded-md border border-borda bg-cinza px-2 py-5">
                      <CalendarDaysIcon className="mx-6 h-8 w-8 text-[#B1B1B1]" />
                      <div>
                        <p className="text-sm text-gray-500">Previsão de Término</p>
                        <p className="-mt-1 text-xl font-bold text-[#313B31]">{formatarDataBR(projeto.previsao_termino)}</p>
                      </div>
                    </div>
                  )}
                </div>

              </div>

              <div className="flex flex-col gap-4 border-t border-borda pt-6 md:flex-row md:gap-8">

                <div className="flex-1">
                  <p className="text-sm font-semibold text-[#2C382D]">Equipe executora</p>
                  {membros.length === 0 ? (
                      <p className="mt-2 text-xs text-gray-400">Nenhum integrante cadastrado.</p>
                  ) : (
                      <ul className="mt-2 space-y-2">
                        {membros.map((m) => (
                            <li key={m.id}>
                                <Link
                                    to={m.usuario_id === usuarioLocal.id ? "/perfil" : `/perfil/${m.usuario_id}`}
                                    className="flex items-center gap-2 rounded-md border border-borda bg-white px-3 py-2 text-sm text-[#2C382D] transition hover:border-[#348953] hover:bg-[#348953]/5"
                                >
                                    <span className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E3E6EA]">
                                        <img
                                            src={`${API_URL}/usuarios/${m.usuario_id}/foto`}
                                            alt={m.nome}
                                            className="h-full w-full object-cover"
                                            onError={(e) => {
                                                e.currentTarget.style.display = "none";
                                                e.currentTarget.nextSibling.style.display = "flex";
                                            }}
                                        />
                                        <UserIcon className="hidden h-3.5 w-3.5 text-[#B1B1B1]" />
                                    </span>
                                    {m.nome}
                                </Link>
                            </li>
                        ))}
                    </ul>
                  )}
              </div>

                <div className="hidden w-px self-stretch bg-[#CCCCCC] md:mx md:block" />

                <div className="flex-1">
                  <p className="text-sm font-semibold text-[#2C382D]">Arquivos</p>
                  {arquivos.length === 0 ? (
                    <p className="mt-2 text-xs text-gray-400">Nenhum arquivo enviado.</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {arquivos.map((a) => {
                        const url = `${API_URL}/projetos/${id}/arquivos/${a.id}/download`;
                        
                        return (
                          <li key={a.id}>
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2 rounded-md border border-borda bg-white px-3 py-2 text-sm text-[#2C382D] hover:border-[#348953] hover:shadow-sm hover:cursor-pointer"
                            >
                              <PaperClipIcon className="h-4 w-4 shrink-0 text-[#B1B1B1]" />
                              <span className="truncate flex-1">{a.nome_arquivo}</span>
                              <span className="shrink-0 text-xs text-gray-400">
                                {formatarTamanho(a.tamanho_bytes)}
                              </span>
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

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
              
              <div className="flex items-center justify-between gap-2 border-t border-borda pt-6">
                <span className="text-sm text-gray-700">
                  Solicitante: <span className="font-semibold text-[#2C382D]">{projeto.solicitante_nome || "—"}</span>
                </span>

                {isGerente && (
                  <div className="flex items-center gap-2">
                    {projeto.status !== "arquivado" && (
                      <button
                        type="button"
                        onClick={handleArquivar}
                        disabled={processando}
                        className="rounded-md border border-borda bg-white px-4 py-2 text-sm font-semibold text-[#c43114] hover:bg-[#c43114]/10 disabled:opacity-50"
                      >
                        {processando ? "Arquivando..." : "Arquivar"}
                      </button>
                    )}
                    {projeto.status === "pendente" && (
                      <button
                        type="button"
                        onClick={handleAprovar}
                        disabled={processando}
                        className="rounded-md bg-[#348953] px-4 py-2 text-sm font-semibold text-white hover:bg-[#2c7546] disabled:opacity-50"
                      >
                        {processando ? "Aprovando..." : "Aprovar"}
                      </button>
                    )}
                  </div>
                )}
              </div>


            </div>
          </>
        )}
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
