import { EsqueletoPainel } from "../components/Esqueleto.jsx";
import useTitulo from "../hooks/useTitulo.js";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  ArrowPathIcon,
  BanknotesIcon,
  BuildingLibraryIcon,
  ClockIcon,
  DocumentTextIcon,
  FolderOpenIcon,
  LightBulbIcon,
  ChevronDownIcon,
  MagnifyingGlassIcon,
  UserGroupIcon,
  ClipboardDocumentCheckIcon,
  ArrowTrendingUpIcon,
} from "@heroicons/react/24/outline";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import { apiFetch } from "../api/client.js";
import {
  CORES,
  formatar,
  BarrasHorizontais,
  Rosca,
  Vazio,
} from "../components/dashboard/Graficos.jsx";
import { labelOds } from "../constants/projeto.js";

const razao = (a, b) => (b ? a / b : null);

// Cartão de um tópico: título discreto e os números em destaque, lado a lado.
function Grupo({ titulo, Icone, className = "", children }) {
  return (
    <section className={`flex flex-col rounded-2xl border border-borda bg-white p-6 ${className}`}>
      <h2 className="mb-5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
        <Icone className="h-4 w-4 text-primaria" aria-hidden="true" />
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function Divisor() {
  return <hr className="my-6 border-borda" />;
}

// Linha de números. Com `largo`, só fica lado a lado a partir de telas grandes
// (para 4-5 números); abaixo disso vira uma grade de duas colunas.
function Metricas({ largo = false, children }) {
  return (
    <div
      className={
        largo
          ? "grid grid-cols-2 gap-x-6 gap-y-6 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none lg:gap-x-0 lg:divide-x lg:divide-borda lg:[&>*]:px-6 lg:[&>*:first-child]:pl-0 lg:[&>*:last-child]:pr-0"
          : "grid grid-cols-1 gap-y-5 sm:auto-cols-fr sm:grid-flow-col sm:divide-x sm:divide-borda sm:[&>*]:px-6 sm:[&>*:first-child]:pl-0 sm:[&>*:last-child]:pr-0"
      }
    >
      {children}
    </div>
  );
}

function Metrica({ valor, rotulo, complemento, tom = "texto", para }) {
  const cor = { texto: "text-texto", bom: "text-primaria", critico: "text-perigo" }[tom];
  const conteudo = (
    <>
      <p className={`whitespace-nowrap text-4xl font-bold tracking-tight tabular-nums ${cor}`}>
        {valor}
        {complemento && <span className="ml-2 text-lg font-semibold text-gray-400">{complemento}</span>}
      </p>
      <p className="mt-1.5 text-sm text-gray-500">{rotulo}</p>
    </>
  );
  return para ? (
    <Link to={para} className="block group" title="Ver projetos pendentes">
      {conteudo}
    </Link>
  ) : (
    <div className="block">{conteudo}</div>
  );
}

function formatarHoras(h) {
  if (h == null) return "—";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${h.toFixed(h < 10 ? 1 : 0).replace(".", ",")} h`;
  return `${(h / 24).toFixed(1).replace(".", ",")} dias`;
}

export default function Dashboard() {
  useTitulo("Dashboard");
  const usuario = useMemo(
    () => JSON.parse(localStorage.getItem("usuario") || "{}"),
    [],
  );
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(() => {
    if (!usuario.id) return;
    setCarregando(true);
    setErro("");
    apiFetch(`/dashboard?usuario_id=${usuario.id}`)
      .then(setDados)
      .catch((e) => setErro(e.message))
      .finally(() => setCarregando(false));
  }, [usuario.id]);

  useEffect(carregar, [carregar]);

  if (!usuario.id) return <Navigate to="/" replace />;
  if (usuario.cargo !== "GERENTE")
    return <Navigate to="/editais-abertos" replace />;

  return (
    <div
      className="flex h-screen overflow-hidden"
      style={{ background: "#fff" }}
    >
      <SideBar className="h-full flex-shrink-0" />
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 py-6 sm:px-8 sm:py-6">
        <Header modo="voltar" />

        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-texto">Dashboard</h1>
            {dados && (
              <p className="mt-1 text-sm text-gray-500">
                Atualizado em{" "}
                {new Date(dados.gerado_em).toLocaleString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={carregar}
            disabled={carregando}
            className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-borda bg-white px-4 py-2 text-sm font-semibold text-texto transition hover:bg-gray-50 disabled:opacity-50"
          >
            <ArrowPathIcon
              className={`h-4 w-4 ${carregando ? "animate-spin" : ""}`}
            />
            Atualizar
          </button>
        </div>

        {erro && <p className="mt-12 text-center text-red-600">{erro}</p>}
        {!dados && carregando && <EsqueletoPainel />}
        {dados && (
          <>
            <Painel d={dados} />
            <PainelInterno d={dados.interno} />
          </>
        )}
      </main>
    </div>
  );
}

function Painel({ d }) {
  const { editais: e, recursos_editais: rec, projetos: p, avaliacao: av } = d;
  const triados = (Number(e.divulgados) || 0) + (Number(e.descartados) || 0);
  const decididos = (Number(p.aprovados) || 0) + (Number(p.arquivados) || 0);
  const iaof = razao(Number(p.total) || 0, Number(e.divulgados) || 0);
  const atrasadas = Number(p.avaliacoes_atrasadas) || 0;

  return (
    <div className="space-y-6 pb-8">
      {/* Indicador principal */}
      <section
        className="flex flex-wrap items-center justify-between gap-x-12 gap-y-6 rounded-2xl bg-primaria px-8 py-8 text-white"
        title="Quantas oportunidades identificadas pelo sistema efetivamente geraram movimentação da comunidade interna."
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-white/70">Indicador principal · IAOF</p>
          <p className="mt-1 text-lg font-semibold">Aproveitamento de oportunidades de fomento</p>
          <p className="mt-4 text-7xl font-bold leading-none tracking-tight tabular-nums">
            {iaof == null ? "—" : `${(iaof * 100).toFixed(1).replace(".", ",")}%`}
          </p>
        </div>
        <div className="flex items-center gap-6 text-center tabular-nums">
          <div>
            <p className="text-4xl font-bold">{formatar.numero(p.total)}</p>
            <p className="mt-1 text-sm text-white/70">projetos submetidos</p>
          </div>
          <span className="text-3xl font-light text-white/50">÷</span>
          <div>
            <p className="text-4xl font-bold">{formatar.numero(e.divulgados)}</p>
            <p className="mt-1 text-sm text-white/70">editais divulgados</p>
          </div>
          <span className="hidden text-3xl font-light text-white/50 sm:inline">× 100</span>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Grupo titulo="Editais" Icone={DocumentTextIcon}>
          <Metricas>
            <Metrica valor={formatar.numero(e.monitorados)} rotulo="Monitorados" />
            <Metrica valor={formatar.numero(e.divulgados)} rotulo="Aprovados para divulgação" />
            <Metrica valor={formatar.pct(razao(e.divulgados, triados))} rotulo="Taxa de aprovação" tom="bom" />
          </Metricas>
          <Divisor />
          <Rosca
            mostrarTotal={false}
            fatias={[
              { nome: "Divulgados", valor: Number(e.divulgados) || 0, cor: CORES.aprovado },
              { nome: "Em triagem", valor: Number(e.em_triagem) || 0, cor: CORES.pendente },
              { nome: "Descartados", valor: Number(e.descartados) || 0, cor: CORES.arquivado },
            ]}
          />
        </Grupo>

        <Grupo titulo="Projetos" Icone={FolderOpenIcon}>
          <Metricas>
            <Metrica valor={formatar.numero(p.total)} rotulo="Submetidos" />
            <Metrica valor={formatar.pct(razao(p.aprovados, decididos))} rotulo="Taxa de aprovação interna" tom="bom" />
          </Metricas>
          <Divisor />
          <Rosca
            mostrarTotal={false}
            fatias={[
              { nome: "Aprovados", valor: Number(p.aprovados) || 0, cor: CORES.aprovado },
              { nome: "Pendentes", valor: Number(p.pendentes) || 0, cor: CORES.pendente },
              { nome: "Arquivados", valor: Number(p.arquivados) || 0, cor: CORES.arquivado },
            ]}
          />
        </Grupo>
      </div>

      <div className="grid grid-cols-1 gap-6 2xl:grid-cols-[3fr_2fr]">
        <Grupo titulo="Recursos" Icone={BanknotesIcon}>
          <Metricas>
            <Metrica valor={formatar.moeda(rec.valor)} rotulo="Valor dos editais" />
            <Metrica valor={formatar.moeda(p.valor_total)} rotulo="Solicitado em projetos" />
            <Metrica valor={p.valor_medio ? formatar.moeda(p.valor_medio) : "—"} rotulo="Médio por projeto" />
          </Metricas>
        </Grupo>

        <Grupo titulo="Performance" Icone={ClockIcon}>
          <Metricas>
            <Metrica
              valor={formatarHoras(av.horas_media == null ? null : Number(av.horas_media))}
              rotulo="Tempo médio da avaliação"
            />
            <Metrica
              valor={formatar.numero(atrasadas)}
              rotulo="Pendências em atraso"
              tom={atrasadas > 0 ? "critico" : "texto"}
              para={atrasadas > 0 ? "/projetos-pendentes" : undefined}
            />
          </Metricas>
        </Grupo>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Grupo titulo="Top 5 áreas temáticas" Icone={LightBulbIcon} className="xl:col-span-2">
          <BarrasHorizontais
            itens={d.top_areas}
            series={[
              { chave: "editais", nome: "Editais divulgados", cor: CORES.serie2 },
              { chave: "projetos", nome: "Projetos submetidos", cor: CORES.serie1 },
            ]}
          />
        </Grupo>

        <Grupo titulo="Top agência de fomento" Icone={BuildingLibraryIcon}>
          {d.top_agencia ? (
            <div className="flex flex-1 flex-col justify-center">
              <p className="text-4xl font-bold tracking-tight text-texto">{d.top_agencia.nome}</p>
              <div className="mt-6 grid grid-cols-2 divide-x divide-borda tabular-nums">
                <div className="pr-4">
                  <p className="text-3xl font-bold text-texto">{formatar.numero(d.top_agencia.editais)}</p>
                  <p className="mt-1 text-sm text-gray-500">editais</p>
                </div>
                <div className="pl-4">
                  <p className="text-3xl font-bold text-texto">{formatar.numero(d.top_agencia.projetos)}</p>
                  <p className="mt-1 text-sm text-gray-500">projetos</p>
                </div>
              </div>
            </div>
          ) : (
            <Vazio />
          )}
        </Grupo>
      </div>
    </div>
  );
}

// ===========================================================================
// Dashboard interno
// ===========================================================================

// Mantém as N maiores fatias e soma o resto em "Outras".
function topComOutras(lista, n = 6, chave = "valor") {
  if (lista.length <= n) return lista;
  const resto = lista
    .slice(n - 1)
    .reduce((s, it) => s + (Number(it[chave]) || 0), 0);
  return [...lista.slice(0, n - 1), { rotulo: "Outras", [chave]: resto }];
}

function Grafico({
  titulo,
  itens,
  serie = "valor",
  nome = "Quantidade",
  formatarValor,
  vazio,
  larguraRotulo,
}) {
  return (
    <div className="flex min-w-0 flex-col">
      <h3 className="mb-4 text-sm font-semibold text-texto">{titulo}</h3>
      {itens.length === 0 ? (
        <div className="flex flex-1 [&>*]:w-full">
          <Vazio texto={vazio} />
        </div>
      ) : (
        <BarrasHorizontais
          itens={itens}
          series={[{ chave: serie, nome, cor: CORES.serie1 }]}
          formatarValor={formatarValor}
          larguraRotulo={larguraRotulo}
        />
      )}
    </div>
  );
}

function PainelInterno({ d }) {
  const [aberto, setAberto] = useState(false);
  const { monitoramento: m, engajamento: en, projetos: pr, captacao: c } = d;
  const pct = (a, b) => formatar.pct(razao(Number(a) || 0, Number(b) || 0));
  const decididos = (Number(pr.aprovados) || 0) + (Number(pr.rejeitados) || 0);

  return (
    <div className="mt-6 space-y-6 border-t border-borda pb-8 pt-10">
      <div>
        <h1 className="text-3xl font-bold text-texto">
          <button
            type="button"
            onClick={() => setAberto((v) => !v)}
            aria-expanded={aberto}
            aria-controls="dashboard-interno"
            className="group flex cursor-pointer items-center gap-2 text-left"
          >
            Dashboard interno
            <ChevronDownIcon
              className={`h-6 w-6 text-gray-500 transition-transform duration-200 group-hover:text-texto ${aberto ? "" : "-rotate-90"}`}
              aria-hidden="true"
            />
          </button>
        </h1>
        <p className="mt-1 text-sm text-gray-500">Triagem, engajamento, pré-seleção e potencial de captação</p>
      </div>

      {aberto && (
        <div id="dashboard-interno" className="space-y-6">
          {/* Monitoramento */}
          <Grupo titulo="Monitoramento" Icone={MagnifyingGlassIcon}>
            <Metricas>
              <Metrica
                valor={formatar.numero(m.avaliados)}
                rotulo="Editais avaliados"
              />
              <Metrica
                valor={formatar.numero(m.divulgados)}
                complemento={pct(m.divulgados, m.avaliados)}
                rotulo="Divulgados"
                tom="bom"
              />
              <Metrica
                valor={formatar.numero(m.nao_divulgados)}
                complemento={pct(m.nao_divulgados, m.avaliados)}
                rotulo="Não divulgados"
              />
            </Metricas>
            <Divisor />
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
              <Grafico
                titulo="Motivos de não divulgação"
                itens={m.motivos}
                nome="Editais"
                vazio="Nenhum edital descartado."
              />
              <Grafico
                titulo="Editais por agência de fomento"
                itens={topComOutras(m.por_agencia, 6, "editais")}
                serie="editais"
                nome="Editais"
              />
              <Grafico
                titulo="Editais por área temática"
                itens={topComOutras(m.por_area)}
                nome="Editais"
              />
            </div>
          </Grupo>

          {/* Engajamento */}
          <Grupo titulo="Engajamento" Icone={UserGroupIcon}>
            <Metricas largo>
              <Metrica
                valor={formatar.numero(en.usuarios_ativos)}
                rotulo={`Usuários ativos (${d.dias_usuario_ativo} dias)`}
              />
              <Metrica
                valor={formatar.numero(en.editais_visualizados)}
                rotulo="Editais visualizados"
              />
              <Metrica
                valor={pct(
                  en.visualizados_com_projeto,
                  en.editais_visualizados,
                )}
                rotulo="Taxa de interesse"
                tom="bom"
              />
              <Metrica
                valor={formatar.numero(en.colaboradores)}
                rotulo="Colaboradores cadastrados"
              />
              <Metrica
                valor={formatar.numero(en.usuarios_com_projeto)}
                complemento={pct(en.usuarios_com_projeto, en.usuarios)}
                rotulo="Usuários que submeteram projetos"
              />
            </Metricas>
            <Divisor />
            <Grafico
              titulo="Distribuição por área de interesse"
              itens={topComOutras(en.por_area, 8)}
              nome="Usuários"
              vazio="Nenhum usuário informou áreas de interesse."
            />
          </Grupo>

          {/* Projetos e submissões */}
          <Grupo titulo="Projetos e submissões" Icone={ClipboardDocumentCheckIcon}>
            <Metricas largo>
              <Metrica
                valor={formatar.numero(pr.submetidos)}
                rotulo="Submetidos"
              />
              <Metrica
                valor={formatar.numero(pr.aprovados)}
                rotulo="Aprovados internamente"
              />
              <Metrica
                valor={formatar.numero(pr.rejeitados)}
                rotulo="Rejeitados"
              />
              <Metrica
                valor={pct(pr.aprovados, decididos)}
                rotulo="Taxa de aprovação interna"
                tom="bom"
              />
              <Metrica
                valor={formatarHoras(
                  pr.horas_aprovacao == null
                    ? null
                    : Number(pr.horas_aprovacao),
                )}
                rotulo="Tempo médio de aprovação"
              />
            </Metricas>
            <Divisor />
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
              <Grafico
                titulo="Motivos de rejeição"
                itens={pr.motivos}
                nome="Projetos"
                vazio="Nenhum projeto rejeitado."
              />
              <Grafico
                titulo="Projetos por área"
                itens={topComOutras(pr.por_area)}
                nome="Projetos"
                vazio="Nenhum projeto informou área."
              />
              <Grafico
                titulo="Projetos por coordenador"
                itens={topComOutras(pr.por_coordenador)}
                nome="Projetos"
              />
            </div>
          </Grupo>

          {/* Potencial de captação */}
          <Grupo titulo="Potencial de captação" Icone={ArrowTrendingUpIcon}>
            <Metricas>
              <Metrica
                valor={formatar.moeda(c.recursos_monitorados)}
                rotulo="Recursos disponíveis monitorados"
              />
              <Metrica
                valor={formatar.moeda(c.recursos_projetos)}
                rotulo="Associados aos projetos"
              />
              <Metrica
                valor={c.valor_medio ? formatar.moeda(c.valor_medio) : "—"}
                rotulo="Valor médio por projeto"
              />
            </Metricas>
            <Divisor />
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
              <Grafico
                titulo="Recursos por agência"
                itens={topComOutras(c.por_agencia, 6, "recursos")}
                serie="recursos"
                nome="Recursos"
                formatarValor={formatar.moeda}
                vazio="Nenhum edital informa valor."
              />
              <Grafico
                titulo="Projetos aprovados por ODS"
                itens={c.ods_aprovados.map((o) => ({
                  rotulo: `ODS ${o.numero}`,
                  rotuloCompleto: labelOds(o.numero),
                  valor: o.valor,
                }))}
                nome="Projetos"
                larguraRotulo="w-16"
                vazio="Nenhum projeto aprovado informou ODS."
              />
            </div>
          </Grupo>
        </div>
      )}
    </div>
  );
}
