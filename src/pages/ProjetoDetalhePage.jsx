import { useState, useEffect, useMemo } from "react";
import { useParams } from "react-router-dom";
import { apiFetch, API_URL } from "../api/client.js";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import { UserCircleIcon, FolderIcon, UserIcon, PaperClipIcon } from "@heroicons/react/24/solid";

function formatarTamanho(bytes) {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ProjetoDetalhePage() {
  const { id } = useParams();

  const [projeto, setProjeto] = useState(null);
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);

  const [tituloEdital, setTituloEdital] = useState("");
  const [membros, setMembros] = useState([]);
  const [arquivos, setArquivos] = useState([]);

  const usuario = useMemo(
    () => JSON.parse(localStorage.getItem("usuario") || "{}"),
    []
  );
  const isGerente = usuario?.cargo === "GERENTE";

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
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-6 py-6 sm:px-10 sm:py-8">
        <Header modo="voltar"/>

        {carregando ? (
          <p className="mt-10 text-center text-gray-500">Carregando projeto...</p>
        ) : erro ? (
          <p className="mt-10 text-center text-red-500">{erro}</p>
        ) : !projeto ? (
          <p className="mt-10 text-center text-gray-500">Projeto não encontrado.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-2xl font-bold text-[#2C382D] max-w-4xl">{projeto.nome}</h2>

              <div className="flex gap-3">
                  {isGerente && projeto.status === "pendente" && (
                    <>
                    <button
                      type="button"
                      className="rounded-md bg-[#348953] px-6 py-1 text-sm font-semibold text-white transition hover:bg-[#2c7345]"
                    >
                      ACEITAR
                    </button>
                    <button
                      type="button"
                      className="rounded-md border border-red-600 bg-white px-6 py-1 text-sm font-semibold text-red-600 transition hover:bg-red-50"
                    >
                      ARQUIVAR
                    </button>
                    </>
                  )}

                  {isGerente && projeto.status === "aprovado" && (
                    <>
                    <button
                      type="button"
                      className="rounded-md border border-red-600 bg-white px-6 py-1 text-sm font-semibold text-red-600 transition hover:bg-red-50"
                    >
                      ARQUIVAR
                    </button>
                    </>
                )}
              </div>
            </div>

            {tituloEdital && (
                <div>
                  <p className="mt-4 mb-8 text-sm text-gray-600 max-w-2xl">{tituloEdital}</p>
                </div>
              )}

            <div className="mt-12 flex flex-col gap-6">

              {projeto.descricao && (
                <div>
                  <p className="text-sm font-semibold text-[#2C382D]">Descrição</p>
                  <p className="mt-1 text-sm text-gray-600 text-justify">{projeto.descricao}</p>
                </div>
              )}

              <div className="flex flex-col gap-4 sm:flex-row sm:gap-8 border-t border-borda pt-6">

                {projeto.coordenador && (
                  <div className="w-48">
                    <p className="text-sm font-semibold text-[#2C382D]">Coordenador</p>
                    <p className="mt-1 text-sm text-gray-600">{projeto.coordenador}</p>
                  </div>
                )}

                <div className="hidden w-px self-stretch bg-[#CCCCCC] md:mx md:block" />

                {projeto.valor && (
                  <div className="w-48">
                    <p className="text-sm font-semibold text-[#2C382D]">Valor</p>
                    <p className="mt-1 text-sm text-gray-600">
                      R$ {projeto.valor.toFixed(2).replace(".", ",")}
                    </p>
                  </div>
                )}

              </div>

              <div className="flex flex-col gap-4 sm:flex-row sm:gap-8">

                {projeto.previsao_inicio && (
                  <div className="w-48">
                    <p className="text-sm font-semibold text-[#2C382D]">Previsão de Início</p>
                    <p className="mt-1 text-sm text-gray-600">{projeto.previsao_inicio}</p>
                  </div>
                )}

                <div className="hidden w-px self-stretch bg-[#CCCCCC] md:mx md:block" />

                {projeto.previsao_termino && (
                  <div className="w-48">
                    <p className="text-sm font-semibold text-[#2C382D]">Previsão de Término</p>
                    <p className="mt-1 text-sm text-gray-600">{projeto.previsao_termino}</p>
                  </div>
                )}

              </div>

              {/* Equipe executora e Arquivos, lado a lado, igual ao layout de CadastrarProjeto */}
              <div className="flex flex-col gap-4 border-t border-borda pt-6 md:flex-row md:gap-8">

                <div className="flex-1">
                  <p className="text-sm font-semibold text-[#2C382D]">Equipe executora</p>
                  {membros.length === 0 ? (
                      <p className="mt-2 text-xs text-gray-400">Nenhum integrante cadastrado.</p>
                  ) : (
                      <ul className="mt-2 space-y-2">
                          {membros.map((m) => (
                              <li
                                  key={m.id}
                                  className="flex items-center gap-2 rounded-md border border-borda bg-white px-3 py-2 text-sm text-[#2C382D]"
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
                        const url = `https://fluffy-space-journey-v9vp6q56qqq2p5jv-5173.app.github.dev/projetos/${id}/arquivos/${a.id}/download`;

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

              <div className="flex items-center gap-2 border-t pt-6 border-borda pt-4">
                <span className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E3E6EA]">
                    <img
                        src={`${API_URL}/usuarios/${projeto.solicitante_id}/foto`}
                        alt={projeto.solicitante_nome}
                        className="h-full w-full object-cover"
                        onError={(e) => {
                            e.currentTarget.style.display = "none";
                            e.currentTarget.nextSibling.style.display = "flex";
                        }}
                    />
                </span>
                <span className="text-sm text-gray-700">
                    Solicitante: <span className="font-semibold text-[#2C382D]">{projeto.solicitante_nome || "—"}</span>
                </span>
            </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
