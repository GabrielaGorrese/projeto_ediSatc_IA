import { avisar } from "./Avisos.jsx";
import { apiFetch } from "../api/client.js";

import { useState, useRef, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FolderPlusIcon, EllipsisVerticalIcon, EyeIcon, TrashIcon, CalendarIcon, ClockIcon, PencilSquareIcon } from "@heroicons/react/24/solid";
import PerguntaModal from "./PerguntaModal";
import IdentificacaoEdital from "./IdentificacaoEdital.jsx";
import Selo, { tomDoPrazo, classesDoTom } from "./Selo.jsx";

function parseData(valor) {
  if (!valor || valor === "--") return null;
  const m = String(valor).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  const d = new Date(valor);
  return isNaN(d) ? null : d;
}

function formatarData(valor) {
  const d = parseData(valor);
  return d ? d.toLocaleDateString("pt-BR") : "—";
}

function statusEdital(prazoFinal) {
  const d = parseData(prazoFinal);
  if (!d) return "Sem prazo";
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return d >= hoje ? "A vencer" : "Vencido";
}

function diasRestantes(prazoFinal) {
  const d = parseData(prazoFinal);
  if (!d) return null;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const diff = Math.ceil((d - hoje) / (1000 * 60 * 60 * 24));
  return diff;
}

function textoUrgencia(dias, status) {
  if (status === "Sem prazo") return "Sem prazo";
  if (dias === null) return status;
  if (dias < 0) return "Vencido";
  if (dias === 0) return "Vence hoje";
  if (dias === 1) return "Vence amanhã";
  if (dias <= 15) return `Vence em ${dias} dias`;
  return "A vencer";
}

// Prazo para submeter projetos: o que vencer primeiro entre o prazo interno
// (15 dias após o edital ser aceito) e o prazo oficial. Calculado pela API;
// editais sem ele (ex.: em triagem) usam o prazo oficial.
function prazoSubmissao(edital) {
  return edital?.prazo_submissao || edital?.prazo_final;
}

function textoDiasRestantes(dias) {
  if (dias === 0) return "hoje";
  if (dias === 1) return "amanhã";
  return `faltam ${dias} dias`;
}

