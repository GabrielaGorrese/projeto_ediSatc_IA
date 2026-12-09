import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import useTitulo from "../hooks/useTitulo.js";
import { apiFetch, usuarioAtual } from "../api/client.js";
import LayoutPagina from "../components/LayoutPagina.jsx";
import Header from "../components/Header.jsx";
import CabecalhoEdital from "../components/CabecalhoEdital.jsx";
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
    <LayoutPagina cabecalho={<Header modo="voltar" voltarPara={`/editais/${id}`} faixa />}>

        {carregando && <EsqueletoPagina secoes={3} />}
        {erro && <p className="mt-12 text-center text-red-600">{erro}</p>}

        {edital && (
          <>
            <CabecalhoEdital edital={edital} />
            <CabecalhoPagina titulo="Cadastrar projeto" className="mt-8 border-t border-borda pt-8" />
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
      </LayoutPagina>
  );
}
