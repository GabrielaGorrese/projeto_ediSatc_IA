import { useState, useEffect, useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { apiFetch, API_URL } from "../api/client.js";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import {  PaperClipIcon  } from "@heroicons/react/24/outline";
import { UserCircleIcon, ChevronRightIcon, DocumentIcon, FolderIcon, CreditCardIcon, InformationCircleIcon, ClockIcon, UsersIcon } from "@heroicons/react/24/solid";

const BG_GRADIENT =
  "linear-gradient(180deg, #DCFF7C 0%, #80CC71 12%, #15685A 85%, #14565D 98%)";

function parseData(valor) {
  if (!valor || valor === "--") return null;
  const m = String(valor).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  const d = new Date(valor);
  return isNaN(d) ? null : d;
}

function FotoUsuario({ userId, nome }) {
  const [erro, setErro] = useState(false);

  if (!userId || erro) {
    return <UserCircleIcon className="h-6 w-6 text-[#B1B1B1]" />;
  }

  return (
    <span className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E3E6EA]">
      <img
        src={`${API_URL}/usuarios/${userId}/foto`}
        alt={nome}
        className="h-full w-full object-cover"
        onError={() => setErro(true)}
      />
    </span>
  );
}

function formatarData(valor) {
  if (!valor || valor === "--") return "—";
  const m = String(valor).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return `${m[1]}/${m[2]}/${m[3]}`;
  const d = new Date(valor);
  return isNaN(d) ? "—" : d.toLocaleDateString("pt-BR");
}

function SectionTitle({ icon, children }) {
  return (
    <h2 className="flex items-center gap-2.5 text-xl font-bold text-[#2C382D] sm:text-2xl">
      <span className="shrink-0">{icon}</span>
      {children}
    </h2>
  );
}

