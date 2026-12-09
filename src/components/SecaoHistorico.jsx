import { useState } from "react";
import { Link } from "react-router-dom";
import Selo from "./Selo.jsx";
import { EsqueletoLista } from "./Esqueleto.jsx";
import AvisoVazio from "./AvisoVazio.jsx";
import { API_URL, baixarArquivo } from "../api/client.js";
import { avisar } from "./Avisos.jsx";
import { cargoDe } from "../constants/cargos.js";
import { formatarTamanho } from "../utils/formato.js";
import { ShieldCheckIcon, PaperClipIcon, ArrowDownTrayIcon } from "@heroicons/react/24/solid";
import {
  ClockIcon as IconeHistorico,
  ExclamationCircleIcon as IconeSolicitacao,
  ArrowPathIcon as IconeReenvio,
} from "@heroicons/react/24/outline";

function formatarDataHora(dataISO) {
  return new Date(dataISO).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

function AvatarUsuario({ usuarioId, nome }) {
  const [erro, setErro] = useState(false);
  if (erro || !usuarioId) {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primaria-fundo text-xs font-bold text-primaria">
        {nome?.charAt(0)?.toUpperCase() ?? "?"}
      </span>
    );
  }
  return (
    <img
      src={`${API_URL}/usuarios/${usuarioId}/foto`}
      alt=""
      onError={() => setErro(true)}
      className="h-7 w-7 shrink-0 rounded-full bg-primaria-fundo object-cover"
    />
  );
}

function Autor({ item, usuarioLogadoId }) {
  if (!item.usuario_id) return <span className="text-sm font-semibold text-texto">{item.usuario_nome || "Usuário removido"}</span>;
  const cargo = cargoDe(item.usuario_cargo);
  return (
    <Link
      to={item.usuario_id === usuarioLogadoId ? "/perfil" : `/perfil/${item.usuario_id}`}
      className="flex min-w-0 items-center gap-2 hover:opacity-80"
    >
      <AvatarUsuario usuarioId={item.usuario_id} nome={item.usuario_nome} />
      <span className="truncate text-sm font-semibold text-texto">{item.usuario_nome}</span>
      <Selo tom="marca" Icone={cargo.Icone}>
        {cargo.nome}
      </Selo>
    </Link>
  );
}

function Anexos({ item, projetoId }) {
  if (!item.anexos?.length) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {item.anexos.map((a) => (
        <li key={a.id}>
          <button
            type="button"
            onClick={() =>
              baixarArquivo(`/projetos/${projetoId}/historico/anexos/${a.id}`, a.nome_arquivo).catch((err) =>
                avisar(err.message || "Não foi possível baixar o anexo.", "erro")
              )
            }
            className="inline-flex max-w-72 cursor-pointer items-center gap-1.5 rounded-md border border-borda bg-white px-2.5 py-1.5 text-xs text-texto transition hover:border-primaria"
          >
            <PaperClipIcon className="h-3.5 w-3.5 shrink-0 text-icone" />
            <span className="truncate font-semibold">{a.nome_arquivo}</span>
            {a.tamanho_bytes != null && <span className="shrink-0 text-gray-500">{formatarTamanho(a.tamanho_bytes)}</span>}
            <ArrowDownTrayIcon className="h-3.5 w-3.5 shrink-0 text-icone" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function ItemEvento({ item }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-primaria/30 bg-primaria/5 px-4 py-3">
      <ShieldCheckIcon className="h-6 w-6 shrink-0 text-primaria" />
      <span className="text-sm font-medium text-primaria-escura">{item.mensagem}</span>
      <span className="ml-auto shrink-0 text-xs text-gray-500">{formatarDataHora(item.criado_em)}</span>
    </div>
  );
}

// Solicitação de alterações (gerente) ou reenvio (equipe): mensagem e anexos.
const ESTILO = {
  solicitacao: {
    titulo: "Alterações solicitadas",
    Icone: IconeSolicitacao,
    caixa: "border-sky-300 bg-sky-50",
    cabecalho: "text-sky-900",
  },
  reenvio: {
    titulo: "Projeto submetido novamente",
    Icone: IconeReenvio,
    caixa: "border-borda bg-white",
    cabecalho: "text-primaria-escura",
  },
};

function ItemMensagem({ item, usuarioLogadoId, projetoId, atual }) {
  const estilo = ESTILO[item.tipo];
  return (
    <article className={`rounded-lg border p-4 ${estilo.caixa}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={`flex items-center gap-2 text-sm font-bold ${estilo.cabecalho}`}>
          <estilo.Icone className="h-5 w-5 shrink-0" aria-hidden="true" />
          {estilo.titulo}
          {atual && <Selo tom="info">Aguardando a equipe</Selo>}
        </p>
        <span className="text-xs text-gray-500">{formatarDataHora(item.criado_em)}</span>
      </div>
      <div className="mt-3">
        <Autor item={item} usuarioLogadoId={usuarioLogadoId} />
      </div>
      {item.mensagem ? (
        <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-gray-700">{item.mensagem}</p>
      ) : (
        <p className="mt-3 text-sm italic text-gray-500">Sem mensagem.</p>
      )}
      <Anexos item={item} projetoId={projetoId} />
    </article>
  );
}

// Histórico do projeto, do mais recente para o mais antigo: eventos (criação,
// aprovação, arquivamento), solicitações de alteração e reenvios. A API só manda
// as solicitações e os reenvios para a equipe do projeto e os gerentes.
export default function SecaoHistorico({ historico, carregando, usuarioLogadoId, projetoId, aguardandoAlteracoes, verMensagens }) {
  const itens = [...historico].sort((a, b) => new Date(b.criado_em) - new Date(a.criado_em) || b.id - a.id);
  const idSolicitacaoAtual = aguardandoAlteracoes ? itens.find((h) => h.tipo === "solicitacao")?.id : null;

  return (
    <section className="mt-6 rounded-xl border border-borda bg-cinza p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg text-primaria">
        <IconeHistorico className="h-5 w-5 shrink-0" aria-hidden="true" />
        Histórico
      </h2>
      {!verMensagens && (
        <p className="mt-0.5 text-xs text-gray-500">
          As solicitações de alteração ficam visíveis só para a equipe do projeto e os gerentes.
        </p>
      )}

      {carregando ? (
        <EsqueletoLista linhas={3} className="mt-5" />
      ) : itens.length === 0 ? (
        <AvisoVazio mensagem="Nenhuma atividade registrada ainda." iconClassName="mt-6 mb-4" />
      ) : (
        <div className="mt-5 flex flex-col gap-3">
          {itens.map((item) =>
            item.tipo === "evento" ? (
              <ItemEvento key={item.id} item={item} />
            ) : (
              <ItemMensagem
                key={item.id}
                item={item}
                usuarioLogadoId={usuarioLogadoId}
                projetoId={projetoId}
                atual={item.id === idSolicitacaoAtual}
              />
            )
          )}
        </div>
      )}
    </section>
  );
}
