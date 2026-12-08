import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import useTitulo from "../hooks/useTitulo.js";
import { apiFetch } from "../api/client.js";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import IdentificacaoEdital from "../components/IdentificacaoEdital.jsx";
import { CabecalhoPagina } from "../components/Secao.jsx";
import { EsqueletoPagina } from "../components/Esqueleto.jsx";
import FormularioProjeto from "../components/projeto/FormularioProjeto.jsx";

export default function EditarProjeto() {
  useTitulo("Editar projeto");
  const { id } = useParams();
  const navigate = useNavigate();

  const [projeto, setProjeto] = useState(null);
  const [edital, setEdital] = useState(null);
  const [inicial, setInicial] = useState(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    async function carregar() {
      try {
        const p = await apiFetch(`/projetos/${id}`);
        const [ed, membros, arquivos] = await Promise.all([
          apiFetch(`/editais/${p.edital_id}`),
          apiFetch(`/projetos/${id}/membros`),
          apiFetch(`/projetos/${id}/arquivos`),
        ]);
        setProjeto(p);
        setEdital(ed);
        setInicial({
          nome: p.nome,
          descricao: p.descricao || "",
          // projetos antigos podem não ter o vínculo (coordenador_id nulo)
          coordenador: p.coordenador ? { id: p.coordenador_id ?? undefined, nome: p.coordenador } : null,
          previsaoInicio: p.previsao_inicio || "",
          previsaoTermino: p.previsao_termino || "",
          valor: p.valor,
          repasseRecurso: p.repasse_recurso || "",
          ods: p.ods || [],
          areasInteresse: p.areas_interesse || [],
          equipe: membros.map((m) => ({ id: m.id, usuario_id: m.usuario_id, nome: m.nome, eh_solicitante: m.eh_solicitante })),
          arquivos,
        });
      } catch (err) {
        setErro(err.message);
      }
    }
    carregar();
  }, [id]);

  async function salvar({ dados, equipe, arquivosNovos, arquivosRemovidos }) {
    await apiFetch(`/projetos/${id}`, { method: "PUT", body: JSON.stringify(dados) });

    const idsOriginais = new Set(inicial.equipe.map((m) => m.usuario_id));
    const idsAtuais = new Set(equipe.map((m) => m.usuario_id));
    await Promise.all([
      ...equipe
        .filter((m) => m.usuario_id && !idsOriginais.has(m.usuario_id))
        .map((m) =>
          apiFetch(`/projetos/${id}/membros`, { method: "POST", body: JSON.stringify({ usuario_id: m.usuario_id }) })
        ),
      ...inicial.equipe
        .filter((m) => !idsAtuais.has(m.usuario_id))
        .map((m) => apiFetch(`/projetos/${id}/membros/${m.id}`, { method: "DELETE" })),
    ]);

    if (arquivosNovos.length > 0) {
      const formData = new FormData();
      arquivosNovos.forEach((arquivo) => formData.append("arquivos", arquivo));
      await apiFetch(`/projetos/${id}/arquivos/upload`, { method: "POST", body: formData });
    }
    await Promise.all(
      arquivosRemovidos.map((arquivoId) => apiFetch(`/projetos/${id}/arquivos/${arquivoId}`, { method: "DELETE" }))
    );

    navigate(`/projetos/${id}`, { state: { projetoEditado: true } });
  }

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "#fff" }}>
      <SideBar className="h-full flex-shrink-0" />
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 pt-6 pb-6 sm:px-8 has-[.rodape-fixo]:pb-0">
        <Header modo="voltar" voltarPara={`/projetos/${id}`} />

        {!inicial && !erro && <EsqueletoPagina secoes={3} />}
        {erro && <p className="mt-12 text-center text-red-600">{erro}</p>}

        {inicial && (
          <>
            <IdentificacaoEdital edital={edital} variante="pagina" className="mb-6" />
            <CabecalhoPagina titulo="Editar projeto" />
            <FormularioProjeto
              inicial={inicial}
              nomeSolicitante={projeto.solicitante_nome || "—"}
              onEnviar={salvar}
              textoEnviar="Salvar alterações"
              textoEnviando="Salvando..."
            />
          </>
        )}
      </main>
    </div>
  );
}
