import { useRef, useState } from "react";

// Componentes de gráfico do dashboard, feitos em HTML/CSS (sem biblioteca).
// Paleta: só os tons da identidade visual (ver @theme em index.css), para os
// gráficos conversarem com o resto do sistema. Séries e status se diferenciam
// pela claridade do verde (escuro → claro → cinza esverdeado), sempre com
// legenda, rótulos e tooltip, para a cor nunca ser o único canal.
export const CORES = {
  serie1: "#348953",    // primaria
  serie2: "#a9d6b3",    // entre primaria-clara e primaria-suave
  aprovado: "#348953",  // primaria
  pendente: "#a9d6b3",  // verde claro: ainda em andamento
  arquivado: "#c4ccc3", // cinza esverdeado (próximo de borda/divisor)
  grade: "#e3e8e2",
  eixo: "#b9c3b8",      // divisor
};

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------

const moedaCompacta = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});
const moedaCheia = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});
const inteiro = new Intl.NumberFormat("pt-BR");

export const formatar = {
  moeda: (v) => moedaCompacta.format(Number(v) || 0),
  moedaCheia: (v) => moedaCheia.format(Number(v) || 0),
  numero: (v) => inteiro.format(Math.round(Number(v) || 0)),
  pct: (v) => (v == null || isNaN(v) ? "—" : `${Math.round(v * 100)}%`),
};

export function rotuloMes(aaaaMm, comAno = false) {
  const [a, m] = aaaaMm.split("-").map(Number);
  const nome = new Date(a, m - 1, 1)
    .toLocaleDateString("pt-BR", { month: "short" })
    .replace(".", "");
  return comAno ? `${nome}/${String(a).slice(2)}` : nome;
}

// Teto "redondo" para o eixo (1, 2, 5 × 10^n) e 4 divisões.
function escala(maximo) {
  if (!maximo || maximo <= 0) return { teto: 4, passos: [0, 1, 2, 3, 4] };
  const bruto = maximo / 4;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((p) => p >= bruto);
  const passoFinal = maximo < 4 ? 1 : passo;
  const teto = Math.ceil(maximo / passoFinal) * passoFinal;
  const passos = [];
  for (let v = 0; v <= teto + 1e-9; v += passoFinal) passos.push(v);
  return { teto, passos };
}

// ---------------------------------------------------------------------------
// Tooltip (segue o cursor dentro do gráfico)
// ---------------------------------------------------------------------------

function useTooltip() {
  const ref = useRef(null);
  const [tip, setTip] = useState(null);
  function mostrar(evento, conteudo) {
    const caixa = ref.current?.getBoundingClientRect();
    if (!caixa) return;
    setTip({ x: evento.clientX - caixa.left, y: evento.clientY - caixa.top, largura: caixa.width, conteudo });
  }
  return { ref, tip, mostrar, esconder: () => setTip(null) };
}

function Tooltip({ tip }) {
  if (!tip) return null;
  const aDireita = tip.x < tip.largura * 0.6;
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 min-w-36 rounded-md border border-borda bg-white px-3 py-2 text-xs text-texto shadow-lg"
      style={{
        top: tip.y + 12,
        left: aDireita ? tip.x + 12 : undefined,
        right: aDireita ? undefined : tip.largura - tip.x + 12,
      }}
    >
      {tip.conteudo}
    </div>
  );
}

