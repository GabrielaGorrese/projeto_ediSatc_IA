import { EsqueletoPainel } from "../components/Esqueleto.jsx";
import useTitulo from "../hooks/useTitulo.js";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  ArrowPathIcon,
  ChartPieIcon,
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
import LayoutPagina from "../components/LayoutPagina.jsx";
import Header from "../components/Header.jsx";
import { apiFetch, usuarioAtual } from "../api/client.js";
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
    <section className={`flex flex-col rounded-xl border border-borda bg-cinza p-5 ${className}`}>
      <h2 className="mb-4 flex items-center gap-2 text-base text-primaria">
        <Icone className="h-5 w-5 shrink-0" aria-hidden="true" />
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function Divisor() {
  return <hr className="my-4 border-borda" />;
}

// Linha de números. Com `largo`, só fica lado a lado a partir de telas grandes
// (para 4-5 números); abaixo disso vira uma grade de duas colunas.
function Metricas({ largo = false, children }) {
  return (
    <div
      className={
        largo
          ? "grid grid-cols-2 gap-x-5 gap-y-4 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none lg:gap-x-0 lg:divide-x lg:divide-borda lg:[&>*]:px-5 lg:[&>*:first-child]:pl-0 lg:[&>*:last-child]:pr-0"
          : "grid grid-cols-1 gap-y-4 sm:auto-cols-fr sm:grid-flow-col sm:divide-x sm:divide-borda sm:[&>*]:px-5 sm:[&>*:first-child]:pl-0 sm:[&>*:last-child]:pr-0"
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
      <p className={`whitespace-nowrap font-titulo text-3xl tabular-nums ${cor}`}>
        {valor}
        {complemento && <span className="ml-2 text-base font-semibold text-gray-400">{complemento}</span>}
      </p>
      <p className="mt-1 text-xs leading-snug text-gray-500">{rotulo}</p>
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
    () => usuarioAtual(),
    [],
  );
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(() => {
    if (!usuario.id) return;
    setCarregando(true);
    setErro("");
    apiFetch("/dashboard")
      .then(setDados)
      .catch((e) => setErro(e.message))
      .finally(() => setCarregando(false));
  }, [usuario.id]);

  useEffect(carregar, [carregar]);

  if (!usuario.id) return <Navigate to="/" replace />;
  if (usuario.cargo !== "GERENTE")
    return <Navigate to="/editais-abertos" replace />;

  return (
    <LayoutPagina cabecalho={<Header modo="simples" faixa />}>

        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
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
      </LayoutPagina>
  );
}

function Painel({ d }) {
  const { editais: e, recursos_editais: rec, projetos: p, avaliacao: av } = d;
  const triados = (Number(e.divulgados) || 0) + (Number(e.descartados) || 0);
  const decididos = (Number(p.aprovados) || 0) + (Number(p.arquivados) || 0);
  const iaof = razao(Number(p.total) || 0, Number(e.divulgados) || 0);
  const atrasadas = Number(p.avaliacoes_atrasadas) || 0;

  return (
    <div className="space-y-4 pb-8">
      {/* Indicador principal: degradê discreto nos mesmos verdes da barra lateral.
          A barra mostra o índice (cheia em 100%). */}
      <section
        className="rounded-xl bg-gradient-to-br from-[#215a45] via-marca to-marca-escura p-5 text-white shadow-sm"
        title="Quantas oportunidades identificadas pelo sistema efetivamente geraram movimentação da comunidade interna."
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base text-white">
              <ChartPieIcon className="h-5 w-5 shrink-0 text-primaria-suave" aria-hidden="true" />
              Aproveitamento de oportunidades de fomento
            </h2>
            <span className="rounded border border-white/25 bg-white/10 px-2 py-0.5 text-xs font-bold text-white/90">
              IAOF · indicador principal
            </span>
          </div>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
            <p className="font-titulo text-6xl leading-none tabular-nums">
              {iaof == null ? "—" : `${(iaof * 100).toFixed(1).replace(".", ",")}%`}
            </p>
            <p className="flex items-baseline gap-3 text-sm text-white/75 tabular-nums">
              <span>
                <strong className="font-titulo text-2xl font-normal text-white">{formatar.numero(p.total)}</strong>{" "}
                projetos submetidos
              </span>
              <span className="text-lg text-white/50" aria-label="dividido por">÷</span>
              <span>
                <strong className="font-titulo text-2xl font-normal text-white">{formatar.numero(e.divulgados)}</strong>{" "}
                editais divulgados
              </span>
            </p>
          </div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
            <div
              className="h-full rounded-full bg-primaria-suave transition-[width] duration-500"
              style={{ width: `${Math.min(100, (iaof ?? 0) * 100)}%` }}
            />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Grupo titulo="Editais" Icone={DocumentTextIcon}>
          <Metricas>
            <Metrica valor={formatar.numero(e.monitorados)} rotulo="Monitorados" />
            <Metrica valor={formatar.numero(e.divulgados)} rotulo="Aprovados para divulgação" />
            <Metrica valor={formatar.pct(razao(e.divulgados, triados))} rotulo="Taxa de aprovação" tom="bom" />
          </Metricas>
          <Divisor />
          <Rosca
            mostrarTotal={false}
            tamanho={112}
            espessura={16}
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
            tamanho={112}
            espessura={16}
            fatias={[
              { nome: "Aprovados", valor: Number(p.aprovados) || 0, cor: CORES.aprovado },
              { nome: "Pendentes", valor: Number(p.pendentes) || 0, cor: CORES.pendente },
              { nome: "Arquivados", valor: Number(p.arquivados) || 0, cor: CORES.arquivado },
            ]}
          />
        </Grupo>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[3fr_2fr]">
        <Grupo titulo="Recursos" Icone={BanknotesIcon}>
          <Metricas>
            <Metrica valor={formatar.moeda(rec.valor)} rotulo="Valor dos editais" />
            <Metrica valor={formatar.moeda(p.valor_total)} rotulo="Solicitado em projetos" />
            <Metrica valor={p.valor_medio ? formatar.moeda(p.valor_medio) : "—"} rotulo="Médio por projeto" />
          </Metricas>
        </Grupo>

        <Grupo titulo="Desempenho" Icone={ClockIcon}>
          <Metricas>
            <Metrica
              valor={formatarHoras(av.horas_media == null ? null : Number(av.horas_media))}
              rotulo="Tempo médio da avaliação"
            />
            <Metrica
              valor={formatar.numero(atrasadas)}
              rotulo="Pendências em atraso"
              tom={atrasadas > 0 ? "critico" : "texto"}
              para={atrasadas > 0 ? "/projetos" : undefined}
            />
          </Metricas>
        </Grupo>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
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
              <p className="font-titulo text-3xl text-texto">{d.top_agencia.nome}</p>
              <div className="mt-4 grid grid-cols-2 divide-x divide-borda tabular-nums">
                <div className="pr-4">
                  <p className="font-titulo text-2xl text-texto">{formatar.numero(d.top_agencia.editais)}</p>
                  <p className="mt-1 text-xs text-gray-500">editais</p>
                </div>
                <div className="pl-4">
                  <p className="font-titulo text-2xl text-texto">{formatar.numero(d.top_agencia.projetos)}</p>
                  <p className="mt-1 text-xs text-gray-500">projetos</p>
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
  series,
  empilhado,
  limite,
  formatarValor,
  vazio,
  larguraRotulo,
}) {
  return (
    <div className="flex min-w-0 flex-col">
      <h3 className="mb-3 text-sm font-semibold text-texto">{titulo}</h3>
      {itens.length === 0 ? (
        <div className="flex flex-1 [&>*]:w-full">
          <Vazio texto={vazio} />
        </div>
      ) : (
        <BarrasHorizontais
          itens={itens}
          series={series ?? [{ chave: serie, nome, cor: CORES.serie1 }]}
          empilhado={empilhado}
          limite={limite}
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
    <div className="mt-2 space-y-4 border-t border-borda pb-8 pt-8">
      <div>
        <h1 className="text-2xl font-bold text-texto">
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
        <div id="dashboard-interno" className="space-y-4">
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
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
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
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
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
                titulo="Projetos por pesquisador"
                itens={pr.por_pesquisador}
                series={[
                  { chave: "lider", nome: "Como líder", cor: CORES.serie1 },
                  { chave: "equipe", nome: "Na equipe", cor: CORES.serie2 },
                ]}
                empilhado
                limite={10}
                vazio="Nenhum pesquisador vinculado a projetos."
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
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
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
