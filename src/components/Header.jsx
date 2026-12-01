import { useState, useRef, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MagnifyingGlassIcon, UserIcon, ArrowLeftIcon, FolderPlusIcon, CheckIcon } from "@heroicons/react/24/solid";
import { ChatBubbleBottomCenterTextIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import { BellIcon, EnvelopeOpenIcon } from "@heroicons/react/24/outline";
import { apiFetch, API_URL } from "../api/client.js";

export default function Header({ modo = "pesquisa", aoBuscar, valorBusca, voltarPara = "/editais-abertos" }) {
  const navigate = useNavigate();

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

  const [mensagens, setMensagens] = useState([]);
  const [msgAberto, setMsgAberto] = useState(false);
  const msgRef = useRef(null);

  const usuario = JSON.parse(localStorage.getItem("usuario") || "null");

  useEffect(() => {
    function handleClickFora(event) {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotifAberto(false);
      }
      if (msgRef.current && !msgRef.current.contains(event.target)) {
        setMsgAberto(false);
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
  const msgNaoLidas = mensagens.filter((m) => !m.lida).length;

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
          await apiFetch(`/notificacoes/${notif.id}/lida?usuario_id=${usuario.id}`, {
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
    <div className="mb-9 flex items-center gap-4 border-b border-borda pb-4 sm:gap-8 lg:gap-20">
      {modo === "pesquisa" ? (
        <div className="relative flex-1 mb-1">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            placeholder="Pesquisar..."
            value={valorBusca}
            onChange={(e) => aoBuscar?.(e.target.value)}
            className="h-8 w-full rounded-md border border-borda bg-white pl-9 pr-4 text-sm text-texto outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30"
          />
        </div>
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
        {/*
        <div className="relative" ref={msgRef}>
          <button
              type="button"
              aria-label="Mensagens"
              onClick={() => setMsgAberto((prev) => !prev)}
              className="relative"
          >
              <ChatBubbleBottomCenterTextIcon className="cursor-pointer stroke-1 h-6 w-6 text-bordaDark hover:text-gray-500/75" />
              {msgNaoLidas > 0 && (
                  <span className="absolute -right-2 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                      {msgNaoLidas}
                  </span>
              )}
          </button>

          
          {msgAberto && (
            <div className="absolute right-0 top-full mt-2 z-50 w-[min(28rem,calc(100vw-5.5rem))] rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
              {mensagens.length === 0 ? (
                <>
                  <ChatBubbleBottomCenterTextIcon className="stroke-1 mx-auto mt-5 size-8 text-gray-500" />
                  <p className="px-3 py-2 text-center text-sm text-gray-500 mb-4">
                    Nada por aqui...
                  </p>
                </>
              ) : (
                <ul className="max-h-80 space-y-1 overflow-y-auto">
                  {mensagens.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center gap-2 rounded-md px-3 py-2 text-xs bg-primaria/5 font-medium text-texto"
                    >
                      <span className="h-2 w-2 mr-1 rounded-full bg-primaria shrink-0" />
                      <span className="flex-1 min-w-0">{m.texto}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="border-t border-gray-300 my-2" />
              <button
                type="button"
                onClick={() => {
                  setMsgAberto(false);
                  navigate("/mensagens");
                }}
                className="w-full cursor-pointer rounded-md px-3 py-2 text-center text-sm font-semibold text-primaria hover:bg-primaria/10"
              >
                Ver todas as mensagens
              </button>
            </div>
          )}
          
        </div>
        */}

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
            <div className="absolute right-0 top-full mt-2 z-50 w-[min(28rem,calc(100vw-5.5rem))] rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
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
                                    <span className="h-2 w-2 mr-1 rounded-full bg-primaria shrink-0"/>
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
                <div className="border-t border-gray-300 my-2" />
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