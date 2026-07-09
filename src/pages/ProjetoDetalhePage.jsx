import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { apiFetch } from "../api/client.js";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import { UserCircleIcon, FolderIcon } from "@heroicons/react/24/solid";

export default function ProjetoDetalhePage() {
  const { id } = useParams();

  const [projeto, setProjeto] = useState(null);
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);

  useEffect(() => {
    setCarregando(true);
    setErro(null);

    apiFetch(`/projetos/${id}`)
      .then((dadosProjeto) => {
        setProjeto(dadosProjeto);
        setNomeUsuario(dadosProjeto.nome_usuario || "—");
      })
      .catch((err) => {
        console.error("Erro ao carregar projeto:", err);
        setErro("Não foi possível carregar os dados do projeto.");
      })
      .finally(() => {
        setCarregando(false);
      });
  }, [id]);

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "#fff" }}>
      <SideBar className="h-full flex-shrink-0" />
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-6 py-6 sm:px-10 sm:py-8">
        <Header modo="voltar" voltarPara="/editais-abertos" />

        {carregando ? (
          <p className="mt-10 text-center text-gray-500">Carregando projeto...</p>
        ) : erro ? (
          <p className="mt-10 text-center text-red-500">{erro}</p>
        ) : !projeto ? (
          <p className="mt-10 text-center text-gray-500">Projeto não encontrado.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-2xl font-bold text-[#2C382D]">{projeto.nome}</h2>
            </div>

            <div className="mt-6 flex flex-col gap-6 rounded-xl border border-[#E5E5E5] bg-[#FCFCFC] p-6">
              <div className="flex items-center gap-3">
                <FolderIcon className="h-8 w-8 text-[#B1B1B1]" />
                <div>
                  <p className="text-lg font-semibold text-[#2C382D]">{projeto.nome}</p>
                  <p className="text-xs text-gray-500">
                    Criado em {new Date(projeto.criado_em).toLocaleDateString("pt-BR")}
                  </p>
                </div>
              </div>

              {projeto.descricao && (
                <div>
                  <p className="text-sm font-semibold text-[#2C382D]">Descrição</p>
                  <p className="mt-1 text-sm text-gray-600">{projeto.descricao}</p>
                </div>
              )}

              {projeto.valor && (
                <div>
                  <p className="text-sm font-semibold text-[#2C382D]">Valor</p>
                  <p className="mt-1 text-sm text-gray-600">
                    R$ {projeto.valor.toFixed(2).replace(".", ",")}
                  </p>
                </div>
              )}

              {projeto.coordenador && (
                <div>
                  <p className="text-sm font-semibold text-[#2C382D]">Coordenador</p>
                  <p className="mt-1 text-sm text-gray-600">{projeto.coordenador}</p>
                </div>
              )}

              <div className="flex items-center gap-2 border-t border-[#E5E5E5] pt-4">
                <UserCircleIcon className="h-6 w-6 text-[#B1B1B1]" />
                <span className="text-sm text-gray-700">
                  Solicitante: <span className="font-semibold text-[#2C382D]">{projeto.solicitante}</span>
                </span>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
