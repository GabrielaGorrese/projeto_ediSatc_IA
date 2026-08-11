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

function ProjetoCard({ projeto }) {
  return (
    <Link
      to={`/projetos/${projeto.id}`}
      className="block rounded-lg border border-borda bg-white px-4 py-3 shadow-sm hover:border-[#348953] hover:shadow-md transition"
    >
      <p className="text-sm font-semibold text-[#2C382D] line-clamp-1">{projeto.nome || projeto.titulo}</p>
      <span
        className={
          "mt-1.5 inline-block rounded-md px-2 py-0.5 text-[11px] font-medium " +
          (projeto.status === "aprovado"
            ? "bg-green-50 text-green-800"
            : projeto.status === "pendente"
            ? "bg-amber-50 text-amber-800"
            : "bg-gray-100 text-gray-600")
        }
      >
        {projeto.status}
      </span>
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
    <div className="relative mt-5 flex rounded-lg bg-cinza p-1">
      <div
        className="absolute inset-y-1 rounded-md bg-white shadow-sm transition-transform duration-300 ease-out"
        style={{
          width: `calc(${100 / abas.length}% - 4px)`,
          transform: `translateX(calc(${indiceAtivo * 100}% + ${indiceAtivo * 4}px))`,
        }}
      />
      {abas.map((aba) => (
        <button
          key={aba.key}
          onClick={() => setAbaAtiva(aba.key)}
          className={
            "relative z-10 flex-1 items-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-semibold transition-colors duration-200 cursor-pointer " +
            (abaAtiva === aba.key ? "text-[#2C382D]" : "text-gray-500 hover:text-gray-700")
          }
        >
          {aba.label}
          <span
            className={
              "rounded-full ml-2 px-1.5 py-0.5 text-[11px] font-bold " +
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
        <Header modo="voltar" />

        {carregando ? (
          <p className="mt-10 text-center text-gray-500">Carregando perfil...</p>
        ) : !usuario ? (
          <p className="mt-10 text-center text-gray-400">Não foi possível carregar o perfil.</p>
        ) : (
          <>
            <div className="relative">
                <div
                  className="h-28 -mt-6 w-full rounded-md sm:h-32"
                  style={{
                    background: "linear-gradient(135deg, #DCFF7C 0%, #80CC71 40%, #348953 100%)",
                  }}
                />

                <div className="flex flex-col items-center gap-4 px-6 sm:flex-row sm:items-end">
                    <div className="-mt-16 sm:-mt-20">
                    {usuario.foto_perfil && !erroFoto ? (
                        <img
                        src={`${API_URL}/usuarios/${usuario.id}/foto`}
                        alt={`Foto de ${usuario.nome}`}
                        onError={() => setErroFoto(true)}
                        className="h-32 w-32 shrink-0 rounded-full border-4 border-white object-cover shadow-md sm:h-40 sm:w-40"
                        />
                    ) : (
                        <div className="flex h-32 w-32 shrink-0 items-center justify-center rounded-full border-4 border-white bg-cinza text-3xl font-bold text-[#348953] shadow-md sm:h-40 sm:w-40">
                        {usuario.nome?.charAt(0)?.toUpperCase() ?? "?"}
                        </div>
                    )}
                    </div>

                    <div className="pb-2 text-center sm:text-left">
                      <div className="flex items-center gap-5 mt-4">
                        <h2 className="text-3xl font-bold tracking-tight text-[#2C382D]">{usuario.nome}</h2>
                      </div>
                      <p className="text-sm text-gray-500">{usuario.email}</p>
                      <div className="mt-4 flex items-center justify-center gap-1.5 text-xs text-gray-400 sm:justify-start">
                        {usuario.cargo && (() => {
                          const IconeCargo = ICONE_CARGO[usuario.cargo] ?? UserIcon;
                          return (
                            <p className="flex items-center gap-1.5 rounded-md bg-[#348953] px-2 py-1 text-sm font-medium text-white">
                              <IconeCargo className="h-3.5 w-3.5" />
                              {usuario.cargo}
                            </p>
                          );
                        })()}
                      </div>
                    </div>
                </div>
                </div>

            <div className="my-8 border-t border-borda" />

            <section>
              <h3 className="flex items-center gap-2 text-lg font-bold text-[#2C382D]">
                <FolderIcon className="h-5 w-5 text-[#348953]" />
                Meus projetos
              </h3>

              {projetos.solicitante.length === 0 && projetos.membro.length === 0 ? (
                <p className="mt-4 text-sm text-gray-400">
                  Você ainda não criou nem participa de nenhum projeto.
                </p>
              ) : (
                <>
                  <AbaProjetos
                    abaAtiva={abaAtiva}
                    setAbaAtiva={setAbaAtiva}
                    totalSolicitante={projetos.solicitante.length}
                    totalMembro={projetos.membro.length}
                  />

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {listaAtiva.length === 0 ? (
                      <p className="col-span-full text-sm text-gray-400">
                        {abaAtiva === "solicitante"
                          ? "Você ainda não criou nenhum projeto."
                          : "Você ainda não é membro de nenhum projeto."}
                      </p>
                    ) : (
                      listaAtiva.map((p) => <ProjetoCard key={p.id} projeto={p} />)
                    )}
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}