import { useState, useEffect } from "react";
import { apiFetch, API_URL } from "../api/client.js";
import { Link, useNavigate } from "react-router-dom";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import { CalendarIcon } from "@heroicons/react/24/outline";
import { UserIcon, ShieldCheckIcon, FolderIcon } from "@heroicons/react/24/solid";

function formatarData(dataStr) {
  if (!dataStr) return "";
  const d = new Date(dataStr);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

const STATUS_ESTILO = {
  aprovado: "border-green-200 bg-green-50 text-green-800",
  pendente: "border-amber-200 bg-amber-50 text-amber-800",
};

const STATUS_BARRA = {
  aprovado: "bg-[#348953]",
  pendente: "bg-amber-400",
};

function ProjetoCard({ projeto }) {
  const estiloStatus = STATUS_ESTILO[projeto.status] ?? "border-gray-200 bg-gray-50 text-gray-600";
  const corBarra = STATUS_BARRA[projeto.status] ?? "bg-gray-300";

  return (
    <Link
      to={`/projetos/${projeto.id}`}
      className="group relative flex items-center overflow-hidden rounded-lg border border-borda bg-white pl-4 pr-4 py-3 shadow-sm transition hover:-translate-y-0.5 hover:border-[#348953] hover:shadow-md"
    >
      <FolderIcon className="h-5 w-5 shrink-0 text-[#B1B1B1]" />
      <div className="flex flex-1 flex-col gap-1 pl-3">
        
        <p className="text-xs text-gray-400">
          {projeto.edital_codigo ?? "não vinculado"}
        </p>
        <p className="text-sm font-semibold text-[#2C382D] line-clamp-1">
          {projeto.nome}
        </p>
        <span
          className={`mt-1 inline-block w-fit rounded-md border px-2 py-0.5 text-[11px] font-medium ${estiloStatus}`}
        >
          {projeto.status}
        </span>
      </div>
      <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="Mais opções"
              onClick={handleAbrirMenu}
              className="rounded-full p-1 transition hover:bg-gray-100"
            >
              <EllipsisVerticalIcon className="h-5 w-5 text-gray-400" />
            </button>

            {menuAberto && (
              <div className="absolute right-0 top-full mt-2 z-50 min-w-[210px] rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
                <button
                  type="button"
                  onClick={handleAcessarDetalhes}
                  className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#414f42] hover:bg-[#414f42]/10"
                >
                  <EyeIcon className="text-[#414f42] mr-2 inline size-4" />
                  Acessar detalhes
                </button>

                <button
                  type="button"
                  onClick={handleEnviarProjeto}
                  className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#414f42] hover:bg-[#414f42]/10"
                >
                  <FolderPlusIcon className="text-[#414f42] mr-2 inline size-4" />
                  Cadastrar projeto
                </button>

                {isGerente && <div className="my-1 h-px bg-gray-200" />}

                {isGerente && !isarquivado && (
                  <button
                    type="button"
                    onClick={handleArquivar}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#414f42] hover:bg-[#414f42]/10"
                  >
                    <ArchiveBoxIcon className="text-[#414f42] mr-2 inline size-4" />
                    {arquivando ? "Arquivando..." : "Arquivar"}
                  </button>
                )}

                {isGerente && (
                  <button
                    type="button"
                    onClick={handleDeletar}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#c43114] hover:bg-[#c43114]/10"
                  >
                    <TrashIcon className="text-[#c43114] mr-2 inline size-4" />
                    {arquivando ? "Deletando..." : "Deletar"}
                  </button>
                )}
              </div>
            )}
          </div>
    </Link>
  );
}

function AbaProjetos({ abaAtiva, setAbaAtiva, totalSolicitante, totalMembro }) {
  const abas = [
    { key: "solicitante", label: "Criados por você", total: totalSolicitante },
    { key: "membro", label: "Como membro", total: totalMembro },
  ];
  const indiceAtivo = abas.findIndex((a) => a.key === abaAtiva);

  return (
    <div className="relative grid grid-cols-2 gap-1 rounded-lg bg-[#EEF1EC] p-1">
      <div
        className="absolute inset-y-1 w-[calc(50%-4px)] rounded-md bg-white shadow-sm transition-transform duration-300 ease-out"
        style={{ transform: `translateX(calc(${indiceAtivo * 100}% + ${indiceAtivo * 8}px))` }}
      />
      {abas.map((aba) => (
        <button
          key={aba.key}
          onClick={() => setAbaAtiva(aba.key)}
          className={
            "relative z-10 flex items-center justify-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-semibold transition-colors duration-200 cursor-pointer " +
            (abaAtiva === aba.key ? "text-[#2C382D]" : "text-gray-500 hover:text-gray-700")
          }
        >
          {aba.label}
          <span
            className={
              "rounded-full px-1.5 py-0.5 text-[11px] font-bold " +
              (abaAtiva === aba.key ? "bg-[#348953] text-white" : "bg-gray-200 text-gray-500")
            }
          >
            {aba.total}
          </span>
        </button>
      ))}
    </div>
  );
}

export default function PerfilPage() {
  const usuarioLocal = JSON.parse(localStorage.getItem("usuario") || "{}");

  const [usuario, setUsuario] = useState(null);
  const [projetos, setProjetos] = useState({ solicitante: [], membro: [] });
  const [carregando, setCarregando] = useState(true);
  const [erroFoto, setErroFoto] = useState(false);
  const [abaAtiva, setAbaAtiva] = useState("solicitante");

  const ICONE_CARGO = {
    GERENTE: ShieldCheckIcon,
    COLABORADOR: UserIcon,
  };

  useEffect(() => {
    if (!usuarioLocal.id) {
      setCarregando(false);
      return;
    }

    Promise.all([
      apiFetch(`/usuarios/${usuarioLocal.id}`),
      apiFetch(`/usuarios/${usuarioLocal.id}/projetos/meus`),
    ])
      .then(([dadosUsuario, dadosProjetos]) => {
        setUsuario(dadosUsuario);
        setProjetos({
          solicitante: dadosProjetos.como_solicitante ?? dadosProjetos.solicitante ?? [],
          membro: dadosProjetos.como_membro ?? dadosProjetos.membro ?? [],
        });
      })
      .catch((err) => console.error("Erro ao carregar perfil:", err))
      .finally(() => setCarregando(false));
  }, [usuarioLocal.id]);

  const listaAtiva = abaAtiva === "solicitante" ? projetos.solicitante : projetos.membro;

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "#fff" }}>
      <SideBar className="h-full flex-shrink-0" />
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 py-6 sm:px-8 sm:py-6">
        <div className="w-full">
          <Header modo="voltar" />

          {carregando ? (
            <p className="mt-10 text-center text-gray-500">Carregando perfil...</p>
          ) : !usuario ? (
            <p className="mt-10 text-center text-gray-400">Não foi possível carregar o perfil.</p>
          ) : (
            <>
              <div className="relative mt-6">
                <div
                  className="h-32 w-full rounded-lg sm:h-32"
                  style={{
                    background: "linear-gradient(135deg, #DCFF7C 0%, #80CC71 40%, #348953 100%)",
                  }}
                />

                <div className="flex flex-col items-center gap-4 px-4 sm:flex-row sm:items-end sm:px-6">
                  <div className="-mt-16 shrink-0 sm:-mt-20">
                    {usuario.foto_perfil && !erroFoto ? (
                      <img
                        src={`${API_URL}/usuarios/${usuario.id}/foto`}
                        alt={`Foto de ${usuario.nome}`}
                        onError={() => setErroFoto(true)}
                        className="h-32 w-32 rounded-full border-4 border-white object-cover shadow-md sm:h-36 sm:w-36"
                      />
                    ) : (
                      <div className="flex h-32 w-32 items-center justify-center rounded-full border-4 border-white bg-[#EEF1EC] text-3xl font-bold text-[#348953] shadow-md sm:h-36 sm:w-36">
                        {usuario.nome?.charAt(0)?.toUpperCase() ?? "?"}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col items-center gap-1 pt-3 text-center sm:items-start sm:pt-0 sm:text-left">
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-3 sm:justify-start">
                      <h2 className="text-2xl font-bold tracking-tight text-[#2C382D] sm:text-3xl">
                        {usuario.nome}
                      </h2>
                      {usuario.cargo &&
                        (() => {
                          const IconeCargo = ICONE_CARGO[usuario.cargo] ?? UserIcon;
                          return (
                            <span className="mt-1 flex items-center gap-1.5 rounded-md border border-[#348953]/25 bg-[#348953]/10 px-2.5 py-1 text-xs font-semibold text-[#2C6B41]">
                              <IconeCargo className="h-3.5 w-3.5" />
                              {usuario.cargo}
                            </span>
                          );
                        })()}
                    </div>
                    <p className="pb-5 text-sm text-gray-500">{usuario.email}</p>
                  </div>
                </div>
              </div>

              <div className="my-8 border-t border-borda" />

              <section>
                <h3 className="flex items-center gap-2 text-lg font-bold text-[#2C382D]">
                  <FolderIcon className="h-5 w-5 text-[#348953]" />
                  Projetos
                </h3>

                {projetos.solicitante.length === 0 && projetos.membro.length === 0 ? (
                  <p className="mt-4 text-sm text-gray-400">
                    Você ainda não criou nem participa de nenhum projeto.
                  </p>
                ) : (
                  <div className="mt-4 rounded-xl border border-bordaLight bg-cinza p-4 sm:p-5">
                    <AbaProjetos
                      abaAtiva={abaAtiva}
                      setAbaAtiva={setAbaAtiva}
                      totalSolicitante={projetos.solicitante.length}
                      totalMembro={projetos.membro.length}
                    />

                    {listaAtiva.length === 0 ? (
                      <p className="mt-8 text-center text-sm text-gray-400">
                        {abaAtiva === "solicitante"
                          ? "Você ainda não criou nenhum projeto."
                          : "Você ainda não é membro de nenhum projeto."}
                      </p>
                    ) : (
                      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {listaAtiva.map((p) => (
                          <ProjetoCard key={p.id} projeto={p} />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
