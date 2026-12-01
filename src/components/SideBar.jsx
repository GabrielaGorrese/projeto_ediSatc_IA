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
  ChartPieIcon,
  Bars3Icon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { EllipsisVerticalIcon, ArrowLeftStartOnRectangleIcon } from "@heroicons/react/24/solid";
import { API_URL, apiFetch } from "../api/client.js";

const SECOES = [
  {
    titulo: "Gerenciamento",
    icon: DocumentTextIcon,
    itens: [
      { label: "Dashboard", to: "/dashboard", icon: ChartPieIcon, somenteGerente: true },
      { label: "Triagem de editais", to: "/editais-triagem", icon: InboxIcon, somenteGerente: true, contador: true, prefixo: true },
    ],
  },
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

  const isGerente = usuario.cargo === "GERENTE";
  const [pendentesTriagem, setPendentesTriagem] = useState(0);

  // contador de editais aguardando triagem (só gerentes); recarrega a cada troca de página
  useEffect(() => {
    if (!isGerente || !usuario.id) return;
    apiFetch(`/triagem/editais/contagem?usuario_id=${usuario.id}`)
      .then((r) => setPendentesTriagem(r.pendentes))
      .catch(() => {}); // é só um adicional visual: se falhar, o menu segue funcionando
  }, [pathname, isGerente, usuario.id]);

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

  // Em telas menores que lg, a barra vira uma faixa de ícones e o menu completo
  // abre por cima da página (gaveta). Fecha ao trocar de página ou com Esc.
  const [gavetaAberta, setGavetaAberta] = useState(false);
  useEffect(() => setGavetaAberta(false), [pathname]);
  useEffect(() => {
    if (!gavetaAberta) return undefined;
    const aoTeclar = (e) => e.key === "Escape" && setGavetaAberta(false);
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [gavetaAberta]);

  const itensVisiveis = SECOES.flatMap((secao) =>
    secao.itens.filter((item) => !item.somenteGerente || isGerente)
  );
  const estaAtivo = (item) =>
    pathname === item.to || (item.prefixo && pathname.startsWith(item.to + "/"));

  function handleSair() {
    localStorage.removeItem("usuario");
    setMenuAberto(false);
    navigate("/");
  }

  return (
    <>
    {/* faixa de ícones (telas menores que lg) */}
    <nav
      aria-label="Menu principal"
      className="flex h-screen w-14 shrink-0 flex-col items-center gap-1 bg-gradient-to-b from-marca to-marca-escura py-4 text-white shadow-xl lg:hidden"
    >
      <button
        type="button"
        aria-label="Abrir menu"
        aria-expanded={gavetaAberta}
        onClick={() => setGavetaAberta(true)}
        className="mb-3 cursor-pointer rounded-lg p-2 text-white/85 hover:bg-white/10"
      >
        <Bars3Icon className="h-6 w-6" />
      </button>
      {itensVisiveis.map((item) => {
        const Icone = item.icon;
        const ativo = estaAtivo(item);
        return (
          <Link
            key={item.to}
            to={item.to}
            title={item.label}
            aria-label={item.label}
            className={
              "relative rounded-lg p-2.5 transition " +
              (ativo ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/5 hover:text-white")
            }
          >
            <Icone className="h-5 w-5" />
            {item.contador && pendentesTriagem > 0 && (
              <span className="absolute -right-0.5 -top-0.5 rounded-full bg-amber-400 px-1 text-[10px] font-bold leading-4 text-marca-escura">
                {pendentesTriagem}
              </span>
            )}
          </Link>
        );
      })}
      <Link
        to="/perfil"
        title="Meu perfil"
        aria-label="Meu perfil"
        className="mt-auto flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-white/15 text-xs font-medium"
      >
        {usuario?.id ? (
          <img
            src={`${API_URL}/usuarios/${usuario.id}/foto`}
            alt=""
            className="bg-primaria-fundo h-full w-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        ) : (
          inicial
        )}
      </Link>
    </nav>

    {gavetaAberta && (
      <div
        className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        onClick={() => setGavetaAberta(false)}
        aria-hidden="true"
      />
    )}

    <aside
      className={
        "h-screen w-60 shrink-0 flex-col bg-gradient-to-b from-marca to-marca-escura p-5 text-white shadow-xl lg:static lg:flex " +
        (gavetaAberta ? "fixed inset-y-0 left-0 z-50 flex" : "hidden")
      }
    >
      <div className="relative flex h-10 items-center justify-center gap-2 border-b border-white/10 pt-5 pb-9">
        <h1 className="text-xl">
          <span className="font-normal">Web</span>
          <span className="font-bold">NIT SATC</span>
        </h1>
        <button
          type="button"
          aria-label="Fechar menu"
          onClick={() => setGavetaAberta(false)}
          className="absolute -right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-lg p-1.5 text-white/75 hover:bg-white/10 lg:hidden"
        >
          <XMarkIcon className="h-5 w-5" />
        </button>
      </div>

      <nav className="mt-5 flex-1 space-y-6 overflow-y-auto">
        {SECOES.map((secao) => (
          <div key={secao.titulo}>
            <p className="px-2 text-[11px] font-medium uppercase tracking-wider text-white/60">
              {secao.titulo}
            </p>

            <div className="mt-2 space-y-0.5">
              {secao.itens
                .filter((item) => !item.somenteGerente || isGerente)
                .map((item) => {
                const ativo =
                  pathname === item.to || (item.prefixo && pathname.startsWith(item.to + "/"));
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
                    {item.contador && pendentesTriagem > 0 && (
                      <span
                        aria-label={`${pendentesTriagem} editais aguardando triagem`}
                        className="ml-auto rounded-full bg-amber-400 px-1.5 text-[11px] font-bold leading-5 text-marca-escura"
                      >
                        {pendentesTriagem}
                      </span>
                    )}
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
                  className="bg-primaria-fundo h-full w-full object-cover"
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
              <p className="truncate text-[11px] text-white/65">{usuario.cargo || "Colaborador"}</p>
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
              className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-texto-suave hover:bg-texto-suave/10"
            >
              <ArrowsRightLeftIcon className="text-texto-suave mr-2 inline size-4" />
              Trocar de conta
            </button>
            */}

            <button
              type="button"
              onClick={() => {
                handleSair();
              }}
              className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-perigo hover:bg-perigo/10"
            >
              <ArrowLeftStartOnRectangleIcon className="text-perigo mr-2 inline size-4" />
              Sair
            </button>
          </div>
        )}
      </div>
    </aside>
    </>
  );
}