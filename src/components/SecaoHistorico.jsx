import { useState, useRef } from "react";
import Selo from "./Selo.jsx";
import { EsqueletoLista } from "./Esqueleto.jsx";
import { Link } from "react-router-dom";
import { API_URL, baixarArquivo } from "../api/client.js";
import { avisar } from "./Avisos.jsx";
import {
  UserIcon, ShieldCheckIcon, ChatBubbleLeftRightIcon, ArrowUturnLeftIcon,
  TrashIcon, PaperAirplaneIcon, PaperClipIcon, XMarkIcon, StarIcon,
} from "@heroicons/react/24/solid";
import AvisoVazio from "./AvisoVazio.jsx";
import { formatarTamanho } from "../utils/formato.js";

const ICONE_CARGO = {
  GERENTE: ShieldCheckIcon,
  COLABORADOR: UserIcon,
};

function formatarDataHora(dataISO) {
  return new Date(dataISO).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}


function AvatarUsuario({ usuarioId, nome, tamanho = "h-7 w-7" }) {
  const [erro, setErro] = useState(false);

  if (erro || !usuarioId) {
    return (
      <span className={`flex ${tamanho} shrink-0 items-center justify-center rounded-full bg-primaria-fundo text-xs font-bold text-primaria`}>
        {nome?.charAt(0)?.toUpperCase() ?? "?"}
      </span>
    );
  }

  return (
    <img
      src={`${API_URL}/usuarios/${usuarioId}/foto`}
      alt={nome}
      onError={() => setErro(true)}
      className={`bg-primaria-fundo ${tamanho} shrink-0 rounded-full object-cover`}
    />
  );
}

function CabecalhoAutor({ usuarioId, nome, cargo, usuarioLogadoId, autorProjetoId }) {
  const ehAutorProjeto = usuarioId != null && usuarioId === autorProjetoId;
  const IconeCargo = ICONE_CARGO[cargo] ?? UserIcon;
  const destino = usuarioId === usuarioLogadoId ? "/perfil" : `/perfil/${usuarioId}`;

  return (
    <Link to={destino} className="flex cursor-pointer items-center gap-2 hover:opacity-80">
      <AvatarUsuario usuarioId={usuarioId} nome={nome} />
      <div>
        <span className="text-sm font-semibold text-texto">{nome}</span>
        {ehAutorProjeto ? (
          <Selo tom="alerta" Icone={StarIcon} className="ml-2">
            Autor
          </Selo>
        ) : (
          <Selo tom="marca" Icone={IconeCargo} className="ml-2 capitalize">
            {cargo?.toLowerCase()}
          </Selo>
        )}
      </div>
    </Link>
  );
}

// Só a equipe do projeto e os gerentes baixam anexos; os demais veem apenas o nome.
function AnexoChip({ item, projetoId, podeBaixar }) {
  if (!item.anexo_nome) return null;
  const conteudo = (
    <>
      <PaperClipIcon className="h-3.5 w-3.5 text-gray-500" />
      <span className="truncate">{item.anexo_nome}</span>
      {item.anexo_tamanho != null && (
        <span className="text-gray-500">({formatarTamanho(item.anexo_tamanho)})</span>
      )}
    </>
  );
  if (!podeBaixar) {
    return (
      <span
        title="Só a equipe do projeto e os gerentes podem baixar os anexos."
        className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-borda bg-cinza px-2 py-1 text-xs text-gray-500"
      >
        {conteudo}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() =>
        baixarArquivo(`/projetos/${projetoId}/historico/${item.id}/anexo`, item.anexo_nome).catch((err) =>
          avisar(err.message || "Não foi possível baixar o anexo.", "erro")
        )
      }
      className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-borda bg-cinza px-2 py-1 text-xs text-texto hover:border-primaria"
    >
      {conteudo}
    </button>
  );
}

