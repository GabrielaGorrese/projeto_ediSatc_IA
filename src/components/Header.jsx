import { useState, useRef, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MagnifyingGlassIcon, UserIcon, ArrowLeftIcon, FolderPlusIcon } from "@heroicons/react/24/solid";
import { CheckCircleIcon } from "@heroicons/react/24/outline";
import { BellIcon, EnvelopeOpenIcon } from "@heroicons/react/24/outline";
import { apiFetch, API_URL } from "../api/client.js";

export default function Header({ modo = "pesquisa", aoBuscar, valorBusca, voltarPara }) {
  const navigate = useNavigate();
  const [menuAberto, setMenuAberto] = useState(false);
  const menuRef = useRef(null);

  const [notificacoes, setNotificacoes] = useState([]);
  const [notifAberto, setNotifAberto] = useState(false);
  const notifRef = useRef(null);

  const usuario = JSON.parse(localStorage.getItem("usuario") || "null");

  useEffect(() => {
    function handleClickFora(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuAberto(false);
      }
    }
    document.addEventListener("mousedown", handleClickFora);
    return () => document.removeEventListener("mousedown", handleClickFora);
  }, []);

  function handleSair() {
    localStorage.removeItem("usuario");
    setMenuAberto(false);
    navigate("/");
  }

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
    <div className="flex items-center gap-20 border-b mb-9 border-borda pb-4">
      {modo === "pesquisa" ? (
        <div className="relative flex-1">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Pesquisar..."
            value={valorBusca}
            onChange={(e) => aoBuscar?.(e.target.value)}
            className="w-full rounded-md border border-borda bg-white py-2 pl-9 pr-4 text-sm text-[#2C382D] outline-none transition focus:border-[#348953] focus:ring-2 focus:ring-[#348953]/30"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => (navigate(-1))}
          className="cursor-pointer flex flex-1 items-center gap-2 border border-transparent py-2 text-sm font-semibold text-[#2C382D] transition hover:text-[#348953]"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          Voltar
        </button>
      )}
      <div className="flex items-center gap-4">
        <div className="relative" ref={notifRef}>
          <button
              type="button"
              aria-label="Notificações"
              onClick={() => setNotifAberto((prev) => !prev)}
              className="relative"
          >
              <BellIcon className="cursor-pointer h-6 w-6 text-gray-500/50 hover:text-gray-500/75" />
              {naoLidas > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                      {naoLidas}
                  </span>
              )}
          </button>

          {notifAberto && (
            <div className="absolute right-0 top-11 z-50 w-112 rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
                {notificacoes.filter((n) => !n.lida).length === 0 ? (
                  <>
                  <EnvelopeOpenIcon className="stroke-1 mx-auto mt-5 size-8 text-gray-400" />
                    <p className="px-3 py-2 text-center text-sm text-gray-400 mb-4">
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
                                    className={`flex items-center gap-2 rounded-md px-3 py-2 text-xs bg-[#348953]/5 font-medium text-[#2C382D] transition-[opacity,transform] duration-300 ease-out ${
                                        n.saindo ? "opacity-0" : "opacity-100"
                                    }`}
                                >
                                    <span className="h-2 w-2 mr-1 rounded-full bg-[#348953] shrink-0"/>
                                    <span className="flex-1 min-w-0"><MensagemComNegrito texto={n.mensagem} /></span>
                                    <button
                                      onClick={() => marcarComoLida(n)}
                                      className="cursor-pointer inline-flex items-center gap-4 ml-2 px-3 py-1 text-xs rounded-md border border-gray-300 text-gray-500 hover:text-[#348953] hover:border-[#348953] transition-colors whitespace-nowrap shrink-0"
                                    >
                                      Marcar como lida
                                    </button>
                                </li>
                            ))}
                        
                        
                    </ul>
                )}
                <div className="border-t border-gray-300 my-2" />
                  <li
                    onClick={() => {
                        setNotifAberto(false);
                        navigate("/notificacoes");
                    }}
                    className="cursor-pointer rounded-md px-3 py-2 text-center text-sm font-semibold text-[#348953] hover:bg-[#348953]/10"
                  >
                      Ver todas as notificações
                  </li>
            </div>
        )}
      </div>
        <div className="cursor-pointer relative" ref={menuRef}>
          <button
              type="button"
              aria-label="Perfil"
              onClick={() => setMenuAberto((prev) => !prev)}
              className="cursor-pointer flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E3E6EA] transition hover:bg-[#d6dade]"
          >
              {usuario?.id ? (
                  <img
                      src={`${API_URL}/usuarios/${usuario.id}/foto`}
                      alt="Foto de perfil"
                      className="cursor-pointer h-full w-full object-cover"
                      onError={(e) => {
                          e.currentTarget.style.display = "none";
                          e.currentTarget.nextSibling.style.display = "flex";
                      }}
                  />
              ) : null}
              <UserIcon
                  className="cursor-pointer h-4 w-4 text-gray-500"
                  style={{ display: usuario?.id ? "none" : "flex" }}
              />
          </button>

          {menuAberto && (
            <div className="absolute right-0 top-11 z-50 min-w-[120px] rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
              {usuario?.nome && (
                  <div className="px-3 py-2 text-sm font-semibold text-[#2C382D] border-b border-gray-100 mb-1 truncate">
                      {usuario.nome}
                  </div>
              )}
              <button
                type="button"
                onClick={handleSair}
                className="w-full rounded-md px-3 py-2 text-left text-sm font-semibold text-red-600 hover:bg-red-50"
              >
                SAIR
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}