// Destaque do prazo de submissão de projetos: versão `compacto` no topo do card;
// a completa na página do edital e no cadastro de projeto.
function AvisoPrazoSubmissao({ edital, detalhado = false, compacto = false, className = "" }) {
  if (!edital?.prazo_submissao) return null;
  const dias = diasRestantes(edital.prazo_submissao);
  const encerrado = edital.submissoes_abertas === false || dias < 0;
  const tom = encerrado ? "neutro" : tomDoPrazo(dias);
  const prazoInternoVale = edital.prazo_interno === edital.prazo_submissao;

  if (compacto) {
    // só a data (dd/mm) e os dias que faltam; a explicação completa fica no title
    const dataCurta = edital.prazo_submissao.slice(0, 5);
    const falta = dias === 0 ? "hoje" : dias === 1 ? "amanhã" : `${dias} dias`;
    const origem = prazoInternoVale ? "prazo interno de 15 dias após a aprovação" : "prazo oficial do edital";
    return (
      <Selo
        tom={tom}
        tamanho="md"
        Icone={ClockIcon}
        title={
          encerrado
            ? `Submissões encerradas em ${edital.prazo_submissao}`
            : `Submeta projetos até ${edital.prazo_submissao} (${origem})`
        }
        className={className}
      >
        {encerrado ? (
          <span>Encerrado · <strong>{dataCurta}</strong></span>
        ) : (
          <span>
            <strong>{dataCurta}</strong> · {falta}
          </span>
        )}
      </Selo>
    );
  }

  return (
    <div className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${classesDoTom(tom)} ${className}`}>
      <ClockIcon className="mt-px h-4 w-4 shrink-0" />
      <div>
        {encerrado ? (
          <p>
            Submissões de projetos encerradas em <strong>{edital.prazo_submissao}</strong>.
          </p>
        ) : (
          <p>
            Submeta seu projeto até <strong>{edital.prazo_submissao}</strong> ({textoDiasRestantes(dias)}).
          </p>
        )}
        {detalhado && (
          <p className="mt-0.5 opacity-80">
            {prazoInternoVale
              ? "Prazo interno: 15 dias após a aprovação do edital."
              : "Prazo oficial do edital, anterior ao prazo interno de 15 dias após a aprovação."}
          </p>
        )}
      </div>
    </div>
  );
}

function CategoriaTag({ children }) {
  return (
    <span className="inline-block rounded border border-primaria-clara bg-primaria-suave/25 px-3 py-1 text-xs font-bold tracking-wide text-primaria">
      {children}
    </span>
  );
}

export default function EditalCard({ edital, novo = false, modo = "completo", onRemovido }) {
  const navigate = useNavigate();
  const status = statusEdital(prazoSubmissao(edital));
  const encerrado = modo === "vencido" || status === "Vencido";
  const dias = diasRestantes(prazoSubmissao(edital));
  const [deletando, setDeletando] = useState(false);
  const [modalDeletarAberto, setModalDeletarAberto] = useState(false);

  const usuario = useMemo(
    () => JSON.parse(localStorage.getItem("usuario") || "{}"),
    []
  );
  const isGerente = usuario?.cargo === "GERENTE";

  const [menuAberto, setMenuAberto] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    function handleClickFora(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuAberto(false);
      }
    }
    document.addEventListener("mousedown", handleClickFora);
    return () => document.removeEventListener("mousedown", handleClickFora);
  }, []);

  // =======================================
  //                DELETAR
  // =======================================

  function handleDeletar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);

    if (deletando) return;
    setModalDeletarAberto(true);
  }

  async function confirmarDelecao() {
    setModalDeletarAberto(false);
    setDeletando(true);

    try {
      await apiFetch(`/editais/${edital.id}`, {
        method: "DELETE",
      });
      onRemovido?.(edital.id);
    } catch (err) {
      console.error("Erro ao deletar edital:", err);
      avisar("Não foi possível deletar o edital. Tente novamente.", "erro");
    } finally {
      setDeletando(false);
    }
  }

  // =======================================
  //                OUTROS
  // =======================================

  function handleAbrirMenu(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto((prev) => !prev);
  }

  function handleEditar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);
    navigate(`/editais/${edital.id}/editar`);
  }

  function handleAcessarDetalhes(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);
    navigate(`/editais/${edital.id}`);
  }

  function handleEnviarProjeto(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);
    navigate(`/editais/${edital.id}/cadastrar-projeto`);
  }

  return (
    <>
    {/* O card inteiro é clicável por um link "esticado" sobre ele (em vez de um <a>
        envolvendo tudo, que deixaria links/botões dentro de outro link). Os controles
        ficam acima dele com `relative z-10`. */}
    <div
      className={
        "relative flex h-full flex-col rounded-xl border bg-white p-5 shadow-sm transition hover:border-primaria hover:shadow-md " +
        (novo ? "border-primaria" : "border-borda")
      }
    >
      <Link
        to={`/editais/${edital.id}`}
        aria-label={`Ver edital ${edital.codigo ? `N° ${edital.codigo}` : edital.titulo}`}
        className="absolute inset-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaria"
      />
      <div className="flex items-start justify-between gap-2">
        {edital.prazo_submissao ? (
          <AvisoPrazoSubmissao edital={edital} compacto />
        ) : (
          <Selo tom={status === "Sem prazo" ? "neutro" : tomDoPrazo(dias, encerrado)} tamanho="md" ponto>
            {textoUrgencia(dias, status)}
          </Selo>
        )}

        <div className="relative z-10 flex items-center gap-1">
          {novo && (
            <Selo tom="marca">Novo</Selo>
          )}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="Mais opções"
              onClick={handleAbrirMenu}
              className="rounded-full p-1 transition hover:bg-gray-100"
            >
              <EllipsisVerticalIcon className="h-5 w-5 text-gray-500" />
            </button>

            {menuAberto && (
              <div className="absolute right-0 top-full mt-2 z-50 min-w-[210px] rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
                <button
                  type="button"
                  onClick={handleAcessarDetalhes}
                  className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-texto-suave hover:bg-texto-suave/10"
                >
                  <EyeIcon className="text-texto-suave mr-2 inline size-4" />
                  Acessar detalhes
                </button>

                {!encerrado && (
                  <button
                    type="button"
                    onClick={handleEnviarProjeto}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-texto-suave hover:bg-texto-suave/10"
                  >
                    <FolderPlusIcon className="text-texto-suave mr-2 inline size-4" />
                    Submeter projeto
                  </button>
                )}

                {isGerente && <div className="my-1 h-px bg-gray-200" />}

                {isGerente && (
                  <button
                    type="button"
                    onClick={handleEditar}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-texto-suave hover:bg-texto-suave/10"
                  >
                    <PencilSquareIcon className="text-texto-suave mr-2 inline size-4" />
                    Editar edital
                  </button>
                )}

                {isGerente && (
                  <button
                    type="button"
                    onClick={handleDeletar}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-perigo hover:bg-perigo/10"
                  >
                    <TrashIcon className="text-perigo mr-2 inline size-4" />
                    {deletando ? "Deletando..." : "Deletar"}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col">
        <IdentificacaoEdital edital={edital} className="mt-4" />
        {edital.resumo && (
          <p className="mt-2 text-xs leading-relaxed text-gray-500 line-clamp-3">{edital.resumo}</p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-300 pt-4">
        <div className="flex items-center gap-3">
          {edital.tag && <CategoriaTag>{edital.tag}</CategoriaTag>}
          <span className="flex items-center gap-1.5 text-xs text-gray-500" title="Prazo oficial do edital">
            <CalendarIcon className="h-3.5 w-3.5" />
            {parseData(edital.prazo_final)
              ? `Prazo do edital: ${formatarData(edital.prazo_final)}`
              : "Prazo do edital não informado"}
          </span>
        </div>

        {!encerrado && (
          <Link
            to={`/editais/${edital.id}/cadastrar-projeto`}
            className="relative z-10 ml-auto inline-flex items-center gap-1.5 rounded-lg border border-primaria bg-primaria px-3 py-1.5 text-xs font-semibold text-white transition hover:border-primaria-escura hover:bg-primaria-escura"
          >
            <FolderPlusIcon className="h-4 w-4" />
            Submeter projeto
          </Link>
        )}
      </div>
    </div>

    <PerguntaModal
      aberto={modalDeletarAberto}
      tipo="confirmacao"
      titulo="Deletar edital?"
      mensagem="Tem certeza que deseja deletar este edital? Todos os projetos associados serão perdidos."
      textoConfirmar="Deletar"
      textoCancelar="Não deletar"
      aoConfirmar={confirmarDelecao}
      aoFechar={() => setModalDeletarAberto(false)}
    />

    </>
  );
}

export { parseData, formatarData, statusEdital, diasRestantes, prazoSubmissao, AvisoPrazoSubmissao, CategoriaTag };