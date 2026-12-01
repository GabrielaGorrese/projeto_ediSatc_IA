import { EsqueletoPagina } from "../components/Esqueleto.jsx";
import useTitulo from "../hooks/useTitulo.js";
import { avisar } from "../components/Avisos.jsx";
import { useState, useEffect, useRef, useMemo } from "react";
import { apiFetch, API_URL } from "../api/client.js";
import { Link, useParams } from "react-router-dom";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import {
  UserIcon,
  ShieldCheckIcon,
  FolderIcon,
  CameraIcon,
  EnvelopeIcon,
  CalendarDaysIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/solid";
import AvisoVazio from "../components/AvisoVazio.jsx";
import { SeloStatusProjeto } from "../components/Selo.jsx";
import PrazoAvaliacao from "../components/PrazoAvaliacao.jsx";
import SeletorChips from "../components/SeletorChips.jsx";
import Secao, { BOTAO } from "../components/Secao.jsx";
import { AREAS_INTERESSE } from "../constants/projeto.js";
import EditarPerfilModal from "../components/EditarPerfilModal.jsx";

const CARGOS = {
  GERENTE: { nome: "Gerente", Icone: ShieldCheckIcon },
  COLABORADOR: { nome: "Colaborador", Icone: UserIcon },
};

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const moedaCompacta = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});

function membroDesde(dataStr) {
  if (!dataStr) return null;
  const d = new Date(dataStr);
  return isNaN(d) ? null : d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

// Foto do usuário. PNGs com fundo transparente ganham um fundo claro,
// para não ficarem "vazados" sobre o banner verde.
function Avatar({ usuario, versao, editavel, enviando, onEscolher, onErro, erro }) {
  const tamanho = "h-28 w-28 sm:h-32 sm:w-32";
  return (
    <div
      className={`group/foto relative shrink-0 rounded-full bg-white p-1 shadow-md ${tamanho} ${editavel ? "cursor-pointer" : ""}`}
      onClick={editavel ? onEscolher : undefined}
      role={editavel ? "button" : undefined}
      tabIndex={editavel ? 0 : undefined}
      aria-label={editavel ? "Alterar foto de perfil" : undefined}
      onKeyDown={(e) => editavel && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onEscolher())}
    >
      {usuario.foto_perfil && !erro ? (
        <img
          src={`${API_URL}/usuarios/${usuario.id}/foto?v=${versao}`}
          alt={`Foto de ${usuario.nome}`}
          onError={onErro}
          className="h-full w-full rounded-full bg-primaria-fundo object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center rounded-full bg-primaria-fundo text-4xl font-bold text-primaria">
          {usuario.nome?.charAt(0)?.toUpperCase() ?? "?"}
        </div>
      )}

      {editavel && (
        <div
          className={
            "absolute inset-1 flex flex-col items-center justify-center gap-1 rounded-full bg-black/50 text-white transition " +
            (enviando ? "opacity-100" : "opacity-0 group-hover/foto:opacity-100 group-focus-visible/foto:opacity-100")
          }
        >
          <CameraIcon className="h-6 w-6" />
          <span className="text-[11px] font-medium">{enviando ? "Enviando..." : "Alterar foto"}</span>
        </div>
      )}
    </div>
  );
}

function Numero({ valor, rotulo, title }) {
  return (
    <div className="rounded-lg border border-borda bg-white px-4 py-3" title={title}>
      <p className="whitespace-nowrap text-xl font-bold tabular-nums text-texto sm:text-2xl">{valor}</p>
      <p className="mt-0.5 text-xs text-gray-500">{rotulo}</p>
    </div>
  );
}

function Area({ children }) {
  return (
    <span className="inline-block rounded border border-primaria-clara bg-primaria-suave/25 px-3 py-1 text-sm font-bold text-primaria">
      {children}
    </span>
  );
}

