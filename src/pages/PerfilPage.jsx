import { useState, useEffect, useRef } from "react";
import { apiFetch, API_URL } from "../api/client.js";
import { Link, useParams } from "react-router-dom";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import { UserIcon, ShieldCheckIcon, FolderIcon, CameraIcon } from "@heroicons/react/24/solid";
import AvisoVazio from "../components/AvisoVazio.jsx";

function formatarData(dataStr) {
  if (!dataStr) return "";
  const d = new Date(dataStr);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

const STATUS_ESTILO = {
  aprovado: "border-green-200 bg-green-50 text-green-800",
  pendente: "border-amber-200 bg-amber-50 text-amber-800",
};

function ProjetoCard({ projeto }) {
  const estiloStatus = STATUS_ESTILO[projeto.status] ?? "border-gray-200 bg-gray-50 text-gray-600";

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
  const { id } = useParams();
  const usuarioLocal = JSON.parse(localStorage.getItem("usuario") || "{}");

  const idAlvo = id ?? usuarioLocal.id;
  const ehProprioPerfil = idAlvo == usuarioLocal.id;

  const [usuario, setUsuario] = useState(null);
  const [projetos, setProjetos] = useState({ solicitante: [], membro: [] });
  const [carregando, setCarregando] = useState(true);
  const [erroFoto, setErroFoto] = useState(false);
  const [abaAtiva, setAbaAtiva] = useState("solicitante");
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const [fotoVersion, setFotoVersion] = useState(Date.now());
  const inputFotoRef = useRef(null);
  const [toast, setToast] = useState(null);

  const ICONE_CARGO = {
    GERENTE: ShieldCheckIcon,
    COLABORADOR: UserIcon,
  };

  useEffect(() => {
    if (!idAlvo) {
      setCarregando(false);
      return;
    }

    Promise.all([
      apiFetch(`/usuarios/${idAlvo}`),
      apiFetch(`/usuarios/${idAlvo}/projetos/meus`),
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
  }, [idAlvo]);

  function mostrarToast(mensagem, tipo = "sucesso") {
    setToast({ tipo, mensagem });
    setTimeout(() => setToast(null), 3000);
  }

  async function handleFotoSelecionada(e) {
  const arquivo = e.target.files?.[0];
  if (!arquivo || !usuario) return;

  const formData = new FormData();
  formData.append("foto", arquivo);

  setEnviandoFoto(true);
  try {
    const resposta = await fetch(`${API_URL}/usuarios/${usuario.id}/foto`, {
      method: "POST",
      body: formData,
    });

    if (!resposta.ok) {
      const erro = await resposta.text();
      throw new Error(`Falha no upload (${resposta.status}): ${erro}`);
    }

    const dados = await resposta.json();
    setErroFoto(false);
    setFotoVersion(Date.now());
    setUsuario((prev) => ({ ...prev, foto_perfil: dados.foto_perfil }));
    mostrarToast("Foto de perfil atualizada com sucesso!");
  } catch (err) {
    console.error("Erro ao atualizar foto de perfil:", err);
    mostrarToast("Não foi possível atualizar a foto. Tente novamente.", "erro");
  } finally {
    setEnviandoFoto(false);
    e.target.value = "";
  }
}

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
              <div className="relative">
                <div className="-mt-4 h-32 w-full rounded-lg bg-gradient-to-r from-[#1B4D3B] to-[#143A2D]" />

                <div className="flex flex-col items-center gap-4 px-4 sm:flex-row sm:items-end sm:px-6">
                  <div className="-mt-16 shrink-0 sm:-mt-20">
                    <div
                      className={`group/foto relative h-32 w-32 sm:h-36 sm:w-36 ${
                        ehProprioPerfil ? "cursor-pointer" : ""
                      }`}
                      onClick={() => ehProprioPerfil && inputFotoRef.current?.click()}
                    >
                      {usuario.foto_perfil && !erroFoto ? (
                        <img
                          src={`${API_URL}/usuarios/${usuario.id}/foto?v=${fotoVersion}`}
                          alt={`Foto de ${usuario.nome}`}
                          onError={() => setErroFoto(true)}
                          className="h-32 w-32 rounded-full border-4 border-white object-cover shadow-md sm:h-36 sm:w-36"
                        />
                      ) : (
                        <div className="flex h-32 w-32 items-center justify-center rounded-full border-4 border-white bg-[#EEF1EC] text-3xl font-bold text-[#348953] shadow-md sm:h-36 sm:w-36">
                          {usuario.nome?.charAt(0)?.toUpperCase() ?? "?"}
                        </div>
                      )}

                      {ehProprioPerfil && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-full text-white opacity-0 transition group-hover/foto:bg-black/50 group-hover/foto:opacity-100">
                          <CameraIcon className="h-6 w-6" />
                          <span className="text-[11px] font-medium">
                            {enviandoFoto ? "Enviando..." : "Alterar foto"}
                          </span>
                        </div>
                      )}

                      {ehProprioPerfil && (
                        <input
                          ref={inputFotoRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleFotoSelecionada}
                        />
                      )}
                    </div>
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

              <section>
                <h3 className="mt-8 flex items-center gap-2 text-lg font-bold text-[#2C382D]">
                  <FolderIcon className="h-5 w-5 text-[#348953]" />
                  Projetos
                </h3>

                <div className="mt-4 rounded-xl border border-bordaLight bg-cinza p-4 sm:p-5">
                  <AbaProjetos
                    abaAtiva={abaAtiva}
                    setAbaAtiva={setAbaAtiva}
                    totalSolicitante={projetos.solicitante.length}
                    totalMembro={projetos.membro.length}
                  />

                  {listaAtiva.length === 0 ? (
                    <AvisoVazio mensagem="Nenhum projeto cadastrado." iconClassName="mt-8 mb-4" />
                  ) : (
                    <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {listaAtiva.map((p) => (
                        <ProjetoCard key={p.id} projeto={p} />
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {toast && (
                <div
                  className={`fixed bottom-6 left-1/2 z-50 rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg animate-fade-in-up ${
                    toast.tipo === "erro" ? "bg-red-600" : "bg-[#348953]"
                  }`}
                >
                  {toast.mensagem}
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}