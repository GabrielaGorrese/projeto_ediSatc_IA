import { useState } from "react";
import { UserIcon, ShieldCheckIcon, ChatBubbleLeftRightIcon, ArrowUturnLeftIcon } from "@heroicons/react/24/solid";
import AvisoVazio from "./AvisoVazio.jsx";

const ICONE_CARGO = {
  GERENTE: ShieldCheckIcon,
  COLABORADOR: UserIcon,
};

function formatarDataHora(dataISO) {
  return new Date(dataISO).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ItemEvento({ item }) {
  return (
    <div className="flex items-center gap-2 py-2 pl-1 text-xs text-gray-400">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gray-300" />
      <span>{item.mensagem}</span>
      <span className="ml-auto shrink-0">{formatarDataHora(item.criado_em)}</span>
    </div>
  );
}

function ItemComentario({ item, resposta, ehCriador, onResponder, enviandoResposta }) {
  const [respondendo, setRespondendo] = useState(false);
  const [textoResposta, setTextoResposta] = useState("");
  const IconeCargo = ICONE_CARGO[item.usuario_cargo] ?? UserIcon;

  async function confirmarResposta() {
    if (!textoResposta.trim()) return;
    await onResponder(item.id, textoResposta.trim());
    setTextoResposta("");
    setRespondendo(false);
  }

  return (
    <div className="rounded-lg border border-borda bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#EEF1EC] text-xs font-bold text-[#348953]">
            {item.usuario_nome?.charAt(0)?.toUpperCase() ?? "?"}
          </span>
          <div>
            <span className="text-sm font-semibold text-[#2C382D]">{item.usuario_nome}</span>
            <span className="ml-2 inline-flex items-center gap-1 rounded-md border border-[#348953]/25 bg-[#348953]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#2C6B41]">
              <IconeCargo className="h-3 w-3" />
              {item.usuario_cargo}
            </span>
          </div>
        </div>
        <span className="shrink-0 text-xs text-gray-400">{formatarDataHora(item.criado_em)}</span>
      </div>

      <p className="mt-3 text-sm text-gray-700">{item.mensagem}</p>

      {ehCriador && !resposta && (
        <div className="mt-3">
          {!respondendo ? (
            <button
              type="button"
              onClick={() => setRespondendo(true)}
              className="flex items-center gap-1 text-xs font-semibold text-[#348953] hover:underline"
            >
              <ArrowUturnLeftIcon className="h-3.5 w-3.5" />
              Responder
            </button>
          ) : (
            <div className="mt-2 flex flex-col gap-2">
              <textarea
                value={textoResposta}
                onChange={(e) => setTextoResposta(e.target.value)}
                rows={2}
                placeholder="Escreva sua resposta..."
                className="w-full rounded-md border border-borda p-2 text-sm focus:border-[#348953] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => { setRespondendo(false); setTextoResposta(""); }}
                  className="rounded-md px-3 py-1.5 text-xs font-semibold text-gray-500 hover:bg-gray-100"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmarResposta}
                  disabled={enviandoResposta || !textoResposta.trim()}
                  className="rounded-md bg-[#348953] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2c7546] disabled:opacity-50"
                >
                  {enviandoResposta ? "Enviando..." : "Enviar"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {resposta && (
        <div className="mt-3 ml-6 rounded-lg border border-borda bg-cinza p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ArrowUturnLeftIcon className="h-3.5 w-3.5 text-gray-400" />
              <span className="text-xs font-semibold text-[#2C382D]">{resposta.usuario_nome}</span>
              <span className="rounded-md border border-[#348953]/25 bg-[#348953]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#2C6B41]">
                autor do projeto
              </span>
            </div>
            <span className="text-xs text-gray-400">{formatarDataHora(resposta.criado_em)}</span>
          </div>
          <p className="mt-2 text-sm text-gray-700">{resposta.mensagem}</p>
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
  onComentar,
  onResponder,
}) {
  const [novoComentario, setNovoComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviandoResposta, setEnviandoResposta] = useState(false);

  const comentarios = historico.filter((h) => h.tipo === "comentario");
  const respostasPorComentario = Object.fromEntries(
    historico.filter((h) => h.tipo === "resposta").map((r) => [r.resposta_a_id, r])
  );
  const eventos = historico.filter((h) => h.tipo === "evento");

  async function handleEnviarComentario() {
    if (!novoComentario.trim()) return;
    setEnviando(true);
    try {
      await onComentar(novoComentario.trim());
      setNovoComentario("");
    } finally {
      setEnviando(false);
    }
  }

  async function handleResponder(comentarioId, mensagem) {
    setEnviandoResposta(true);
    try {
      await onResponder(comentarioId, mensagem);
    } finally {
      setEnviandoResposta(false);
    }
  }

  return (
    <div className="border-t border-borda pt-6">
      <h3 className="flex items-center gap-2 text-lg font-bold text-[#2C382D]">
        <ChatBubbleLeftRightIcon className="h-5 w-5 text-[#348953]" />
        Histórico e comentários
      </h3>

      {carregando ? (
        <p className="mt-4 text-sm text-gray-400">Carregando histórico...</p>
      ) : historico.length === 0 ? (
        <AvisoVazio mensagem="Nenhuma atividade registrada ainda." iconClassName="mt-6 mb-4" />
      ) : (
        <div className="mt-4 flex flex-col gap-3 ">
          {eventos.length > 0 && (
            <div className="rounded-lg border border-borda bg-cinza px-3">
              {eventos.map((ev) => (
                <ItemEvento key={ev.id} item={ev} />
              ))}
            </div>
          )}

          

          {comentarios.map((c) => (
            <ItemComentario
              key={c.id}
              item={c}
              resposta={respostasPorComentario[c.id]}
              ehCriador={ehCriador}
              onResponder={handleResponder}
              enviandoResposta={enviandoResposta}
            />
          ))}
        </div>
      )}

      {podeComentar && (
        <div className="mt-5 flex flex-col gap-2">
          <textarea
            value={novoComentario}
            onChange={(e) => setNovoComentario(e.target.value)}
            rows={3}
            placeholder="Escreva um comentário sobre o projeto..."
            className="w-full rounded-md border border-borda p-3 text-sm focus:border-[#348953] focus:outline-none"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleEnviarComentario}
              disabled={enviando || !novoComentario.trim()}
              className="rounded-md bg-[#348953] px-4 py-2 text-sm font-semibold text-white hover:bg-[#2c7546] disabled:opacity-50"
            >
              {enviando ? "Enviando..." : "Comentar"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}