function AreasInteresse({ usuario, editavel, onSalvo }) {
  const [editando, setEditando] = useState(false);
  const [selecao, setSelecao] = useState(usuario.tag ?? []);
  const [salvando, setSalvando] = useState(false);
  const atuais = usuario.tag ?? [];

  // áreas antigas que não estão mais na lista padrão continuam selecionáveis
  const opcoes = useMemo(
    () => [...new Set([...AREAS_INTERESSE, ...atuais])].map((a) => ({ valor: a, label: a })),
    [atuais]
  );

  function abrir() {
    setSelecao(atuais);
    setEditando(true);
  }

  async function salvar() {
    if (selecao.length === 0) {
      avisar("Escolha pelo menos uma área.", "erro");
      return;
    }
    setSalvando(true);
    try {
      const res = await apiFetch(`/usuarios/${usuario.id}/areas?autor_id=${usuario.id}`, {
        method: "PUT",
        body: JSON.stringify({ tag: selecao }),
      });
      onSalvo(res.tag);
      setEditando(false);
      avisar("Áreas de interesse atualizadas.");
    } catch (err) {
      avisar(err.message || "Não foi possível salvar as áreas.", "erro");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Secao
      titulo="Áreas de interesse"
      descricao={
        editavel
          ? "Você é avisado quando um edital destas áreas é publicado."
          : "Áreas em que esta pessoa atua ou tem interesse."
      }
      acao={
        editavel &&
        !editando && (
          <button type="button" onClick={abrir} className={BOTAO.neutro}>
            <PencilSquareIcon className="h-4 w-4" />
            Editar
          </button>
        )
      }
    >
      {editando ? (
        <>
          <SeletorChips opcoes={opcoes} selecionados={selecao} onChange={setSelecao} />
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={salvar} disabled={salvando} className={BOTAO.primario}>
              {salvando ? "Salvando..." : "Salvar"}
            </button>
            <button type="button" onClick={() => setEditando(false)} disabled={salvando} className={BOTAO.neutro}>
              Cancelar
            </button>
          </div>
        </>
      ) : atuais.length === 0 ? (
        <p className="text-sm text-gray-500">
          Nenhuma área informada.
          {editavel && " Escolha suas áreas para receber avisos de novos editais."}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {atuais.map((a) => (
            <Area key={a}>{a}</Area>
          ))}
        </div>
      )}
    </Secao>
  );
}

function ProjetoCard({ projeto }) {
  const valor = Number(projeto.valor);
  return (
    <Link
      to={`/projetos/${projeto.id}`}
      className="group flex flex-col gap-2 rounded-lg border border-borda bg-white p-4 shadow-sm transition hover:border-primaria hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <FolderIcon className="mt-0.5 h-5 w-5 shrink-0 text-icone" />
          <p className="line-clamp-2 text-sm font-semibold text-texto group-hover:text-primaria">{projeto.nome}</p>
        </div>
        <SeloStatusProjeto status={projeto.status} className="shrink-0" />
      </div>
      <p className="truncate text-xs text-gray-500" title={projeto.edital_titulo || undefined}>
        {projeto.edital_codigo ? `Edital N° ${projeto.edital_codigo}` : "Edital não vinculado"}
        {projeto.edital_organizacao && ` · ${projeto.edital_organizacao}`}
      </p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-gray-500">
        <span className="tabular-nums">
          {valor ? moeda.format(valor) : "Sem valor informado"} ·{" "}
          {new Date(projeto.criado_em).toLocaleDateString("pt-BR")}
        </span>
        <PrazoAvaliacao projeto={projeto} />
      </div>
    </Link>
  );
}

function AbaProjetos({ abaAtiva, setAbaAtiva, abas }) {
  const indiceAtivo = abas.findIndex((a) => a.key === abaAtiva);

  return (
    <div role="tablist" className="relative grid grid-cols-2 gap-1 rounded-lg bg-primaria-fundo p-1 sm:max-w-md">
      <div
        className="absolute inset-y-1 w-[calc(50%-4px)] rounded-md bg-white shadow-sm transition-transform duration-300 ease-out"
        style={{ transform: `translateX(calc(${indiceAtivo * 100}% + ${indiceAtivo * 8}px))` }}
      />
      {abas.map((aba) => (
        <button
          key={aba.key}
          role="tab"
          aria-selected={abaAtiva === aba.key}
          onClick={() => setAbaAtiva(aba.key)}
          className={
            "relative z-10 flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors duration-200 " +
            (abaAtiva === aba.key ? "text-texto" : "text-gray-500 hover:text-gray-700")
          }
        >
          {aba.label}
          <span
            className={
              "rounded-full px-1.5 py-0.5 text-[11px] font-bold " +
              (abaAtiva === aba.key ? "bg-primaria text-white" : "bg-gray-200 text-gray-500")
            }
          >
            {aba.total}
          </span>
        </button>
      ))}
    </div>
  );
}

export default function PerfilPage() {
  useTitulo("Perfil");
  const { id } = useParams();
  const usuarioLocal = useMemo(() => JSON.parse(localStorage.getItem("usuario") || "{}"), []);

  const idAlvo = id ?? usuarioLocal.id;
  const ehProprioPerfil = String(idAlvo) === String(usuarioLocal.id);

  const [usuario, setUsuario] = useState(null);
  const [projetos, setProjetos] = useState({ solicitante: [], membro: [] });
  const [carregando, setCarregando] = useState(true);
  const [erroFoto, setErroFoto] = useState(false);
  const [abaAtiva, setAbaAtiva] = useState("solicitante");
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const [fotoVersion, setFotoVersion] = useState(Date.now());
  const [editandoPerfil, setEditandoPerfil] = useState(false);
  const inputFotoRef = useRef(null);

  useEffect(() => {
    if (!idAlvo) {
      setCarregando(false);
      return;
    }
    setCarregando(true);
    setErroFoto(false);
    setAbaAtiva("solicitante");
    Promise.all([apiFetch(`/usuarios/${idAlvo}`), apiFetch(`/usuarios/${idAlvo}/projetos/meus`)])
      .then(([dadosUsuario, dadosProjetos]) => {
        setUsuario(dadosUsuario);
        setProjetos({
          solicitante: dadosProjetos.como_solicitante ?? [],
          membro: dadosProjetos.como_membro ?? [],
        });
      })
      .catch((err) => {
        console.error("Erro ao carregar perfil:", err);
        setUsuario(null);
      })
      .finally(() => setCarregando(false));
  }, [idAlvo]);

  const resumo = useMemo(() => {
    const todos = [...projetos.solicitante, ...projetos.membro];
    return {
      aprovados: todos.filter((p) => p.status === "aprovado").length,
      valorSolicitado: projetos.solicitante.reduce((s, p) => s + (Number(p.valor) || 0), 0),
    };
  }, [projetos]);

  async function handleFotoSelecionada(e) {
    const arquivo = e.target.files?.[0];
    if (!arquivo || !usuario) return;

    const formData = new FormData();
    formData.append("foto", arquivo);

    setEnviandoFoto(true);
    try {
      const resposta = await fetch(`${API_URL}/usuarios/${usuario.id}/foto`, { method: "POST", body: formData });
      if (!resposta.ok) {
        const erro = await resposta.text();
        throw new Error(`Falha no upload (${resposta.status}): ${erro}`);
      }
      const dados = await resposta.json();
      setErroFoto(false);
      setFotoVersion(Date.now());
      setUsuario((prev) => ({ ...prev, foto_perfil: dados.foto_perfil }));
      avisar("Foto de perfil atualizada!");
    } catch (err) {
      console.error("Erro ao atualizar foto de perfil:", err);
      avisar("Não foi possível atualizar a foto. Tente novamente.", "erro");
    } finally {
      setEnviandoFoto(false);
      e.target.value = "";
    }
  }

  // mantém a sessão local (barra lateral, cabeçalho etc.) em dia com o perfil
  function atualizarSessao(campos) {
    if (!ehProprioPerfil) return;
    const sessao = JSON.parse(localStorage.getItem("usuario") || "{}");
    localStorage.setItem("usuario", JSON.stringify({ ...sessao, ...campos }));
  }

  function areasSalvas(tag) {
    atualizarSessao({ tag });
    setUsuario((prev) => ({ ...prev, tag }));
  }

  function dadosSalvos(atualizado, { senhaAlterada }) {
    atualizarSessao({ nome: atualizado.nome, email: atualizado.email });
    setUsuario((prev) => ({ ...prev, nome: atualizado.nome, email: atualizado.email }));
    setEditandoPerfil(false);
    avisar(senhaAlterada ? "Perfil e senha atualizados." : "Perfil atualizado.");
  }

  const listaAtiva = abaAtiva === "solicitante" ? projetos.solicitante : projetos.membro;
  const cargo = CARGOS[usuario?.cargo] ?? { nome: usuario?.cargo, Icone: UserIcon };
  const desde = membroDesde(usuario?.criado_em);

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "#fff" }}>
      <SideBar className="h-full flex-shrink-0" />
      <main className="mx-auto w-full max-w-8xl flex-1 overflow-y-auto rounded-xl bg-white px-5 py-6 sm:px-8 sm:py-6">
        <Header modo="voltar" />

        {carregando ? (
          <EsqueletoPagina secoes={2} />
        ) : !usuario ? (
          <p className="mt-10 text-center text-gray-500">Não foi possível carregar o perfil.</p>
        ) : (
          <div className="pb-8">
            {/* Cabeçalho do perfil */}
            <section className="overflow-hidden rounded-xl border border-borda bg-white">
              <div className="h-24 bg-gradient-to-r from-marca to-marca-escura sm:h-28" />
              <div className="flex flex-col items-center gap-4 px-5 pb-6 sm:flex-row sm:items-end sm:gap-6 sm:px-6">
                <div className="-mt-14 sm:-mt-16">
                  <Avatar
                    usuario={usuario}
                    versao={fotoVersion}
                    editavel={ehProprioPerfil}
                    enviando={enviandoFoto}
                    erro={erroFoto}
                    onErro={() => setErroFoto(true)}
                    onEscolher={() => !enviandoFoto && inputFotoRef.current?.click()}
                  />
                  {ehProprioPerfil && (
                    <input
                      ref={inputFotoRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleFotoSelecionada}
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1 text-center sm:pb-1 sm:pt-5 sm:text-left">
                  <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 sm:justify-start">
                    <h1 className="text-2xl font-bold tracking-tight text-texto sm:text-3xl">{usuario.nome}</h1>
                    {usuario.cargo && (
                      <span className="flex items-center gap-1.5 rounded-md border border-primaria/25 bg-primaria/10 px-2.5 py-1 text-xs font-semibold text-primaria-escura">
                        <cargo.Icone className="h-3.5 w-3.5" />
                        {cargo.nome}
                      </span>
                    )}
                    {ehProprioPerfil && <span className="text-xs text-gray-400">(você)</span>}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm text-gray-500 sm:justify-start">
                    <a href={`mailto:${usuario.email}`} className="flex items-center gap-1.5 hover:text-primaria">
                      <EnvelopeIcon className="h-4 w-4 text-icone" />
                      {usuario.email}
                    </a>
                    {desde && (
                      <span className="flex items-center gap-1.5">
                        <CalendarDaysIcon className="h-4 w-4 text-icone" />
                        No WebNIT desde {desde}
                      </span>
                    )}
                  </div>
                </div>

                {ehProprioPerfil && (
                  <button type="button" onClick={() => setEditandoPerfil(true)} className={`${BOTAO.neutro} sm:mb-1`}>
                    <PencilSquareIcon className="h-4 w-4" />
                    Editar perfil
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 border-t border-borda bg-cinza px-5 py-4 sm:px-6 lg:grid-cols-4">
                <Numero valor={projetos.solicitante.length} rotulo="Projetos criados" />
                <Numero valor={projetos.membro.length} rotulo="Participações em equipes" />
                <Numero valor={resumo.aprovados} rotulo="Projetos aprovados" />
                <Numero
                  valor={resumo.valorSolicitado ? moedaCompacta.format(resumo.valorSolicitado) : "—"}
                  rotulo="Valor solicitado"
                  title={resumo.valorSolicitado ? moeda.format(resumo.valorSolicitado) : undefined}
                />
              </div>
            </section>

            <AreasInteresse usuario={usuario} editavel={ehProprioPerfil} onSalvo={areasSalvas} />

            <Secao titulo="Projetos">
              <AbaProjetos
                abaAtiva={abaAtiva}
                setAbaAtiva={setAbaAtiva}
                abas={[
                  { key: "solicitante", label: ehProprioPerfil ? "Criados por você" : "Criados", total: projetos.solicitante.length },
                  { key: "membro", label: "Como membro", total: projetos.membro.length },
                ]}
              />

              {listaAtiva.length === 0 ? (
                <AvisoVazio
                  mensagem={
                    abaAtiva === "solicitante" ? "Nenhum projeto criado ainda." : "Ainda não participa de nenhuma equipe."
                  }
                  iconClassName="mt-8 mb-4"
                />
              ) : (
                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {listaAtiva.map((p) => (
                    <ProjetoCard key={p.id} projeto={p} />
                  ))}
                </div>
              )}
            </Secao>
          </div>
        )}
        {usuario && ehProprioPerfil && (
          <EditarPerfilModal
            aberto={editandoPerfil}
            usuario={usuario}
            aoFechar={() => setEditandoPerfil(false)}
            aoSalvar={dadosSalvos}
          />
        )}
      </main>
    </div>
  );
}
