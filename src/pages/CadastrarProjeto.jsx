import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import useTitulo from "../hooks/useTitulo.js";
import { apiFetch, usuarioAtual } from "../api/client.js";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import AvisoPrazoSubmissao from "../components/AvisoPrazoSubmissao.jsx";
import IdentificacaoEdital from "../components/IdentificacaoEdital.jsx";
import { CabecalhoPagina } from "../components/Secao.jsx";
import { EsqueletoPagina } from "../components/Esqueleto.jsx";
import FormularioProjeto from "../components/projeto/FormularioProjeto.jsx";

export default function CadastrarProjeto() {
  useTitulo("Cadastrar projeto");
  const { id } = useParams();
  const navigate = useNavigate();
  const usuario = usuarioAtual();

  const [edital, setEdital] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  useEffect(() => {
    apiFetch(`/editais/${id}`)
      .then(setEdital)
      .catch((err) => setErro(err.message))
      .finally(() => setCarregando(false));
  }, [id]);

  // projeto, equipe e arquivos vão numa requisição só: ou tudo é criado, ou nada
  async function cadastrar({ dados, equipe, arquivosNovos }) {
    const formData = new FormData();
    formData.append(
      "dados",
      JSON.stringify({
        ...dados,
        edital_id: Number(id),
        membros: equipe.filter((m) => m.usuario_id && !m.eh_solicitante).map((m) => m.usuario_id),
      })
    );
    arquivosNovos.forEach((arquivo) => formData.append("arquivos", arquivo));
    await apiFetch("/projetos", { method: "POST", body: formData });
    navigate("/projetos", { state: { projetoCriado: true } });
  }

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "#fff" }}>
      <SideBar className="h-full flex-shrink-0" />
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 pt-6 pb-6 sm:px-8 has-[.rodape-fixo]:pb-0">
        <Header modo="voltar" voltarPara={`/editais/${id}`} />

        {carregando && <EsqueletoPagina secoes={3} />}
        {erro && <p className="mt-12 text-center text-red-600">{erro}</p>}

        {edital && (
          <>
            <IdentificacaoEdital edital={edital} variante="pagina" className="mb-6" />
            <CabecalhoPagina titulo="Cadastrar projeto">
              <AvisoPrazoSubmissao edital={edital} detalhado className="mt-4 w-fit text-sm" />
            </CabecalhoPagina>
            <FormularioProjeto
              inicial={{
                // quem cadastra é o solicitante e já faz parte da equipe
                equipe: [{ usuario_id: usuario.id, nome: usuario.nome, eh_solicitante: true }],
              }}
              nomeSolicitante={usuario.nome || "Você"}
              onEnviar={cadastrar}
              textoEnviar="Cadastrar projeto"
              bloqueado={edital.submissoes_abertas === false}
            />
          </>
        )}
      </main>
    </div>
  );
}