function CategoriaTag({ children }) {
  return (
    <span className="inline-block rounded border border-[#4DB577] bg-[#C0E5BA]/25 px-4 py-2 text-sm font-bold tracking-wide text-[#348953]">
      {children}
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
  const [edital, setEdital] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const [projetos, setProjetos] = useState([]);
  const [carregandoProjetos, setCarregandoProjetos] = useState(true);

  useEffect(() => {
    apiFetch(`/editais/${id}`)
      .then(setEdital)
      .catch((err) => setErro(err.message))
      .finally(() => setCarregando(false));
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

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: '#fff' }}>
      <SideBar className="h-full flex-shrink-0"/>
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 py-6 sm:px-8 sm:py-6">
        <Header modo="voltar"/>

        {carregando && (
          <p className="mt-12 text-center text-gray-500">Carregando edital...</p>
        )}

        {erro && (
          <p className="mt-12 text-center text-red-600">{erro}</p>
        )}

        {edital && (
          <>
            <header className="mt-8">
              <h1 className="text-3xl font-bold tracking-tight uppercase leading-snug text-[#2C382D]">
                {edital.titulo}
              </h1>
              {edital.organizacao && (
                <p className="mt-2 text-sm font-semibold text-[#348953]">
                  {edital.organizacao}
                </p>
              )}
              {(edital.resumo || edital.objetivo_principal) && (
                <p className="mt-4 max-w-3xl text-sm leading-relaxed text-gray-500">
                  {edital.resumo || edital.objetivo_principal}
                </p>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {Array.isArray(edital.tags) &&
                  edital.tags.map((tag, i) => (
                    <CategoriaTag key={i}>{tag}</CategoriaTag>
                  ))}
              </div>
            </header>

            {prazos.length > 0 && (
              <>
                <div className="my-8 border-t border-borda" />
                <section>
                  <SectionTitle icon={<ClockIcon className="h-5 w-5 fill-[#348953]" />}>
                    Prazos importantes
                  </SectionTitle>
                  <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-3">
                    {prazos.map((p, i) => (
                      <div
                        key={i}
                        className="rounded-md border border-borda bg-cinza px-5 py-5 text-center"
                      >
                        <p className="text-sm text-gray-500">{p.label}</p>
                        <p className="mt-1 text-xl font-bold text-[#313B31]">{p.data}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}

            {infos.length > 0 && (
              <>
                <div className="my-8 border-t border-borda" />
                <section>
                  <SectionTitle icon={<InformationCircleIcon className="h-5 w-5 fill-[#348953]" />}>
                    Informações adicionais
                  </SectionTitle>

                  <div className="mt-6 columns-1 md:columns-2 gap-x-12">
                  {infos.map((info, i) => (
                    <div key={i} className="mb-5 flex gap-3 break-inside-avoid">
                      <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#348953]" />
                      <p className="text-sm text-justify leading-relaxed text-gray-600">
                        <span className="font-bold text-[#313B31]">{info.titulo}:</span>{" "}
                        {info.texto}
                      </p>
                    </div>
                  ))}
                </div>
                </section>
              </>
            )}

            {Array.isArray(edital.pesquisadores_necessarios) &&
              edital.pesquisadores_necessarios.length > 0 && (
                <>
                  <div className="my-8 border-t border-borda" />
                  <section>
                    <SectionTitle icon={<UsersIcon className="h-5 w-5 fill-[#348953]" />}>
                      Perfis necessários
                    </SectionTitle>
                    <ul className="mt-6 space-y-3">
                      {edital.pesquisadores_necessarios.map((perfil, i) => (
                        <li key={i} className="flex gap-3">
                          <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#348953]" />
                          <p className="text-sm leading-relaxed text-gray-600">{perfil}</p>
                        </li>
                      ))}
                    </ul>
                  </section>
                </>
              )}

            {(edital.resumo_prazos || edital.edital_link) && (
              <>
                <div className="my-8 border-t border-borda" />
                <div className="grid grid-cols-1 gap-x-12 gap-y-8 md:grid-cols-2">
                  {edital.resumo_prazos && (
                    <section className="flex flex-col">
                      <SectionTitle icon={<CreditCardIcon className="h-5 w-5 fill-[#348953]" />}>
                        Financiamento
                      </SectionTitle>
                      <div className="flex flex-1 items-baseline gap-2 mt-6 rounded-md border border-borda bg-cinza px-8 py-6">
                        <p className="mt-1 text-3xl font-bold text-[#313B31]">{edital.financiamento}</p>
                        <p className="text-xs text-gray-500">em recursos disponibilizados</p>
                      </div>
                    </section>
                  )}

                  {edital.edital_link && (
                    <section className="flex flex-col">
                      <SectionTitle icon={<DocumentIcon className="h-5 w-5 fill-[#348953]" />}>
                        Documento
                      </SectionTitle>

                      <div className="mt-6 flex flex-1 flex-col justify-center rounded-md border border-borda bg-cinza px-4 py-4">
                        <a
                          href={edital.edital_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2 rounded-md border border-borda bg-white px-3 py-2 text-sm text-[#2C382D] hover:border-[#348953] hover:shadow-sm hover:cursor-pointer"
                        >
                          <PaperClipIcon className="h-4 w-4 shrink-0 text-[#B1B1B1]" />
                          <span className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-sm font-semibold text-[#2C382D]">
                              Edital
                            </p>
                            <p className="text-xs text-gray-500">
                              {edital.edital_link.length > 30
                                ? `${edital.edital_link.slice(0, 30)}...`
                                : edital.edital_link}
                            </p>
                          </span>
                          <ChevronRightIcon className="h-4 w-4 text-[#B1B1B1]" />
                        </a>
                      </div>
                    </section>
                  )}
                </div>
              </>
            )}

            <div className="my-8 border-t border-borda" />
              <section>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <SectionTitle icon={<FolderIcon className="h-5 w-5 fill-[#348953]" />}>
                    Projetos cadastrados
                  </SectionTitle>

                  <Link
                    to={`/editais/${id}/cadastrar-projeto`}
                    className="inline-flex items-center gap-2 rounded-md bg-[#348953] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2C7245] hover:shadow-sm"
                  >
                    + Novo Projeto
                  </Link>
                </div>

              <div className="mt-6 rounded-md border border-borda bg-cinza px-6 py-6">
                {carregandoProjetos ? (
                  <p className="text-sm text-gray-400">Carregando projetos...</p>
                ) : projetosDoEdital.length === 0 ? (
                  <p className="text-sm text-gray-400">Nenhum projeto cadastrado ainda.</p>
                ) : (
                  <ul className="space-y-2">
                    {projetosDoEdital.map((p) => (
                      <li
                        key={p.id}
                        className="relative flex justify-between rounded-lg border border-borda bg-white px-3 py-2 transition hover:border-[#348953] hover:shadow-sm hover:cursor-pointer"
                      >
                        <Link to={`/projetos/${p.id}`} className="absolute inset-0 z-10" />

                        <span className="flex w-212 items-center gap-2 min-w-0">
                          <FolderIcon className="h-5 w-5 shrink-0 text-[#B1B1B1]" />
                          <span className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-sm font-semibold text-[#2C382D]">
                              {p.nome}
                            </p>
                            <p className="text-xs text-gray-500">
                              {new Date(p.criado_em).toLocaleDateString("pt-BR")}
                            </p>
                          </span>
                        </span>

                        <span className="flex w-72 items-center justify-end gap-2">
                          <p className="text-xs text-gray-500">{p.solicitante}</p>
                          <FotoUsuario userId={p.solicitante_id} nome={p.solicitante} />
                          <ChevronRightIcon className="h-4 w-4 text-[#B1B1B1]" />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <div className="mt-8 border-t border-borda" />
          </>
        )}
      </main>
    </div>
  );
}
