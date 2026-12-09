import { useEffect, useRef, useState } from "react";
import {
  ArrowPathIcon,
  ClipboardDocumentCheckIcon,
  ListBulletIcon,
  SparklesIcon,
  UserIcon,
} from "@heroicons/react/24/outline";
import TituloSecao, { Subtitulo } from "./TituloSecao.jsx";
import { apiFetch } from "../../api/client.js";
import Selo from "../Selo.jsx";
import { avisar } from "../Avisos.jsx";
import {
  CRITERIOS_CURADORIA,
  RECOMENDACAO_IA,
  RESPOSTA_IA,
  RESULTADO_CURADORIA,
  criteriosAtendidosIA,
  resultadoCuradoria,
} from "../../constants/curadoria.js";

const INPUT =
  "mt-1 w-full rounded-md border border-borda bg-white px-3 py-2 text-sm text-texto outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30";

// Formulário do Procedimento de Curadoria e Elegibilidade (V2), com o guia da IA.
//   valor:        estado do formulário (ver curadoriaDe em EditalTriagemDetalhe)
//   onChange:     (novoValor) => void
//   registro:     curadoria já salva (responsável, cargo e data, gravados pelo servidor)
//   avaliacaoIA:  última avaliação do Gemini (edital.curadoria_ia) ou null
//   editalId:     sem ele (cadastro manual) o guia com IA fica indisponível
// O guia é gerado sozinho quando o edital chega à triagem (pipeline/cadastro); se
// ainda não existir ao abrir a página, a avaliação começa automaticamente.
export default function FormularioCuradoria({
  valor,
  onChange,
  registro,
  avaliacaoIA,
  onAvaliacaoIA,
  editalId,
  temAlteracoes,
  desabilitado,
}) {
  const responder = (chave, resposta) =>
    onChange({
      ...valor,
      // clicar de novo na resposta marcada desfaz a escolha
      criterios: { ...valor.criterios, [chave]: valor.criterios[chave] === resposta ? null : resposta },
    });

  // preenche só o que o gerente ainda não respondeu; "incerto" fica para ele decidir
  function usarRespostasDaIA() {
    const criterios = { ...valor.criterios };
    let preenchidos = 0;
    CRITERIOS_CURADORIA.forEach(({ chave }) => {
      const sugestao = avaliacaoIA?.criterios?.[chave]?.resposta;
      if (!criterios[chave] && (sugestao === "sim" || sugestao === "nao")) {
        criterios[chave] = sugestao;
        preenchidos += 1;
      }
    });
    const novo = { ...valor, criterios };
    if (!novo.motivo_reprovacao && avaliacaoIA?.motivo_reprovacao && resultadoCuradoria(novo) === "reprovado") {
      novo.motivo_reprovacao = avaliacaoIA.motivo_reprovacao;
    }
    onChange(novo);
    avisar(
      preenchidos > 0
        ? `${preenchidos} ${preenchidos === 1 ? "critério preenchido" : "critérios preenchidos"} com a sugestão da IA. Confira antes de salvar.`
        : "Nenhum critério em branco com sugestão clara da IA."
    );
  }

  return (
    <section className="rounded-xl border border-borda bg-cinza p-6">
      <TituloSecao Icone={ClipboardDocumentCheckIcon} titulo="Avaliação" />

      {registro?.responsavel && (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-500">
          <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Avaliado por {registro.responsavel}
          {registro.cargo && ` (${registro.cargo})`}
          {registro.data_avaliacao && ` em ${registro.data_avaliacao}`}
        </p>
      )}

      <div className="mt-5">
        <GuiaIA
          avaliacao={avaliacaoIA}
          editalId={editalId}
          temAlteracoes={temAlteracoes}
          desabilitado={desabilitado}
          onAvaliacao={onAvaliacaoIA}
          onUsarRespostas={usarRespostasDaIA}
        />
      </div>

      {/* 4. Critérios eliminatórios */}
      <div className="mt-6">
        <Subtitulo Icone={ListBulletIcon}>Formulário</Subtitulo>
        <ol className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 xl:grid-cols-2">
          {CRITERIOS_CURADORIA.map(({ chave, pergunta }, i) => {
            const resposta = valor.criterios[chave];
            const ia = avaliacaoIA?.criterios?.[chave];
            return (
              <li key={chave} className="flex flex-col rounded-lg border border-borda bg-white p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <p className="text-sm font-medium text-texto">
                    <span className="mr-1 text-gray-400">{i + 1}.</span>
                    {pergunta}
                  </p>
                  <div role="radiogroup" aria-label={pergunta} className="flex shrink-0 gap-2">
                    {[
                      ["sim", "Sim", "border-green-500 bg-green-50 text-green-800"],
                      ["nao", "Não", "border-red-500 bg-red-50 text-red-800"],
                    ].map(([opcao, rotulo, ativo]) => (
                      <button
                        key={opcao}
                        type="button"
                        role="radio"
                        aria-checked={resposta === opcao}
                        onClick={() => responder(chave, opcao)}
                        className={
                          "w-16 cursor-pointer rounded-md border px-3 py-1.5 text-sm font-semibold transition " +
                          (resposta === opcao ? ativo : "border-borda bg-white text-gray-500 hover:bg-gray-50")
                        }
                      >
                        {rotulo}
                      </button>
                    ))}
                  </div>
                </div>
                {/* sugestões da IA alinhadas no rodapé dos cartões de uma mesma linha */}
                {ia && (
                  <div className="mt-auto pt-3">
                    <IconeRespostaIA resposta={ia.resposta} justificativa={ia.justificativa} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>

    </section>
  );
}

function GuiaIA({ avaliacao, editalId, temAlteracoes, desabilitado, onAvaliacao, onUsarRespostas }) {
  const [avaliando, setAvaliando] = useState(false);
  const [erro, setErro] = useState("");
  const tentouSozinho = useRef(false);

  async function avaliar() {
    setErro("");
    setAvaliando(true);
    try {
      const res = await apiFetch(`/triagem/editais/${editalId}/curadoria/ia`, { method: "POST" });
      onAvaliacao(res);
      avisar("Avaliação da IA concluída.");
    } catch (err) {
      setErro(err.message);
    } finally {
      setAvaliando(false);
    }
  }

  // edital ainda sem guia (ex.: chegou antes desta função ou a IA falhou): avalia uma vez ao abrir
  useEffect(() => {
    if (!editalId || avaliacao || tentouSozinho.current) return;
    tentouSozinho.current = true;
    avaliar();
  }, [editalId, avaliacao]); // eslint-disable-line react-hooks/exhaustive-deps

  const recomendacao = avaliacao && RECOMENDACAO_IA[avaliacao.recomendacao];
  const avisos = Array.isArray(avaliacao?.avisos) ? avaliacao.avisos : [];

  return (
    <div className="flex h-full flex-col">
      <Subtitulo Icone={SparklesIcon}>Guia com IA</Subtitulo>
      {/* caixa branca com o card do resultado (na cor da recomendação) e os botões abaixo dele */}
      <div className="mt-3 flex flex-1 flex-col rounded-lg border border-borda bg-white p-4">
      {!editalId ? (
        <p className="text-sm text-gray-600">
          Disponível depois que o edital for salvo nos pendentes.
        </p>
      ) : avaliando ? (
        <p className="text-sm text-gray-600" role="status">
          <ArrowPathIcon className="mr-1.5 inline h-4 w-4 animate-spin align-[-3px] text-primaria" aria-hidden="true" />
          O Gemini está lendo o edital e avaliando os critérios. Pode levar até 2 minutos; você pode ir
          preenchendo o formulário enquanto isso.
        </p>
      ) : !avaliacao ? (
        <p className="text-sm text-gray-600">
          O Gemini lê o edital e indica, em cada critério abaixo, se ele é atendido (✓) ou não (✗), com a
          justificativa. É só um apoio: a decisão é sua.
        </p>
      ) : (
        <div
          className={
            "flex items-start gap-4 rounded-lg border p-4 " +
            (recomendacao ? recomendacao.fundo : "border-borda bg-cinza")
          }
        >
          {recomendacao && (
            <recomendacao.Icone className={`h-14 w-14 shrink-0 ${recomendacao.cor}`} aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">
              {recomendacao?.texto}
              <span className="ml-2 font-normal text-texto/60">
                {criteriosAtendidosIA(avaliacao)} de {CRITERIOS_CURADORIA.length} critérios atendidos
                {avaliacao.motivo_reprovacao && ` · motivo sugerido: ${avaliacao.motivo_reprovacao}`}
              </span>
            </p>
            {avaliacao.parecer && <p className="mt-2 text-texto/85">{avaliacao.parecer}</p>}
            {avisos.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-xs text-amber-800">
                {avisos.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            )}
            {avaliacao.gerado_em && (
              <p className="mt-2 text-xs text-texto/60">
                Avaliado em {new Date(avaliacao.gerado_em).toLocaleString("pt-BR")}
                {avaliacao.modelo && ` · ${avaliacao.modelo}`}
              </p>
            )}
          </div>
        </div>
      )}

      {erro && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {erro}
        </p>
      )}

      {editalId && (
        <div className="mt-auto flex flex-wrap justify-end gap-2 pt-4">
          {avaliacao && (
            <button
              type="button"
              onClick={onUsarRespostas}
              disabled={avaliando || desabilitado}
              className="cursor-pointer rounded-md border border-primaria bg-white px-3 py-1.5 text-sm font-semibold text-primaria transition hover:bg-primaria/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Usar respostas da IA
            </button>
          )}
          <button
            type="button"
            onClick={avaliar}
            disabled={avaliando || desabilitado || temAlteracoes}
            title={temAlteracoes ? "Salve as alterações antes: a IA usa os dados salvos do edital" : undefined}
            className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-primaria bg-primaria px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-primaria-escura disabled:cursor-not-allowed disabled:opacity-50"
          >
            {avaliacao ? <ArrowPathIcon className="h-4 w-4" /> : <SparklesIcon className="h-4 w-4" />}
            {avaliando ? "Avaliando..." : avaliacao ? "Avaliar de novo" : "Tentar de novo"}
          </button>
        </div>
      )}
      </div>
    </div>
  );
}

// Sugestão da IA em um critério: ✓, ✗ ou ? seguido da justificativa.
function IconeRespostaIA({ resposta, justificativa }) {
  const r = RESPOSTA_IA[resposta] || RESPOSTA_IA.incerto;
  return (
    // `relative`: o texto sr-only (absoluto) fica preso aqui e não estica a página
    <div className={`relative flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${r.fundo}`}>
      <r.Icone className={`h-4 w-4 shrink-0 ${r.cor}`} aria-hidden="true" />
      <p className="min-w-0">
        <span className="sr-only">Sugestão da IA: {r.texto}. </span>
        {justificativa}
      </p>
    </div>
  );
}

// Resultado da etapa (mostrado no rodapé da página): aprovada, reprovada ou
// quantos critérios faltam responder.
export function SeloResultadoCuradoria({ curadoria }) {
  const resultado = resultadoCuradoria(curadoria);
  const respondidos = CRITERIOS_CURADORIA.filter((c) => curadoria.criterios[c.chave]).length;
  const texto =
    resultado === "incompleto"
      ? `Curadoria: ${respondidos} de ${CRITERIOS_CURADORIA.length} critérios`
      : RESULTADO_CURADORIA[resultado].texto;
  return (
    <Selo tom={RESULTADO_CURADORIA[resultado].tom} tamanho="md" ponto>
      {texto}
    </Selo>
  );
}