function LinhaTooltip({ cor, nome, valor }) {
  return (
    <div className="flex items-center justify-between gap-4 py-0.5">
      <span className="flex items-center gap-1.5 text-gray-600">
        {cor && <span className="h-2 w-2 rounded-sm" style={{ background: cor }} />}
        {nome}
      </span>
      <span className="font-semibold tabular-nums">{valor}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Moldura, legenda, vazio
// ---------------------------------------------------------------------------

export function Cartao({ titulo, subtitulo, acao, className = "", children }) {
  return (
    <section className={`flex flex-col rounded-xl border border-borda bg-white p-5 ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-texto">{titulo}</h3>
          {subtitulo && <p className="mt-0.5 text-xs text-gray-500">{subtitulo}</p>}
        </div>
        {acao}
      </div>
      <div className="flex-1">{children}</div>
    </section>
  );
}

export function Legenda({ series }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
      {series.map((s) => (
        <li key={s.nome} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.cor }} />
          {s.nome}
        </li>
      ))}
    </ul>
  );
}

export function Vazio({ texto = "Ainda não há dados para este indicador." }) {
  return (
    <div className="flex h-full min-h-24 items-center justify-center rounded-lg border border-dashed border-borda px-4 py-6 text-center text-xs text-gray-500">
      {texto}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Indicadores (stat tiles)
// ---------------------------------------------------------------------------

const TONS = {
  neutro: "text-icone",
  bom: "text-primaria",
  alerta: "text-amber-500",
  critico: "text-perigo",
};

export function Indicador({ rotulo, valor, detalhe, Icone, tom = "neutro", destaque = false, variacao }) {
  return (
    <div
      className={
        "flex flex-col rounded-xl border border-borda p-4 " +
        (destaque ? "bg-white" : "bg-cinza")
      }
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-gray-500">{rotulo}</p>
        {Icone && <Icone className={`h-5 w-5 shrink-0 ${TONS[tom]}`} aria-hidden="true" />}
      </div>
      <p
        className={
          "mt-1 font-bold tracking-tight text-texto " + (destaque ? "text-3xl" : "text-2xl")
        }
      >
        {valor}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
        {variacao && (
          <span
            className={
              "font-semibold " +
              (variacao.sinal > 0 ? "text-sucesso" : variacao.sinal < 0 ? "text-perigo" : "text-gray-500")
            }
          >
            {variacao.sinal > 0 ? "▲" : variacao.sinal < 0 ? "▼" : "■"} {variacao.texto}
          </span>
        )}
        {detalhe && <span>{detalhe}</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Colunas (uma série, empilhadas ou agrupadas) ao longo dos meses
// ---------------------------------------------------------------------------

export function Colunas({ dados, series, modo = "empilhado", formatarValor = formatar.numero, altura = 180 }) {
  const { ref, tip, mostrar, esconder } = useTooltip();
  const totais = dados.map((d) => series.reduce((s, se) => s + (Number(d.valores[se.chave]) || 0), 0));
  const maximo =
    modo === "empilhado"
      ? Math.max(0, ...totais)
      : Math.max(0, ...dados.flatMap((d) => series.map((se) => Number(d.valores[se.chave]) || 0)));
  const { teto, passos } = escala(maximo);
  const ultimoComValor = totais.reduce((idx, t, i) => (t > 0 ? i : idx), -1);

  return (
    <div>
      {series.length > 1 && <Legenda series={series} />}
      <div ref={ref} className="relative" onMouseLeave={esconder}>
        <div className="flex pt-6">
          {/* eixo Y */}
          <div className="relative mr-2 w-12 shrink-0" style={{ height: altura }}>
            {passos.map((p) => (
              <span
                key={p}
                className="absolute right-0 -translate-y-1/2 text-[10px] tabular-nums text-gray-500"
                style={{ bottom: `${(p / teto) * 100}%` }}
              >
                {formatarValor(p)}
              </span>
            ))}
          </div>
          {/* área do gráfico */}
          <div className="relative flex-1" style={{ height: altura }}>
            {passos.map((p) => (
              <div
                key={p}
                className="absolute inset-x-0 h-px"
                style={{ bottom: `${(p / teto) * 100}%`, background: p === 0 ? CORES.eixo : CORES.grade }}
              />
            ))}
            <div className="absolute inset-0 flex items-end gap-1.5 px-1">
              {dados.map((d, i) => {
                const conteudo = (
                  <>
                    <p className="mb-1 font-semibold">{rotuloMes(d.rotulo, true)}</p>
                    {series.map((se) => (
                      <LinhaTooltip
                        key={se.chave}
                        cor={series.length > 1 ? se.cor : null}
                        nome={se.nome}
                        valor={formatarValor(d.valores[se.chave])}
                      />
                    ))}
                    {modo === "empilhado" && series.length > 1 && (
                      <div className="mt-1 border-t border-borda pt-1">
                        <LinhaTooltip nome="Total" valor={formatarValor(totais[i])} />
                      </div>
                    )}
                  </>
                );
                return (
                  <div
                    key={d.rotulo}
                    className="group relative flex h-full flex-1 cursor-default items-end justify-center gap-0.5 rounded-sm hover:bg-cinza-medio"
                    onMouseMove={(e) => mostrar(e, conteudo)}
                  >
                    {modo === "empilhado" ? (
                      <div className="flex w-full max-w-8 flex-col-reverse" style={{ height: `${(totais[i] / teto) * 100}%` }}>
                        {series.map((se, k) => {
                          const v = Number(d.valores[se.chave]) || 0;
                          if (!v) return null;
                          const topo = series.slice(k + 1).every((o) => !Number(d.valores[o.chave]));
                          return (
                            <div
                              key={se.chave}
                              style={{
                                height: `${(v / totais[i]) * 100}%`,
                                background: se.cor,
                                borderRadius: topo ? "4px 4px 0 0" : 0,
                                marginTop: topo ? 0 : 2,
                              }}
                            />
                          );
                        })}
                      </div>
                    ) : (
                      series.map((se) => {
                        const v = Number(d.valores[se.chave]) || 0;
                        return (
                          <div
                            key={se.chave}
                            className="w-full max-w-4"
                            style={{ height: `${(v / teto) * 100}%`, background: se.cor, borderRadius: "4px 4px 0 0" }}
                          />
                        );
                      })
                    )}
                    {/* rótulo direto só no último mês com dados */}
                    {i === ultimoComValor && (
                      <span
                        className="absolute -translate-y-full pb-1 text-[11px] font-semibold tabular-nums text-texto"
                        style={{
                          bottom: `${(((modo === "empilhado" ? totais[i] : maximo) || 0) / teto) * 100}%`,
                        }}
                      >
                        {formatarValor(modo === "empilhado" ? totais[i] : maximo)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        {/* eixo X */}
        <div className="ml-14 mt-1.5 flex gap-1.5 px-1">
          {dados.map((d, i) => (
            <span key={d.rotulo} className="flex-1 text-center text-[10px] text-gray-500">
              {rotuloMes(d.rotulo, i === 0 || d.rotulo.endsWith("-01"))}
            </span>
          ))}
        </div>
        <Tooltip tip={tip} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Barras horizontais (ranking), com uma ou duas séries. Com `empilhado`, as
// séries viram segmentos de uma barra só (o comprimento é o total).
// ---------------------------------------------------------------------------

export function BarrasHorizontais({
  itens,
  series,
  formatarValor = formatar.numero,
  larguraRotulo = "w-36",
  limite,
  empilhado = false,
}) {
  const { ref, tip, mostrar, esconder } = useTooltip();
  const lista = limite ? itens.slice(0, limite) : itens;
  if (lista.length === 0) return <Vazio />;
  const total = (it) => series.reduce((soma, s) => soma + (Number(it[s.chave]) || 0), 0);
  const maximo = empilhado
    ? Math.max(1, ...lista.map(total))
    : Math.max(1, ...lista.flatMap((it) => series.map((s) => Number(it[s.chave]) || 0)));

  return (
    <div>
      {series.length > 1 && <Legenda series={series} />}
      <div ref={ref} className="relative" onMouseLeave={esconder}>
        <ul className="space-y-2.5">
          {lista.map((it) => (
            <li
              key={it.id ?? it.rotulo}
              className="flex cursor-default items-center gap-3 rounded-sm hover:bg-cinza-medio"
              onMouseMove={(e) =>
                mostrar(
                  e,
                  <>
                    <p className="mb-1 font-semibold">{it.rotuloCompleto || it.rotulo}</p>
                    {series.map((s) => (
                      <LinhaTooltip key={s.chave} cor={series.length > 1 ? s.cor : null} nome={s.nome} valor={formatarValor(it[s.chave])} />
                    ))}
                    {empilhado && series.length > 1 && (
                      <div className="mt-1 border-t border-borda pt-1">
                        <LinhaTooltip nome="Total" valor={formatarValor(total(it))} />
                      </div>
                    )}
                  </>
                )
              }
            >
              <span className={`${larguraRotulo} shrink-0 truncate text-xs text-texto`} title={it.rotuloCompleto || it.rotulo}>
                {it.rotulo}
              </span>
              {empilhado ? (
                <div className="flex flex-1 items-center gap-2">
                  <div className="flex h-2.5 gap-px" style={{ width: `${(total(it) / maximo) * 100}%` }}>
                    {series.map((s, k) => {
                      const v = Number(it[s.chave]) || 0;
                      if (!v) return null;
                      const ultimo = series.slice(k + 1).every((o) => !Number(it[o.chave]));
                      return (
                        <div
                          key={s.chave}
                          className="h-full"
                          style={{
                            width: `${(v / total(it)) * 100}%`,
                            minWidth: 3,
                            background: s.cor,
                            borderRadius: ultimo ? "0 4px 4px 0" : 0,
                          }}
                        />
                      );
                    })}
                  </div>
                  <span className="text-[11px] font-semibold tabular-nums text-texto">{formatarValor(total(it))}</span>
                </div>
              ) : (
              <div className="flex flex-1 flex-col gap-0.5">
                {series.map((s) => {
                  const v = Number(it[s.chave]) || 0;
                  return (
                    <div key={s.chave} className="flex items-center gap-2">
                      <div
                        className="h-2.5"
                        style={{
                          width: `${(v / maximo) * 100}%`,
                          minWidth: v > 0 ? 3 : 0,
                          background: s.cor,
                          borderRadius: "0 4px 4px 0",
                        }}
                      />
                      <span className="text-[11px] font-semibold tabular-nums text-texto">{formatarValor(v)}</span>
                    </div>
                  );
                })}
              </div>
              )}
            </li>
          ))}
        </ul>
        <Tooltip tip={tip} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Barra segmentada (parte de um todo, até ~5 segmentos)
// ---------------------------------------------------------------------------

export function BarraSegmentada({ segmentos, formatarValor = formatar.numero, detalhe }) {
  const { ref, tip, mostrar, esconder } = useTooltip();
  const total = segmentos.reduce((s, x) => s + (Number(x.valor) || 0), 0);
  if (!total) return <Vazio />;

  return (
    <div ref={ref} className="relative" onMouseLeave={esconder}>
      <div className="flex h-4 w-full gap-0.5 overflow-hidden rounded">
        {segmentos
          .filter((s) => Number(s.valor) > 0)
          .map((s) => (
            <div
              key={s.nome}
              className="h-full cursor-default"
              style={{ width: `${(s.valor / total) * 100}%`, background: s.cor }}
              onMouseMove={(e) =>
                mostrar(
                  e,
                  <>
                    <p className="mb-1 font-semibold">{s.nome}</p>
                    <LinhaTooltip nome="Quantidade" valor={formatarValor(s.valor)} />
                    <LinhaTooltip nome="Participação" valor={formatar.pct(s.valor / total)} />
                    {detalhe && s[detalhe.chave] != null && (
                      <LinhaTooltip nome={detalhe.nome} valor={detalhe.formatar(s[detalhe.chave])} />
                    )}
                  </>
                )
              }
            />
          ))}
      </div>
      <ul className="mt-3 space-y-1.5">
        {segmentos.map((s) => (
          <li key={s.nome} className="flex items-center justify-between gap-3 text-xs">
            <span className="flex items-center gap-2 text-gray-600">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.cor }} />
              {s.nome}
            </span>
            <span className="tabular-nums text-texto">
              <strong>{formatarValor(s.valor)}</strong>
              <span className="ml-1.5 text-gray-500">{formatar.pct((Number(s.valor) || 0) / total)}</span>
              {detalhe && s[detalhe.chave] != null && (
                <span className="ml-1.5 text-gray-500">· {detalhe.formatar(s[detalhe.chave])}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
      <Tooltip tip={tip} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Funil (etapas ordenadas, com conversão entre elas)
// ---------------------------------------------------------------------------

export function Funil({ etapas }) {
  const topo = Math.max(1, Number(etapas[0]?.valor) || 0);
  return (
    <ol className="space-y-3">
      {etapas.map((et, i) => {
        const anterior = i > 0 ? Number(etapas[i - 1].valor) || 0 : null;
        const conversao = anterior ? (Number(et.valor) || 0) / anterior : null;
        return (
          <li key={et.nome}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
              <span className="text-gray-600">{et.nome}</span>
              <span className="tabular-nums">
                <strong className="text-sm text-texto">{formatar.numero(et.valor)}</strong>
                {conversao != null && (
                  <span className="ml-1.5 text-gray-500" title="Conversão em relação à etapa anterior">
                    {formatar.pct(conversao)} da anterior
                  </span>
                )}
              </span>
            </div>
            <div className="h-3 w-full rounded bg-cinza-medio">
              <div
                className="h-full rounded"
                style={{
                  width: `${((Number(et.valor) || 0) / topo) * 100}%`,
                  minWidth: Number(et.valor) > 0 ? 4 : 0,
                  background: CORES.serie1,
                  opacity: 1 - i * 0.12,
                }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Rosca (pizza com furo): parte de um todo em poucas fatias (<= 4), com o
// total no centro e legenda com quantidade e participação.
// ---------------------------------------------------------------------------

export function Rosca({ fatias, rotuloTotal = "total", mostrarTotal = true, tamanho = 148, espessura = 20 }) {
  const { ref, tip, mostrar, esconder } = useTooltip();
  const [ativa, setAtiva] = useState(null);
  const total = fatias.reduce((s, f) => s + (Number(f.valor) || 0), 0);
  const raio = (tamanho - espessura) / 2;
  const circ = 2 * Math.PI * raio;
  const visiveis = fatias.filter((f) => Number(f.valor) > 0);
  const vao = visiveis.length > 1 ? 3 : 0; // espaço entre fatias, em px de arco

  let acumulado = 0;
  const arcos = visiveis.map((f) => {
    const comp = (Number(f.valor) / total) * circ;
    const arco = { ...f, inicio: acumulado, comp: Math.max(comp - vao, 1) };
    acumulado += comp;
    return arco;
  });

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-8">
      <div ref={ref} className="relative shrink-0" style={{ width: tamanho, height: tamanho }} onMouseLeave={() => { esconder(); setAtiva(null); }}>
        <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} className="-rotate-90" role="img"
          aria-label={fatias.map((f) => `${f.nome}: ${f.valor}`).join(", ")}>
          <circle cx={tamanho / 2} cy={tamanho / 2} r={raio} fill="none" stroke={CORES.grade} strokeWidth={espessura} />
          {arcos.map((a) => (
            <circle
              key={a.nome}
              cx={tamanho / 2}
              cy={tamanho / 2}
              r={raio}
              fill="none"
              stroke={a.cor}
              strokeWidth={ativa === a.nome ? espessura + 6 : espessura}
              strokeDasharray={`${a.comp} ${circ - a.comp}`}
              strokeDashoffset={-a.inicio}
              className="cursor-default transition-[stroke-width] duration-150"
              style={{ opacity: ativa && ativa !== a.nome ? 0.45 : 1 }}
              onMouseMove={(e) => {
                setAtiva(a.nome);
                mostrar(
                  e,
                  <>
                    <p className="mb-1 font-semibold">{a.nome}</p>
                    <LinhaTooltip nome="Quantidade" valor={formatar.numero(a.valor)} />
                    <LinhaTooltip nome="Participação" valor={formatar.pct(a.valor / total)} />
                  </>
                );
              }}
            />
          ))}
        </svg>
        {mostrarTotal && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-bold tabular-nums text-texto">{formatar.numero(total)}</span>
            <span className="text-xs text-gray-500">{rotuloTotal}</span>
          </div>
        )}
        <Tooltip tip={tip} />
      </div>

      <ul className="w-full space-y-2 sm:max-w-xs">
        {fatias.map((f) => (
          <li
            key={f.nome}
            className={"flex items-center justify-between gap-4 transition-opacity " + (ativa && ativa !== f.nome ? "opacity-45" : "")}
          >
            <span className="flex items-center gap-2.5 text-sm text-gray-600">
              <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: f.cor }} />
              {f.nome}
            </span>
            <span className="whitespace-nowrap tabular-nums">
              <strong className="text-lg text-texto">{formatar.numero(f.valor)}</strong>
              <span className="ml-2 inline-block w-10 text-right text-sm text-gray-500">
                {total ? formatar.pct((Number(f.valor) || 0) / total) : "—"}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