function CampoComentario({ placeholder, enviando, aoEnviar, aoCancelar, autoFoco = false }) {
  const [texto, setTexto] = useState("");
  const [arquivo, setArquivo] = useState(null);
  const inputArquivoRef = useRef(null);

  async function confirmar() {
    if (!texto.trim()) return;
    await aoEnviar(texto.trim(), arquivo);
    setTexto("");
    setArquivo(null);
  }

  return (
    <div>
      <div className="flex items-center gap-2 border-b border-borda pb-1 transition focus-within:border-primaria">
        <input
          type="text"
          autoFocus={autoFoco}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && confirmar()}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-sm focus:outline-none"
        />
        <input
          ref={inputArquivoRef}
          type="file"
          className="hidden"
          onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          onClick={() => inputArquivoRef.current?.click()}
          className="shrink-0 cursor-pointer text-gray-500 transition hover:text-primaria"
          title="Anexar arquivo"
        >
          <PaperClipIcon className="h-4.5 w-4.5" />
        </button>
        <button
          type="button"
          onClick={confirmar}
          disabled={enviando || !texto.trim()}
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primaria text-white transition hover:bg-primaria-escura disabled:cursor-not-allowed disabled:opacity-40"
          title="Enviar"
        >
          {enviando ? (
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
          ) : (
            <PaperAirplaneIcon className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {arquivo && (
        <div className="mt-2 flex items-center gap-2 text-xs text-gray-500">
          <PaperClipIcon className="h-3.5 w-3.5" />
          <span className="truncate">{arquivo.name}</span>
          <button
            type="button"
            onClick={() => setArquivo(null)}
            className="cursor-pointer text-gray-500 hover:text-perigo"
            title="Remover anexo"
          >
            <XMarkIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {aoCancelar && (
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            onClick={aoCancelar}
            className="cursor-pointer rounded-md px-2 py-1 text-xs font-semibold text-gray-500 hover:bg-gray-100"
          >
            Cancelar
          </button>
        </div>
      )}
    </div>
  );
}

function ItemEvento({ item }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-primaria/30 bg-primaria/5 px-4 py-3">
      <ShieldCheckIcon className="h-8 w-8 shrink-0 text-primaria" />
      <span className="text-sm font-medium text-primaria-escura">{item.mensagem}</span>
      <span className="ml-auto shrink-0 text-xs text-gray-500">{formatarDataHora(item.criado_em)}</span>
    </div>
  );
}

function ItemComentario({ item, resposta, ehCriador, isGerente, usuarioLogadoId, projetoId, podeBaixarAnexos, autorProjetoId, onResponder, onExcluir, enviandoResposta }) {
  const [respondendo, setRespondendo] = useState(false);
  const [excluindoId, setExcluindoId] = useState(null);

  const podeExcluirComentario = isGerente || item.usuario_id === usuarioLogadoId;
  const podeExcluirResposta = resposta && (isGerente || resposta.usuario_id === usuarioLogadoId);

  async function handleExcluir(itemId) {
    if (!window.confirm("Excluir este item? Essa ação não pode ser desfeita.")) return;
    setExcluindoId(itemId);
    try {
      await onExcluir(itemId);
    } finally {
      setExcluindoId(null);
    }
  }

  return (
    <div className="rounded-lg border border-borda bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <CabecalhoAutor
          usuarioId={item.usuario_id}
          nome={item.usuario_nome}
          cargo={item.usuario_cargo}
          usuarioLogadoId={usuarioLogadoId}
          autorProjetoId={autorProjetoId}
        />
        <div className="flex shrink-0 items-center gap-3">
          {ehCriador && !resposta && !respondendo && (
            <button
              type="button"
              onClick={() => setRespondendo(true)}
              className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-primaria hover:underline"
            >
              <ArrowUturnLeftIcon className="h-3.5 w-3.5" />
              Responder
            </button>
          )}
          <span className="text-xs text-gray-500">{formatarDataHora(item.criado_em)}</span>
          {podeExcluirComentario && (
            <button
              type="button"
              onClick={() => handleExcluir(item.id)}
              disabled={excluindoId === item.id}
              className="cursor-pointer text-gray-300 transition hover:text-perigo disabled:cursor-not-allowed disabled:opacity-50"
              title="Excluir comentário"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <p className="mt-3 text-sm text-gray-700">{item.mensagem}</p>
      <AnexoChip item={item} projetoId={projetoId} podeBaixar={podeBaixarAnexos} />

      {respondendo && (
        <div className="mt-3">
          <CampoComentario
            placeholder="Escreva sua resposta..."
            enviando={enviandoResposta}
            autoFoco
            aoCancelar={() => setRespondendo(false)}
            aoEnviar={async (texto, arquivo) => {
              await onResponder(item.id, texto, arquivo);
              setRespondendo(false);
            }}
          />
        </div>
      )}

      {resposta && (
        <div className="mt-3 ml-6 rounded-lg border border-borda bg-cinza p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ArrowUturnLeftIcon className="h-3.5 w-3.5 shrink-0 text-gray-500" />
              <CabecalhoAutor
                usuarioId={resposta.usuario_id}
                nome={resposta.usuario_nome}
                cargo={resposta.usuario_cargo}
                usuarioLogadoId={usuarioLogadoId}
                autorProjetoId={autorProjetoId}
              />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-xs text-gray-500">{formatarDataHora(resposta.criado_em)}</span>
              {podeExcluirResposta && (
                <button
                  type="button"
                  onClick={() => handleExcluir(resposta.id)}
                  disabled={excluindoId === resposta.id}
                  className="cursor-pointer text-gray-300 transition hover:text-perigo disabled:cursor-not-allowed disabled:opacity-50"
                  title="Excluir resposta"
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <p className="mt-2 text-sm text-gray-700">{resposta.mensagem}</p>
          <AnexoChip item={resposta} projetoId={projetoId} podeBaixar={podeBaixarAnexos} />
        </div>
      )}
    </div>
  );
}

export default function SecaoHistorico({
  historico,
  carregando,
  podeComentar,
  ehCriador,
  isGerente,
  usuarioLogadoId,
  projetoId,
  podeBaixarAnexos = false,
  autorProjetoId,
  onComentar,
  onResponder,
  onExcluir,
}) {
  const [enviando, setEnviando] = useState(false);
  const [enviandoResposta, setEnviandoResposta] = useState(false);

  const itensLinhaDoTempo = historico
    .filter((h) => h.tipo === "evento" || h.tipo === "comentario")
    .sort((a, b) => new Date(b.criado_em) - new Date(a.criado_em));

  const respostasPorComentario = Object.fromEntries(
    historico.filter((h) => h.tipo === "resposta").map((r) => [r.resposta_a_id, r])
  );

  async function handleComentar(texto, arquivo) {
    setEnviando(true);
    try {
      await onComentar(texto, arquivo);
    } finally {
      setEnviando(false);
    }
  }

  async function handleResponder(comentarioId, texto, arquivo) {
    setEnviandoResposta(true);
    try {
      await onResponder(comentarioId, texto, arquivo);
    } finally {
      setEnviandoResposta(false);
    }
  }

  return (
    <section className="mt-6 rounded-xl border border-borda bg-cinza p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold text-texto">
        <ChatBubbleLeftRightIcon className="h-5 w-5 text-primaria" />
        Histórico e comentários
      </h2>

      {podeComentar && (
        <div className="mt-4">
          <CampoComentario
            placeholder="Escreva um comentário sobre o projeto..."
            enviando={enviando}
            aoEnviar={handleComentar}
          />
        </div>
      )}

      {carregando ? (
        <EsqueletoLista linhas={3} className="mt-5" />
      ) : itensLinhaDoTempo.length === 0 ? (
        <AvisoVazio mensagem="Nenhuma atividade registrada ainda." iconClassName="mt-6 mb-4" />
      ) : (
        <div className="mt-5 flex flex-col gap-3">
          {itensLinhaDoTempo.map((item) =>
            item.tipo === "evento" ? (
              <ItemEvento key={item.id} item={item} />
            ) : (
              <ItemComentario
                key={item.id}
                item={item}
                resposta={respostasPorComentario[item.id]}
                ehCriador={ehCriador}
                isGerente={isGerente}
                usuarioLogadoId={usuarioLogadoId}
                projetoId={projetoId}
                podeBaixarAnexos={podeBaixarAnexos}
                autorProjetoId={autorProjetoId}
                onResponder={handleResponder}
                onExcluir={onExcluir}
                enviandoResposta={enviandoResposta}
              />
            )
          )}
        </div>
      )}
    </section>
  );
}