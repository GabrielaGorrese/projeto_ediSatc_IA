import { useState, useEffect, useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { apiFetch, API_URL, baixarArquivo, usuarioAtual } from "../api/client.js";
import { avisar } from "../components/Avisos.jsx";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import useTitulo from "../hooks/useTitulo.js";
import AvisoPrazoSubmissao from "../components/AvisoPrazoSubmissao.jsx";
import CategoriaTag from "../components/CategoriaTag.jsx";
import Secao, { CabecalhoPagina, BOTAO } from "../components/Secao.jsx";
import Selo, { SeloStatusProjeto } from "../components/Selo.jsx";
import { EsqueletoPagina, EsqueletoLista } from "../components/Esqueleto.jsx";
import { PaperClipIcon, ArrowTopRightOnSquareIcon, FolderPlusIcon, PencilSquareIcon } from "@heroicons/react/24/outline";
import { UserCircleIcon, ChevronRightIcon, FolderIcon } from "@heroicons/react/24/solid";

function FotoUsuario({ userId, nome }) {
  const [erro, setErro] = useState(false);

  if (!userId || erro) {
    return <UserCircleIcon className="h-6 w-6 text-icone" />;
  }

  return (
    <span className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-avatar">
      <img
        src={`${API_URL}/usuarios/${userId}/foto`}
        alt={nome}
        className="bg-primaria-fundo h-full w-full object-cover"
        onError={() => setErro(true)}
      />
    </span>
  );
}

const LABELS = {
  Abertura: "Abertura das submissões",
  Limite: "Limite para submissões",
  Resultado: "Divulgação de resultados",
};

function parsePrazos(resumo) {
  if (!resumo) return [];

  return resumo
    .split("|")
    .map((parte) => {
      const [chave, data] = parte.split(":").map((s) => s.trim());
      return {
        label: LABELS[chave] || chave,
        data,
      };
    })
    .filter((p) => p.label && p.data);
}

export default function EditalDetalhePage() {
  const { id } = useParams();
  const isGerente = useMemo(() => usuarioAtual().cargo === "GERENTE", []);
  const [edital, setEdital] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const [projetos, setProjetos] = useState([]);
  const [carregandoProjetos, setCarregandoProjetos] = useState(true);
  const [arquivos, setArquivos] = useState([]);

  useEffect(() => {
    // conta a visualização para os indicadores de engajamento do dashboard
    apiFetch(`/editais/${id}?visualizacao=true`)
      .then(setEdital)
      .catch((err) => setErro(err.message))
      .finally(() => setCarregando(false));
  }, [id]);

  // arquivos complementares anexados pelos gerentes na triagem (opcionais)
  useEffect(() => {
    apiFetch(`/editais/${id}/arquivos`)
      .then(setArquivos)
      .catch(() => setArquivos([]));
  }, [id]);

  // Busca todos os projetos e filtra os que pertencem a este edital
  // (mesma lógica de ProjetosPendentes.jsx, só que já filtrada por um único edital_id)
  useEffect(() => {
    setCarregandoProjetos(true);
    apiFetch("/projetos")
      .then(setProjetos)
      .catch((err) => console.error("Erro ao carregar projetos:", err))
      .finally(() => setCarregandoProjetos(false));
  }, []);

  const projetosDoEdital = useMemo(
    () => projetos.filter((p) => p.edital_id === Number(id)),
    [projetos, id]
  );

  const infos = edital
    ? [
        { titulo: "Objetivo principal", texto: edital.objetivo_principal },
        { titulo: "Área de atuação", texto: edital.area_atuacao },
        { titulo: "Custos", texto: edital.custos },
        { titulo: "Bolsas", texto: edital.bolsas },
        { titulo: "Elegibilidade", texto: edital.elegibilidade },
        { titulo: "Requisitos", texto: edital.requisitos },
        { titulo: "Motivos de desclassificação", texto: edital.desclassificacao },
        { titulo: "Processo de submissão", texto: edital.submissao },
        { titulo: "Outras informações", texto: edital.outras_informacoes_relevantes },
      ].filter((i) => i.texto)
    : [];

  const financiamento = edital?.financiamento || null;

  const prazos = edital?.resumo_prazos ? parsePrazos(edital.resumo_prazos) : [];

  useTitulo(edital ? (edital.codigo ? `Edital N° ${edital.codigo}` : edital.titulo) : "Edital");

  const submissoesAbertas = edital?.submissoes_abertas !== false;
  const perfis = Array.isArray(edital?.pesquisadores_necessarios) ? edital.pesquisadores_necessarios : [];

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "#fff" }}>
      <SideBar className="h-full flex-shrink-0" />
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 py-6 sm:px-8 sm:py-6">
        <Header modo="voltar" voltarPara="/editais-abertos" />

        {carregando && <EsqueletoPagina secoes={4} />}

        {erro && (
          <div className="mt-12 text-center">
            <p className="text-red-600">{erro}</p>
            <Link to="/editais-abertos" className="mt-4 inline-block text-sm font-semibold text-primaria hover:underline">
              Ver todos os editais
            </Link>
          </div>
        )}

        {edital && (
          <>
            <CabecalhoPagina
              antes={
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                  {edital.organizacao && <span className="font-semibold text-primaria">{edital.organizacao}</span>}
                  {edital.codigo && <Selo tom="neutro">N° {edital.codigo}</Selo>}
                </div>
              }
              titulo={edital.titulo}
              descricao={edital.resumo || edital.objetivo_principal}
            >
              <AvisoPrazoSubmissao edital={edital} detalhado className="mt-4 w-fit text-sm" />

              {Array.isArray(edital.tags) && edital.tags.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {edital.tags.map((tag) => (
                    <CategoriaTag key={tag}>{tag}</CategoriaTag>
                  ))}
                </div>
              )}

              <div className="mt-5 flex flex-wrap gap-3">
                {submissoesAbertas && (
                  <Link to={`/editais/${id}/cadastrar-projeto`} className={BOTAO.primario}>
                    <FolderPlusIcon className="h-4 w-4" />
                    Cadastrar projeto
                  </Link>
                )}
                {edital.edital_link && (
                  <a href={edital.edital_link} target="_blank" rel="noopener noreferrer" className={BOTAO.secundario}>
                    <ArrowTopRightOnSquareIcon className="h-4 w-4" />
                    Abrir o PDF do edital
                  </a>
                )}
                {edital.pagina_link && (
                  <a href={edital.pagina_link} target="_blank" rel="noopener noreferrer" className={BOTAO.neutro}>
                    <ArrowTopRightOnSquareIcon className="h-4 w-4" />
                    Página na agência
                  </a>
                )}
                {isGerente && (
                  <Link to={`/editais/${id}/editar`} className={BOTAO.neutro}>
                    <PencilSquareIcon className="h-4 w-4" />
                    Editar edital
                  </Link>
                )}
              </div>
            </CabecalhoPagina>

            {(prazos.length > 0 || financiamento) && (
              <Secao titulo="Prazos e financiamento">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {prazos.map((p) => (
                    <div key={p.label} className="rounded-lg border border-borda bg-white px-4 py-4">
                      <p className="text-xs text-gray-500">{p.label}</p>
                      <p className="mt-1 text-lg font-bold text-texto">{p.data}</p>
                    </div>
                  ))}
                  {financiamento && (
                    <div className="rounded-lg border border-borda bg-white px-4 py-4">
                      <p className="text-xs text-gray-500">Financiamento</p>
                      <p className="mt-1 text-lg font-bold text-texto">{financiamento}</p>
                    </div>
                  )}
                </div>
              </Secao>
            )}

            {infos.length > 0 && (
              <Secao titulo="Informações do edital" descricao="Resumo gerado por IA e revisado na triagem.">
                <dl className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
                  {infos.map((info) => (
                    <div key={info.titulo}>
                      <dt className="text-sm font-semibold text-texto">{info.titulo}</dt>
                      <dd className="mt-1 whitespace-pre-line text-sm leading-relaxed text-gray-600">{info.texto}</dd>
                    </div>
                  ))}
                </dl>
              </Secao>
            )}

            {perfis.length > 0 && (
              <Secao titulo="Perfis de pesquisadores necessários">
                <ul className="space-y-2">
                  {perfis.map((perfil) => (
                    <li key={perfil} className="flex gap-3">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primaria" />
                      <p className="text-sm leading-relaxed text-gray-600">{perfil}</p>
                    </li>
                  ))}
                </ul>
              </Secao>
            )}

            {edital.erratas?.length > 0 && (
              <Secao titulo="Retificações" descricao="Alterações publicadas pela agência depois do edital.">
                <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {edital.erratas.map((e) => (
                    <li key={e.id}>
                      <a
                        href={e.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 rounded-lg border border-borda bg-white px-3 py-2 text-sm text-texto hover:border-primaria"
                      >
                        <PaperClipIcon className="h-4 w-4 shrink-0 text-icone" />
                        <span className="min-w-0 flex-1 truncate font-semibold">{e.titulo}</span>
                        <ArrowTopRightOnSquareIcon className="h-4 w-4 text-icone" />
                      </a>
                    </li>
                  ))}
                </ul>
              </Secao>
            )}

            {arquivos.length > 0 && (
              <Secao titulo="Arquivos complementares" descricao="Anexados pelos gerentes durante a triagem.">
                <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {arquivos.map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() =>
                          baixarArquivo(`/editais/${id}/arquivos/${a.id}/download`, a.nome_arquivo).catch((err) =>
                            avisar(err.message || "Não foi possível baixar o arquivo.", "erro")
                          )
                        }
                        className="flex w-full items-center gap-2 rounded-lg border border-borda bg-white px-3 py-2 text-left text-sm text-texto hover:border-primaria"
                      >
                        <PaperClipIcon className="h-4 w-4 shrink-0 text-icone" />
                        <span className="min-w-0 flex-1 truncate font-semibold">{a.nome_arquivo}</span>
                        <ChevronRightIcon className="h-4 w-4 text-icone" />
                      </button>
                    </li>
                  ))}
                </ul>
              </Secao>
            )}

            <Secao
              titulo="Projetos cadastrados"
              acao={!submissoesAbertas && <Selo tom="neutro">Submissões encerradas</Selo>}
            >
              {carregandoProjetos ? (
                <EsqueletoLista linhas={2} />
              ) : projetosDoEdital.length === 0 ? (
                <p className="text-sm text-gray-500">Nenhum projeto cadastrado ainda.</p>
              ) : (
                <ul className="space-y-2">
                  {projetosDoEdital.map((p) => (
                    <li key={p.id}>
                      <Link
                        to={`/projetos/${p.id}`}
                        className="flex items-center justify-between gap-3 rounded-lg border border-borda bg-white px-3 py-2 transition hover:border-primaria"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <FolderIcon className="h-5 w-5 shrink-0 text-icone" />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-texto">{p.nome}</span>
                            <span className="text-xs text-gray-500">
                              {new Date(p.criado_em).toLocaleDateString("pt-BR")}
                            </span>
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <SeloStatusProjeto status={p.status} />
                          <span className="hidden text-xs text-gray-500 sm:inline">{p.solicitante_nome}</span>
                          <FotoUsuario userId={p.solicitante_id} nome={p.solicitante_nome} />
                          <ChevronRightIcon className="h-4 w-4 text-icone" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Secao>
          </>
        )}
      </main>
    </div>
  );
}
