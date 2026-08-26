import { useState, useRef, useEffect } from "react";
import { useLocation, Link, useNavigate } from "react-router-dom";
import {
  DocumentTextIcon,
  ArchiveBoxIcon,
  FolderIcon,
  ClockIcon,
  CheckCircleIcon,
  InboxIcon,
  LightBulbIcon,
  PaperClipIcon,
  UserIcon,
  ArrowsRightLeftIcon,
} from "@heroicons/react/24/outline";
import { EllipsisVerticalIcon, ArrowLeftStartOnRectangleIcon } from "@heroicons/react/24/solid";
import { API_URL } from "../api/client.js";

const SECOES = [
  {
    titulo: "Chamadas públicas",
    icon: DocumentTextIcon,
    itens: [
      { label: "Editais", to: "/editais-abertos", icon: DocumentTextIcon },
      { label: "Projetos", to: "/projetos-pendentes", icon: FolderIcon },
      // { label: "Editais arquivados", to: "/editais-arquivados", icon: ArchiveBoxIcon },
    ],
  },
  //{
  //  titulo: "Projetos",
  //  icon: FolderIcon,
  //  itens: [
      // { label: "Meus projetos", to: "/meus-projetos", icon: FolderIcon },
      
  //    { label: "Projetos aprovados", to: "/projetos-aprovados", icon: CheckCircleIcon },
  //    { label: "Projetos arquivados", to: "/projetos-arquivados", icon: InboxIcon },
  //  ],
  //},
  // {
  //   titulo: "Prop. intelectual",
  //   icon: LightBulbIcon,
  //   itens: [
  //     { label: "Pedidos de patente", to: "/pedidos-de-patente" },
  //     { label: "Marcas registradas", to: "/marcas-registradas" },
  //     { label: "Softwares registrados", to: "/softwares-registrados" },
  //   ],
  // },
  // {
  //   titulo: "Documentos",
  //   icon: PaperClipIcon,
  //   itens: [
  //     { label: "Modelos de contrato", to: "/modelos-de-contrato" },
  //     { label: "Contratos NDA", to: "/contratos-nda" },
  //     { label: "Formulários", to: "/formularios" },
  //   ],
  // },
  // {
  //   titulo: "Pesquisadores",
  //   icon: UserIcon,
  //   itens: [{ label: "Índice H", to: "/indice-h" }],
  // },
];

export default function SideBar() {
  const navigate = useNavigate();

  const { pathname } = useLocation();
  const usuario = JSON.parse(localStorage.getItem("usuario") || "{}");
  const nomeExibido = usuario.nome || usuario.email?.split("@")[0] || "Usuário";
  const inicial = nomeExibido.charAt(0).toUpperCase();

  const menuRef = useRef(null);
  const [menuAberto, setMenuAberto] = useState(false);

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
    <aside className="flex h-screen w-60 shrink-0 flex-col bg-gradient-to-b from-[#1B4D3B] to-[#143A2D] p-5 text-white shadow-xl">
      <div className="flex h-10 items-center justify-center gap-2 border-b border-white/10 pt-5 pb-9">
        <h1 className="text-xl">
          <span className="font-normal">Web</span>
          <span className="font-bold">NIT SATC</span>
        </h1>
      </div>

      <nav className="mt-5 flex-1 space-y-6 overflow-y-auto">
        {SECOES.map((secao) => (
          <div key={secao.titulo}>
            <p className="px-2 text-[11px] font-medium uppercase tracking-wider text-white/45">
              {secao.titulo}
            </p>

            <div className="mt-2 space-y-0.5">
              {secao.itens.map((item) => {
                const ativo = pathname === item.to;
                const Icone = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={
                      "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition " +
                      (ativo
                        ? "bg-white/15 font-medium text-white"
                        : "text-white/75 hover:bg-white/5 hover:text-white")
                    }
                  >
                    {Icone && <Icone className="h-[17px] w-[17px] shrink-0" />}
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="relative">
        <Link
          to="/perfil"
          className="flex items-center justify-between gap-2 mt-3 border-t border-white/10 pl-2 pr-1 pt-3.5 hover:opacity-80"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="relative flex h-[30px] w-[30px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/15 text-xs font-medium">
              {usuario?.id ? (
                <img
                  src={`${API_URL}/usuarios/${usuario.id}/foto`}
                  alt="Foto de perfil"
                  className="h-full w-full object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                    e.currentTarget.nextSibling.style.display = "flex";
                  }}
                />
              ) : null}
              <span className="absolute inset-0 hidden items-center justify-center" style={{ display: usuario?.id ? "none" : "flex" }}>
                {nomeExibido?.charAt(0)?.toUpperCase() ?? "?"}
              </span>
            </div>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium">{nomeExibido}</p>
              <p className="truncate text-[11px] text-white/50">{usuario.cargo || "Colaborador"}</p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Mais opções"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setMenuAberto((prev) => !prev);
            }}
            className="shrink-0 rounded-full p-1 hover:bg-white/10"
          >
            <EllipsisVerticalIcon className="h-4 w-4 text-white/50" />
          </button>
        </Link>

        {menuAberto && (
          <div className="absolute left-12 bottom-9 mb-2 w-42 rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
            {/*
            <button
              type="button"
              onClick={() => {
                handleSair();
              }}
              className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#414f42] hover:bg-[#414f42]/10"
            >
              <ArrowsRightLeftIcon className="text-[#414f42] mr-2 inline size-4" />
              Trocar de conta
            </button>
            */}

            <button
              type="button"
              onClick={() => {
                handleSair();
              }}
              className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-[#c43114] hover:bg-[#c43114]/10"
            >
              <ArrowLeftStartOnRectangleIcon className="text-[#c43114] mr-2 inline size-4" />
              Sair
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}