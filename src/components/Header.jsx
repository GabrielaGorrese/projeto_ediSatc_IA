import { useState, useRef, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { SECOES, itemAtivo } from "./SideBar.jsx";
import { ArrowLeftIcon, CheckIcon } from "@heroicons/react/24/solid";
import { BellIcon, EnvelopeOpenIcon } from "@heroicons/react/24/outline";
import { apiFetch, usuarioAtual } from "../api/client.js";
import { estiloNotificacao } from "../constants/notificacoes.js";

function IconeNotificacao({ tipo }) {
  const { Icone, cor } = estiloNotificacao(tipo);
  return <Icone className={`mr-1 h-4 w-4 shrink-0 ${cor}`} aria-hidden="true" />;
}

// Cabeçalho das páginas: "Voltar" (modo "voltar") ou só o espaço (modo "simples") e o sino.
// A pesquisa fica em cada página que lista algo, junto dos filtros (ver CampoBusca).
// `faixa`: cabeçalho numa faixa branca de ponta a ponta, sobre páginas de fundo cinza
// (o conteúdo vem numa caixa branca abaixo). Sem ela, é a linha simples de sempre.
export default function Header({ modo = "simples", voltarPara = "/editais-abertos", faixa = false }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // onde a pessoa está, com os mesmos nomes do menu lateral (ex.: Gerenciamento / Dashboard)
  const local = SECOES.flatMap((s) => s.itens.map((item) => ({ secao: s.titulo, item }))).find(({ item }) =>
    itemAtivo(item, pathname),
  );

  // "Voltar" volta para a página anterior quando a pessoa veio navegando pelo site
  // (preserva filtros e abas). Se a página foi aberta direto por um link, não há
  // página anterior do site no histórico: vai para o destino fixo `voltarPara`.
  function voltar() {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else navigate(voltarPara, { replace: true });
  }

  const [notificacoes, setNotificacoes] = useState([]);
  const [notifAberto, setNotifAberto] = useState(false);
  const notifRef = useRef(null);

  const usuario = usuarioAtual();

  useEffect(() => {
    function handleClickFora(event) {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotifAberto(false);
      }
    }
    document.addEventListener("mousedown", handleClickFora);
    return () => document.removeEventListener("mousedown", handleClickFora);
  }, []);

  useEffect(() => {
      if (!usuario?.id) return;
      apiFetch(`/usuarios/${usuario.id}/notificacoes`)
          .then(setNotificacoes)
          .catch((err) => console.error("Erro ao buscar notificações:", err));
  }, [usuario?.id]);

  function MensagemComNegrito({ texto }) {
      const partes = texto.split(/(\*\*.*?\*\*)/g);
      return (
          <>
              {partes.map((parte, i) =>
                  parte.startsWith("**") && parte.endsWith("**") ? (
                      <strong key={i}>{parte.slice(2, -2)}</strong>
                  ) : (
                      <span key={i}>{parte}</span>
                  )
              )}
          </>
      );
  }

  const naoLidas = notificacoes.filter((n) => !n.lida).length;

  // Notificações com link (ex.: novos editais na triagem) levam à página ao clicar.
  function abrirNotificacao(notif) {
      if (!notif.link) return;
      marcarComoLida(notif);
      setNotifAberto(false);
      navigate(notif.link);
  }

  async function marcarComoLida(notif) {
      if (notif.lida) return;

      setNotificacoes((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, saindo: true } : n))
      );

      setTimeout(() => {
          setNotificacoes((prev) =>
              prev.map((n) => (n.id === notif.id ? { ...n, lida: true, saindo: false } : n))
          );
      }, 300);

      try {
          await apiFetch(`/notificacoes/${notif.id}/lida`, {
              method: "PATCH",
          });
      } catch (err) {
          console.error("Erro ao marcar notificação:", err);

          setNotificacoes((prev) =>
              prev.map((n) => (n.id === notif.id ? { ...n, lida: false, saindo: false } : n))
          );
      }
  }

  return (
    <div
      className={
        "flex items-center gap-4 sm:gap-8 lg:gap-20 " +
        (faixa ? "border-b border-borda bg-white px-5 pb-4 pt-5 sm:px-7" : "mb-9 border-b border-borda pb-4")
      }
    >
      {modo === "simples" ? (
        // páginas do menu: onde a pessoa está
        <nav aria-label="Local" className="flex h-8 flex-1 items-center gap-2 mb-1 text-sm">
          {local && (
            <>
              <span className="text-gray-500">{local.secao}</span>
              <span className="text-gray-300" aria-hidden="true">/</span>
              <span aria-current="page" className="font-semibold text-texto">{local.item.label}</span>
            </>
          )}
        </nav>
      ) : (
        <div className="relative flex-1 mb-1">
          <button
            type="button"
            onClick={voltar}
            className="h-8 cursor-pointer flex flex-1 items-center gap-2 text-sm font-semibold text-texto transition hover:text-primaria"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            Voltar
          </button>
        </div>
      )}

      
      <div className="flex items-center gap-4">

        <div className="relative" ref={notifRef}>
          <button
              type="button"
              aria-label="Notificações"
              onClick={() => setNotifAberto((prev) => !prev)}
              className="relative"
          >
              <BellIcon className="cursor-pointer stroke-1 h-6 w-6 text-bordaDark hover:text-gray-500/75" />
              {naoLidas > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                      {naoLidas}
                  </span>
              )}
          </button>

          {notifAberto && (
            <div className="absolute right-0 top-full mt-2 z-50 w-[min(28rem,calc(100vw-5.5rem))] rounded-lg border border-borda bg-white p-2 shadow-lg">
                {notificacoes.filter((n) => !n.lida).length === 0 ? (
                  <>
                  <EnvelopeOpenIcon className="stroke-1 mx-auto mt-5 size-8 text-gray-500" />
                    <p className="px-3 py-2 text-center text-sm text-gray-500 mb-4">
                        Nada por aqui...
                    </p>
                  </>
                ) : (
                    <ul className="max-h-80 space-y-1 overflow-y-auto">
                        {notificacoes
                            .filter((n) => !n.lida)
                            .map((n) => (
                                <li
                                    key={n.id}
                                    className={`flex items-center gap-2 rounded-md px-3 py-2 text-xs bg-primaria/5 font-medium text-texto transition-[opacity,transform] duration-300 ease-out ${
                                        n.saindo ? "opacity-0" : "opacity-100"
                                    }`}
                                >
                                    <IconeNotificacao tipo={n.tipo} />
                                    {n.link ? (
                                      <button
                                        type="button"
                                        onClick={() => abrirNotificacao(n)}
                                        className="flex-1 min-w-0 cursor-pointer text-left hover:text-primaria"
                                      >
                                        <MensagemComNegrito texto={n.mensagem} />
                                      </button>
                                    ) : (
                                      <span className="flex-1 min-w-0"><MensagemComNegrito texto={n.mensagem} /></span>
                                    )}
                                    <button
                                      onClick={() => marcarComoLida(n)}
                                      className="cursor-pointer inline-flex items-center gap-1.5 ml-2 px-2 py-1 text-xs rounded-md border border-gray-300 text-gray-500 hover:text-primaria hover:border-primaria transition-colors whitespace-nowrap shrink-0"
                                    >
                                      <CheckIcon className="h-3 w-3 stroke-2" />
                                      Marcar como lida
                                    </button>
                                </li>
                            ))}
                    </ul>
                )}
                <div className="border-t border-divisor my-2" />
                <button
                  type="button"
                  onClick={() => {
                      setNotifAberto(false);
                      navigate("/notificacoes");
                  }}
                  className="w-full cursor-pointer rounded-md px-3 py-2 text-center text-sm font-semibold text-primaria hover:bg-primaria/10"
                >
                    Ver todas as notificações
                </button>
            </div>
        )}
        </div>
      </div>
    </div>
  );
}