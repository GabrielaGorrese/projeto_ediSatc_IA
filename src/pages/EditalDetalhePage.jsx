import { useState, useEffect, useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { apiFetch, API_URL, baixarArquivo, ehPesquisadorExterno, usuarioAtual } from "../api/client.js";
import { avisar } from "../components/Avisos.jsx";
import LayoutPagina from "../components/LayoutPagina.jsx";
import Header from "../components/Header.jsx";
import useTitulo from "../hooks/useTitulo.js";
import CabecalhoEdital from "../components/CabecalhoEdital.jsx";
import LinhaDoTempo, { dataDe } from "../components/LinhaDoTempo.jsx";
import CategoriaTag from "../components/CategoriaTag.jsx";
import Secao, { BOTAO } from "../components/Secao.jsx";
import Selo, { SeloStatusProjeto } from "../components/Selo.jsx";
import { EsqueletoPagina, EsqueletoLista } from "../components/Esqueleto.jsx";
import { PaperClipIcon, ArrowTopRightOnSquareIcon, FolderPlusIcon, PencilSquareIcon, CalendarDaysIcon, DocumentTextIcon, UserGroupIcon, DocumentDuplicateIcon, FolderOpenIcon, BanknotesIcon } from "@heroicons/react/24/outline";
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

// Valor do financiamento: o trecho em R$ vira o destaque e o resto do texto
// ("Até", "por empresa") fica como apoio. Sem valor em R$, mostra o texto inteiro.
function ValorFinanciamento({ texto }) {
  const m = texto.match(/R\$\s?\d[\d.]*(?:,\d+)?(?:\s?(?:mil|milhões|milhão|mi|bi))?/i);
  if (!m) return <p className="font-titulo text-2xl leading-snug text-texto">{texto}</p>;
  const antes = texto.slice(0, m.index).trim();
  const depois = texto.slice(m.index + m[0].length).trim();
  return (
    <div>
      {antes && <p className="text-sm text-gray-600">{antes}</p>}
      <p className="mt-1 font-titulo text-4xl tabular-nums text-texto 2xl:text-5xl">{m[0]}</p>
      {depois && <p className="mt-1 text-sm text-gray-600">{depois}</p>}
    </div>
  );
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

  const prazos = useMemo(() => {
    const lista = edital?.resumo_prazos ? parsePrazos(edital.resumo_prazos) : [];
    // prazo interno da SATC (15 dias após o edital ser publicado no WebNIT), na ordem das datas
    if (edital?.prazo_interno) {
      lista.push({
        label: "Prazo interno de submissão",
        data: edital.prazo_interno,
        nota: "Prazo interno · no WebNIT",
      });
    }
    // o limite do edital é o prazo externo, junto à agência (diferente do interno)
    const agencia = edital?.organizacao ? `na ${edital.organizacao}` : "na agência";
    lista.forEach((p) => {
      if (p.label === LABELS.Limite) p.nota = `Prazo externo · ${agencia}`;
    });
    const ordem = (p) => dataDe(p.data)?.getTime() ?? Infinity;
    return lista.map((p, i) => ({ p, i })).sort((a, b) => ordem(a.p) - ordem(b.p) || a.i - b.i).map(({ p }) => p);
  }, [edital]);

  useTitulo(edital ? (edital.codigo ? `Edital N° ${edital.codigo}` : edital.titulo) : "Edital");

  const submissoesAbertas = edital?.submissoes_abertas !== false;
  const perfis = Array.isArray(edital?.pesquisadores_necessarios) ? edital.pesquisadores_necessarios : [];

  return (
    <LayoutPagina cabecalho={<Header modo="voltar" voltarPara="/editais-abertos" faixa />}>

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
            <CabecalhoEdital edital={edital} principal>
              {(edital.resumo || edital.objetivo_principal) && (
                <p className="mt-2 max-w-3xl text-sm leading-relaxed text-gray-600">
                  {edital.resumo || edital.objetivo_principal}
                </p>
              )}

              {Array.isArray(edital.tags) && edital.tags.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {edital.tags.map((tag) => (
                    <CategoriaTag key={tag}>{tag}</CategoriaTag>
                  ))}
                </div>
              )}

              <div className="mt-5 flex flex-wrap gap-3">
                {submissoesAbertas && !ehPesquisadorExterno() && (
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
            </CabecalhoEdital>

            {(prazos.length > 0 || financiamento) && (
              <div
                className={
                  "mt-6 grid grid-cols-1 gap-6 " +
                  (prazos.length > 0 && financiamento ? "xl:grid-cols-[2fr_1fr]" : "")
                }
              >
                {prazos.length > 0 && (
                  <Secao titulo="Prazos" Icone={CalendarDaysIcon} className="mt-0!">
                    <LinhaDoTempo prazos={prazos} />
                  </Secao>
                )}
                {financiamento && (
                  <Secao titulo="Financiamento" Icone={BanknotesIcon} className="mt-0! flex flex-col">
                    <div className="flex flex-1 items-center">
                      <ValorFinanciamento texto={financiamento} />
                    </div>
                  </Secao>
                )}
              </div>
            )}

            {infos.length > 0 && (
              <Secao titulo="Informações do edital" Icone={DocumentTextIcon} descricao="Resumo gerado por IA e revisado na triagem.">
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
              <Secao titulo="Perfis de pesquisadores necessários" Icone={UserGroupIcon}>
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
              <Secao titulo="Retificações" Icone={DocumentDuplicateIcon} descricao="Alterações publicadas pela agência depois do edital.">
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
              <Secao titulo="Arquivos complementares" Icone={PaperClipIcon} descricao="Anexados pelos gerentes durante a triagem.">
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
              Icone={FolderOpenIcon}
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
      </LayoutPagina>
  );
}
