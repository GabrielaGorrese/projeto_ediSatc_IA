import { useState, useRef, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MagnifyingGlassIcon, UserIcon, ArrowLeftIcon } from "@heroicons/react/24/solid";
import { BellIcon } from "@heroicons/react/24/outline";

export default function Header({ modo = "pesquisa", aoBuscar, valorBusca, voltarPara }) {
  const navigate = useNavigate();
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

  function handleSair() {
    localStorage.removeItem("usuario");
    setMenuAberto(false);
    navigate("/");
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
        <BellIcon className="h-6 w-6 text-gray-500/50 hover:text-gray-500/75" />
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-label="Perfil"
            onClick={() => setMenuAberto((prev) => !prev)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E3E6EA] transition hover:bg-[#d6dade]"
          >
            <UserIcon className="h-4 w-4 text-gray-500" />
          </button>

          {menuAberto && (
            <div className="absolute right-0 top-11 z-50 min-w-[120px] rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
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