import { EsqueletoPagina } from "../components/Esqueleto.jsx";
import useTitulo from "../hooks/useTitulo.js";
import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowTopRightOnSquareIcon,
  ArrowUpTrayIcon,
  ExclamationTriangleIcon,
  PaperClipIcon,
  TrashIcon,
  CalendarDaysIcon,
  DocumentTextIcon,
  IdentificationIcon,
  TagIcon,
} from "@heroicons/react/24/outline";
import TituloSecao from "../components/triagem/TituloSecao.jsx";
import { apiFetch, baixarArquivo, usuarioAtual } from "../api/client.js";
import LayoutPagina from "../components/LayoutPagina.jsx";
import Header from "../components/Header.jsx";
import PerguntaModal from "../components/PerguntaModal.jsx";
import MotivoModal from "../components/MotivoModal.jsx";
import { MOTIVOS_DESCARTE_EDITAL, MOTIVO_OUTRO } from "../constants/motivos.js";
import Obrigatorio from "../components/Obrigatorio.jsx";
import { statusEdital } from "../utils/datas.js";
import { avisar } from "../components/Avisos.jsx";
import { classesDoTom } from "../components/Selo.jsx";
import useExecucaoPipeline, { horaDe } from "../hooks/useExecucaoPipeline.js";
import { formatarTamanho } from "../utils/formato.js";
import FormularioCuradoria, { SeloResultadoCuradoria } from "../components/triagem/FormularioCuradoria.jsx";
import { CRITERIOS_CURADORIA, motivoDaCuradoria, pendenciasCuradoria } from "../constants/curadoria.js";

const TAMANHO_MAXIMO_ARQUIVO = 25 * 1024 * 1024; // mesmo limite do servidor

// Mesmas áreas usadas no cadastro de usuários e pela IA: as recomendações por
// área comparam essas strings, então aqui só se escolhe entre elas.
const AREAS = [
  "Inovação",
  "Empreendedorismo",
  "Biotecnologia",
  "Sustentabilidade",
  "Industrial",
  "Marketing",
  "Computação",
  "Mecânica",
  "Elétrica",
];

// `cheio` = ocupa a linha inteira; senão divide a linha com o campo vizinho.
const SECOES_FORM = [
  {
    titulo: "Identificação",
    icone: IdentificationIcon,
    campos: [
      { nome: "titulo", label: "Título", tipo: "linha", obrigatorio: true, cheio: true },
      { nome: "codigo", label: "Número do edital", tipo: "linha" },
      { nome: "organizacao", label: "Organização", tipo: "linha", obrigatorio: true },
      { nome: "edital_link", label: "Link do PDF do edital", tipo: "linha", obrigatorio: true, cheio: true },
      { nome: "pagina_link", label: "Página do edital na agência", tipo: "linha", cheio: true },
    ],
  },
  {
    titulo: "Prazos",
    icone: CalendarDaysIcon,
    grade: "md:grid-cols-3",
    campos: [
      { nome: "prazo_abertura", label: "Abertura", tipo: "data", origem: "resumo_prazos" },
      { nome: "prazo_limite", label: "Limite", tipo: "data", origem: "resumo_prazos" },
      { nome: "prazo_resultado", label: "Resultado", tipo: "data", origem: "resumo_prazos" },
    ],
  },
  {
    titulo: "Conteúdo gerado pela IA",
    icone: DocumentTextIcon,
    tituloNovo: "Conteúdo",
    campos: [
      { nome: "resumo", label: "Resumo", tipo: "area", linhas: 4, cheio: true },
      { nome: "objetivo_principal", label: "Objetivo principal", tipo: "area", linhas: 3 },
      { nome: "area_atuacao", label: "Área de atuação", tipo: "area", linhas: 3 },
      { nome: "financiamento", label: "Financiamento", tipo: "linha", cheio: true },
      { nome: "custos", label: "Custos", tipo: "area", linhas: 3 },
      { nome: "bolsas", label: "Bolsas", tipo: "area", linhas: 3 },
      { nome: "elegibilidade", label: "Elegibilidade", tipo: "area", linhas: 4 },
      { nome: "requisitos", label: "Requisitos", tipo: "area", linhas: 4 },
      { nome: "desclassificacao", label: "Motivos de desclassificação", tipo: "area", linhas: 4 },
      { nome: "submissao", label: "Processo de submissão", tipo: "area", linhas: 4 },
      { nome: "outras_informacoes_relevantes", label: "Outras informações", tipo: "area", linhas: 3, cheio: true },
    ],
  },
];

// Campos com `origem` não existem na API: os de prazo são partes do texto
// `resumo_prazos` ("Abertura: ... | Limite: ... | Resultado: ..."), que é como a
// página do edital lê os prazos. Abertura e limite também são copiados para
// `prazo_inicial` e `prazo_final` (usados nos cards, na ordenação e no status
// "Vencido"), que não aparecem no formulário.
const CAMPOS_TEXTO = SECOES_FORM.flatMap((s) =>
  s.campos.filter((c) => !c.origem).map((c) => c.nome)
);
const PARTES_RESUMO_PRAZOS = [
  { campo: "prazo_abertura", chave: "Abertura", copia: "prazo_inicial" },
  { campo: "prazo_limite", chave: "Limite", copia: "prazo_final" },
  { campo: "prazo_resultado", chave: "Resultado" },
];
const CAMPOS_DATA = PARTES_RESUMO_PRAZOS.map((p) => p.campo);
const FORMATO_DATA = /^\d{2}\/\d{2}\/\d{4}$/;

const INPUT =
  "mt-1 w-full rounded-md border border-borda bg-white px-3 py-2 text-sm text-texto outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30";

// ---------------------------------------------------------------------------
// Conversões entre o edital da API e o formulário
// ---------------------------------------------------------------------------

// Sem a parte no resumo, usa a coluna equivalente (ex.: prazo_final vindo do scraping).
function prazosDoEdital(edital) {
  const partes = {};
  (edital.resumo_prazos || "").split("|").forEach((trecho) => {
    const i = trecho.indexOf(":");
    if (i === -1) return;
    partes[trecho.slice(0, i).trim()] = trecho.slice(i + 1).trim();
  });
  const f = {};
  PARTES_RESUMO_PRAZOS.forEach(({ campo, chave, copia }) => {
    const coluna = copia && edital[copia] !== "--" ? edital[copia] : "";
    f[campo] = partes[chave] || coluna || "";
  });
  return f;
}

// Mesmo formato gerado pelo backend: partes vazias ficam de fora.
function resumoPrazosDe(form) {
  return PARTES_RESUMO_PRAZOS.map(({ campo, chave }) => [chave, form[campo].replace(/\|/g, "").trim()])
    .filter(([, valor]) => valor)
    .map(([chave, valor]) => `${chave}: ${valor}`)
    .join(" | ");
}

const linhasDe = (texto) =>
  texto
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

function formularioDe(edital) {
  const f = {};
  CAMPOS_TEXTO.forEach((c) => {
    f[c] = edital[c] ?? "";
  });
  Object.assign(f, prazosDoEdital(edital));
  f.tags = Array.isArray(edital.tags) ? [...edital.tags] : [];
  f.pesquisadores = Array.isArray(edital.pesquisadores_necessarios)
    ? edital.pesquisadores_necessarios.join("\n")
    : "";
  return f;
}

// Só o que mudou desde o último estado salvo vai para o servidor.
function diferencas(form, base) {
  const payload = {};
  CAMPOS_TEXTO.forEach((c) => {
    if (form[c] !== base[c]) payload[c] = form[c];
  });
  const resumoPrazos = resumoPrazosDe(form);
  if (resumoPrazos !== resumoPrazosDe(base)) payload.resumo_prazos = resumoPrazos;
  PARTES_RESUMO_PRAZOS.forEach(({ campo, copia }) => {
    if (copia && form[campo] !== base[campo]) payload[copia] = form[campo];
  });
  if (JSON.stringify(form.tags) !== JSON.stringify(base.tags)) payload.tags = form.tags;
  const novos = linhasDe(form.pesquisadores);
  if (JSON.stringify(novos) !== JSON.stringify(linhasDe(base.pesquisadores))) {
    payload.pesquisadores_necessarios = novos;
  }
  return payload;
}

function validar(form, base) {
  if (!form.titulo.trim()) return "O título não pode ficar vazio.";
  if (!form.organizacao.trim()) return "A organização não pode ficar vazia.";
  if (!form.edital_link.trim()) return "O link do PDF do edital não pode ficar vazio.";
  for (const c of CAMPOS_DATA) {
    const v = (form[c] || "").trim();
    // só cobra o formato de datas que o gerente mexeu
    if (v !== (base[c] || "").trim() && v && v !== "--" && !FORMATO_DATA.test(v)) {
      return "Use o formato dd/mm/aaaa nas datas (ou deixe em branco).";
    }
  }
  return "";
}


// --- Formulário de curadoria -------------------------------------------------
// Responsável, cargo e data da avaliação são gravados pelo servidor (gerente logado).
function curadoriaDe(edital) {
  const salva = edital.curadoria || {};
  return {
    criterios: Object.fromEntries(CRITERIOS_CURADORIA.map(({ chave }) => [chave, salva.criterios?.[chave] ?? null])),
    motivo_reprovacao: salva.motivo_reprovacao || "",
    motivo_outro: salva.motivo_outro || "",
  };
}

const curadoriaAlterada = (a, b) => JSON.stringify(a) !== JSON.stringify(b);

// ---------------------------------------------------------------------------

// Página exclusiva de gerentes. O servidor também confere o cargo em todas as rotas.
// Com `novo`, é o cadastro manual: o mesmo formulário, vazio. O edital criado
// entra nos pendentes da triagem (ou já é aceito, se o gerente preferir).
// `novo`: cadastro manual na triagem. `publicado`: edição de um edital já aceito
// (mesmo formulário, sem aceitar/descartar; as mudanças valem na hora para todos).
export default function EditalTriagemDetalhe({ novo = false, publicado = false }) {
  const usuario = usuarioAtual();
  if (!usuario.id) return <Navigate to="/" replace />;
  if (usuario.cargo !== "GERENTE") return <Navigate to="/editais-abertos" replace />;
  return <Revisao novo={novo} publicado={publicado} />;
}

function CampoForm({ def, valor, onChange }) {
  const id = `campo-${def.nome}`;
  return (
    <div className={def.cheio ? "md:col-span-2" : ""}>
      <label htmlFor={id} className="block text-sm font-semibold text-texto">
        {def.label}
        {def.obrigatorio && <Obrigatorio />}
      </label>
      {def.tipo === "area" ? (
        <textarea
          id={id}
          rows={def.linhas || 3}
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          className={INPUT}
        />
      ) : (
        <input
          id={id}
          type="text"
          value={valor}
          placeholder={def.tipo === "data" ? "dd/mm/aaaa" : undefined}
          onChange={(e) => onChange(e.target.value)}
          className={INPUT}
        />
      )}
      {def.ajuda && <p className="mt-1 text-xs text-gray-500">{def.ajuda}</p>}
    </div>
  );
}

function Revisao({ novo, publicado }) {
  useTitulo(novo ? "Cadastrar edital" : publicado ? "Editar edital" : "Revisar edital");
  const { id } = useParams();
  // endereços da API: editais publicados têm rotas próprias, fora da triagem
  const baseApi = (editalId) => (publicado ? `/editais/${editalId}` : `/triagem/editais/${editalId}`);
  const urlCarga = publicado ? `/editais/${id}/edicao` : `/triagem/editais/${id}`;
  const voltarPara = publicado ? `/editais/${id}` : "/editais-triagem";
  const navigate = useNavigate();
  const location = useLocation();

  const [edital, setEdital] = useState(null);
  const [form, setForm] = useState(null);
  const [baseline, setBaseline] = useState(null); // último estado salvo no servidor
  // formulário de curadoria (só na triagem; editais publicados já passaram por ela)
  const [curadoria, setCuradoria] = useState(null);
  const [curadoriaBase, setCuradoriaBase] = useState(null);
  const [avaliacaoIA, setAvaliacaoIA] = useState(null);
  // "Conteúdo gerado pela IA" começa recolhido na revisão; aberto no cadastro, na
  // edição de publicados e quando o resumo falhou (aí os campos são preenchidos à mão)
  const [conteudoAberto, setConteudoAberto] = useState(null);
  const [arquivos, setArquivos] = useState([]);
  // no cadastro, os arquivos só sobem depois que o edital existir
  const [arquivosNovos, setArquivosNovos] = useState([]);

  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState("");
  // erro vindo do cadastro, quando o edital foi criado mas uma etapa seguinte falhou
  const [erroForm, setErroForm] = useState(location.state?.erro || "");
  const [erroArquivos, setErroArquivos] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [decidindo, setDecidindo] = useState(false);
  const [enviandoArquivos, setEnviandoArquivos] = useState(false);
  const [mostrarSalvo, setMostrarSalvo] = useState(false);
  const [modal, setModal] = useState(null); // "aceitar" | "descartar" | "cadastrar" | { arquivo }
  const inputArquivoRef = useRef(null);

  // o usuário é identificado pelo token da sessão (ver api/client.js)
  const query = "";

  // o erro vindo do cadastro só aparece uma vez
  useEffect(() => {
    if (location.state?.erro) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const carregar = useCallback(() => {
    setCarregando(true);
    return apiFetch(novo ? `/triagem/editais/novo?${query}` : `${urlCarga}?${query}`)
      .then((e) => {
        const f = formularioDe(e);
        setEdital(e);
        setForm(f);
        setBaseline(f);
        setArquivos(e.arquivos || []);
        const c = curadoriaDe(e);
        setCuradoria(c);
        setCuradoriaBase(c);
        setAvaliacaoIA(e.curadoria_ia || null);
        setConteudoAberto((aberto) => aberto ?? (novo || publicado || e.resumo_status === "falhou"));
      })
      .catch((err) => setErroCarga(err.message))
      .finally(() => setCarregando(false));
  }, [novo, publicado, query, urlCarga]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    carregar();
  }, [id, carregar]);

  const mudancas = useMemo(
    () => (form && baseline ? diferencas(form, baseline) : {}),
    [form, baseline]
  );
  const comCuradoria = !publicado;
  const curadoriaMudou = comCuradoria && curadoria && curadoriaBase && curadoriaAlterada(curadoria, curadoriaBase);
  const alterado = Object.keys(mudancas).length > 0 || arquivosNovos.length > 0 || Boolean(curadoriaMudou);
  const pendenciasAceite = comCuradoria && curadoria ? pendenciasCuradoria(curadoria) : [];
  const ocupado = salvando || decidindo || enviandoArquivos;

  // avisa antes de fechar/recarregar a aba com alterações não salvas
  useEffect(() => {
    if (!alterado) return undefined;
    const aviso = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [alterado]);

  function atualizar(campo, valor) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  function alternarArea(area) {
    setForm((f) => ({
      ...f,
      tags: f.tags.includes(area) ? f.tags.filter((t) => t !== area) : [...f.tags, area],
    }));
  }

  async function gravarCuradoria(editalId, dados = curadoria) {
    const gravada = await apiFetch(`/triagem/editais/${editalId}/curadoria`, {
      method: "PUT",
      body: JSON.stringify(dados),
    });
    setEdital((e) => (e ? { ...e, curadoria: gravada } : e));
    return gravada;
  }

  // `gravarCuradoriaSempre`: grava o formulário de curadoria mesmo sem mudanças (antes de
  // aceitar, para os valores sugeridos, como responsável e data, ficarem salvos).
  async function salvar(gravarCuradoriaSempre = false) {
    setErroForm("");
    const problema = validar(form, baseline);
    if (problema) {
      setErroForm(problema);
      return false;
    }
    const gravarCur = comCuradoria && (curadoriaMudou || gravarCuradoriaSempre);
    if (Object.keys(mudancas).length === 0 && !gravarCur) return true;

    setSalvando(true);
    try {
      if (Object.keys(mudancas).length > 0) {
        const atualizado = await apiFetch(`${baseApi(id)}?${query}`, {
          method: "PATCH",
          body: JSON.stringify(mudancas),
        });
        const f = formularioDe(atualizado);
        setEdital(atualizado);
        setForm(f);
        setBaseline(f);
      }
      if (gravarCur) {
        await gravarCuradoria(id);
        setCuradoriaBase(curadoria);
      }
      setMostrarSalvo(true);
      setTimeout(() => setMostrarSalvo(false), 2500);
      return true;
    } catch (err) {
      setErroForm(err.message);
      return false;
    } finally {
      setSalvando(false);
    }
  }

  // edital publicado: salva e volta para a página dele
  async function salvarPublicado() {
    if (await salvar()) {
      avisar("Edital atualizado.");
      navigate(voltarPara);
    }
  }

  async function decidir(acao, motivo = null) {
    setModal(null);
    setErroForm("");
    setDecidindo(true);
    try {
      // as correções pendentes (e o formulário de curadoria) são salvas antes da decisão
      if (acao === "aceitar" && !(await salvar(true))) return;
      // no descarte, o motivo escolhido na janela vira o motivo da reprovação da curadoria
      if (acao === "descartar" && comCuradoria && Object.values(curadoria.criterios).some(Boolean)) {
        const conhecido = !motivo || MOTIVOS_DESCARTE_EDITAL.includes(motivo) || motivo === MOTIVO_OUTRO;
        await gravarCuradoria(id, {
          ...curadoria,
          motivo_reprovacao: conhecido ? motivo || "" : MOTIVO_OUTRO,
          motivo_outro: conhecido ? "" : motivo,
        });
      }
      const extra = motivo ? `&motivo=${encodeURIComponent(motivo)}` : "";
      await apiFetch(`/triagem/editais/${id}/${acao}?${query}${extra}`, { method: "POST" });
      navigate("/editais-triagem", {
        state: {
          aviso:
            acao === "aceitar"
              ? "Edital aceito. Ele já aparece na lista de editais para todos os usuários."
              : "Edital descartado e movido para Arquivados.",
        },
      });
    } catch (err) {
      setErroForm(err.message);
    } finally {
      setDecidindo(false);
    }
  }

  async function subirArquivos(editalId, lista) {
    const formData = new FormData();
    lista.forEach((a) => formData.append("arquivos", a));
    await apiFetch(`${baseApi(editalId)}/arquivos?${query}`, {
      method: "POST",
      headers: {},
      body: formData,
    });
  }

  // cadastro manual: cria o edital nos pendentes, sobe os arquivos e, se pedido, aceita
  async function cadastrar(aceitar) {
    setModal(null);
    setErroForm("");
    const problema = validar(form, baseline);
    if (problema) {
      setErroForm(problema);
      return;
    }

    setSalvando(true);
    let criado;
    try {
      criado = await apiFetch(`/triagem/editais?${query}`, {
        method: "POST",
        body: JSON.stringify(mudancas),
      });
    } catch (err) {
      setErroForm(err.message);
      setSalvando(false);
      return;
    }

    // daqui em diante o edital já existe: se algo falhar, o gerente continua na revisão dele
    try {
      if (arquivosNovos.length > 0) await subirArquivos(criado.id, arquivosNovos);
      if (aceitar || curadoriaMudou) await gravarCuradoria(criado.id);
    } catch (err) {
      navigate(`/editais-triagem/${criado.id}`, {
        replace: true,
        state: {
          erro: `O edital foi cadastrado nos pendentes, mas os arquivos ou a curadoria não foram salvos: ${err.message}`,
        },
      });
      return;
    }
    try {
      if (aceitar) {
        await apiFetch(`/triagem/editais/${criado.id}/aceitar?${query}`, { method: "POST" });
      }
    } catch (err) {
      navigate(`/editais-triagem/${criado.id}`, {
        replace: true,
        state: { erro: `O edital foi cadastrado nos pendentes, mas não foi aceito: ${err.message}` },
      });
      return;
    } finally {
      setSalvando(false);
    }
    navigate("/editais-triagem", {
      replace: true,
      state: {
        aviso: aceitar
          ? "Edital cadastrado e aceito. Ele já aparece na lista de editais para todos os usuários."
          : "Edital cadastrado nos pendentes da triagem.",
      },
    });
  }

  async function enviarArquivos(event) {
    const selecionados = Array.from(event.target.files || []);
    event.target.value = "";
    if (selecionados.length === 0) return;

    setErroArquivos("");
    const grande = selecionados.find((a) => a.size > TAMANHO_MAXIMO_ARQUIVO);
    if (grande) {
      setErroArquivos(`"${grande.name}" passa do limite de 25 MB.`);
      return;
    }

    if (novo) {
      setArquivosNovos((prev) => [...prev, ...selecionados]);
      return;
    }

    setEnviandoArquivos(true);
    try {
      await subirArquivos(id, selecionados);
      const atual = await apiFetch(`${urlCarga}?${query}`);
      setArquivos(atual.arquivos || []);
    } catch (err) {
      setErroArquivos(err.message);
    } finally {
      setEnviandoArquivos(false);
    }
  }

  async function removerArquivo(arquivo) {
    setModal(null);
    setErroArquivos("");
    try {
      await apiFetch(`${baseApi(id)}/arquivos/${arquivo.id}?${query}`, {
        method: "DELETE",
      });
      setArquivos((prev) => prev.filter((a) => a.id !== arquivo.id));
    } catch (err) {
      setErroArquivos(err.message);
    }
  }

  const prazoVencido = form ? statusEdital(form.prazo_limite) === "Vencido" : false;

  // `recolhivel`: { aberto, alternar } deixa a seção abrir e fechar pela setinha do título
  function renderSecao(titulo, classe = "", recolhivel = null) {
    const secao = SECOES_FORM.find((s) => s.titulo === titulo);
    const campos = secao.campos.filter((c) => (c.origem || c.nome) in edital);
    if (campos.length === 0) return null;
    const aberto = recolhivel ? recolhivel.aberto : true;
    return (
      <section className={`rounded-xl border border-borda bg-cinza p-6 ${classe}`}>
        <TituloSecao
          Icone={secao.icone}
          titulo={(novo && secao.tituloNovo) || secao.titulo}
          aberto={aberto}
          onAlternar={recolhivel?.alternar}
        >
          {recolhivel && !aberto && (
            <button
              type="button"
              onClick={recolhivel.alternar}
              className="cursor-pointer text-sm font-semibold text-primaria hover:underline"
            >
              Mostrar {campos.length} campos
            </button>
          )}
        </TituloSecao>
        {aberto && (
          <div className={`mt-4 grid grid-cols-1 gap-5 ${secao.grade || "md:grid-cols-2"}`}>
            {campos.map((def) => (
              <CampoForm key={def.nome} def={def} valor={form[def.nome]} onChange={(v) => atualizar(def.nome, v)} />
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <>
      <LayoutPagina cabecalho={<Header modo="voltar" voltarPara={voltarPara} faixa />}>

        {carregando && <EsqueletoPagina secoes={3} />}

        {erroCarga && (
          <div className="mt-12 text-center">
            <p className="text-red-600">{erroCarga}</p>
            <Link
              to={publicado ? "/editais-abertos" : "/editais-triagem"}
              className="mt-4 inline-block text-sm font-semibold text-primaria hover:underline"
            >
              {publicado ? "Voltar para os editais" : "Voltar para a triagem"}
            </Link>
          </div>
        )}

        {form && edital && (
          <>
            <header>

              <h1 className="mt-1 text-3xl font-bold tracking-tight text-texto">
                {novo ? "Cadastrar edital" : publicado ? "Editar edital" : "Revisar edital"}
              </h1>
              {publicado && (
                <p className="mt-2 max-w-3xl text-sm text-gray-600">
                  Este edital já foi aceito na triagem e está visível para todos: as alterações valem assim que forem
                  salvas.
                </p>
              )}

              <div className="mt-4 flex flex-wrap gap-3">
                {!novo && edital.edital_link && (
                  <a
                    href={edital.edital_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-md border border-primaria bg-primaria px-4 py-2 text-sm font-semibold text-white transition hover:bg-primaria-escura"
                  >
                    <ArrowTopRightOnSquareIcon className="h-4 w-4" />
                    Abrir o PDF do edital
                  </a>
                )}
                {!novo && edital.pagina_link && (
                  <a
                    href={edital.pagina_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-md border border-primaria bg-white px-4 py-2 text-sm font-semibold text-primaria transition hover:bg-primaria/10"
                  >
                    <ArrowTopRightOnSquareIcon className="h-4 w-4" />
                    Página do edital na agência
                  </a>
                )}
              </div>
            </header>

            {!novo && (
              <SituacaoResumo edital={edital} temAlteracoes={alterado} onResumoGerado={carregar} />
            )}
            {!novo && edital.erratas?.length > 0 && <ListaErratas erratas={edital.erratas} />}

            {/* Telas largas: duas colunas (identificação e arquivos | prazos e áreas);
                o conteúdo e a curadoria, mais extensos, ocupam a largura toda. */}
            <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
              <div className="flex flex-col gap-6">
                {renderSecao("Identificação")}
                <section className="flex-1 rounded-xl border border-borda bg-cinza p-6">
                  <TituloSecao Icone={PaperClipIcon} titulo="Arquivos complementares">
                    <button
                      type="button"
                      onClick={() => inputArquivoRef.current?.click()}
                      disabled={ocupado}
                      className="inline-flex items-center gap-2 rounded-md border border-primaria bg-white px-4 py-2 text-sm font-semibold text-primaria transition hover:bg-primaria/10 disabled:opacity-50"
                    >
                      <ArrowUpTrayIcon className="h-4 w-4" />
                      {enviandoArquivos ? "Enviando..." : "Adicionar arquivos"}
                    </button>
                    <input
                      ref={inputArquivoRef}
                      type="file"
                      multiple
                      className="hidden"
                      data-testid="input-arquivos"
                      onChange={enviarArquivos}
                    />
                  </TituloSecao>

                  {erroArquivos && (
                    <p role="alert" className="mt-3 text-sm text-red-600">
                      {erroArquivos}
                    </p>
                  )}

                  {novo ? (
                    arquivosNovos.length === 0 ? (
                      <p className="mt-4 text-sm text-gray-500">Nenhum arquivo anexado.</p>
                    ) : (
                      <ul className="mt-4 space-y-2">
                        {arquivosNovos.map((a, i) => (
                          <li
                            key={`${a.name}-${i}`}
                            className="flex items-center gap-2 rounded-lg border border-borda bg-white px-3 py-2"
                          >
                            <PaperClipIcon className="h-4 w-4 shrink-0 text-icone" />
                            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-texto">
                              {a.name}
                            </span>
                            <span className="shrink-0 text-xs text-gray-500">{formatarTamanho(a.size)}</span>
                            <button
                              type="button"
                              aria-label={`Remover ${a.name}`}
                              onClick={() => setArquivosNovos((prev) => prev.filter((_, j) => j !== i))}
                              disabled={ocupado}
                              className="shrink-0 cursor-pointer rounded-full p-1 text-gray-500 transition hover:bg-red-50 hover:text-perigo disabled:opacity-50"
                            >
                              <TrashIcon className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )
                  ) : arquivos.length === 0 ? (
                    <p className="mt-4 text-sm text-gray-500">Nenhum arquivo anexado.</p>
                  ) : (
                    <ul className="mt-4 space-y-2">
                      {arquivos.map((a) => (
                        <li
                          key={a.id}
                          className="flex items-center gap-2 rounded-lg border border-borda bg-white px-3 py-2"
                        >
                          <PaperClipIcon className="h-4 w-4 shrink-0 text-icone" />
                          <button
                            type="button"
                            onClick={() =>
                              baixarArquivo(`/editais/${id}/arquivos/${a.id}/download`, a.nome_arquivo).catch((err) =>
                                avisar(err.message || "Não foi possível baixar o arquivo.", "erro")
                              )
                            }
                            className="min-w-0 flex-1 truncate text-left text-sm font-semibold text-texto hover:text-primaria"
                          >
                            {a.nome_arquivo}
                          </button>
                          <span className="shrink-0 text-xs text-gray-500">
                            {formatarTamanho(a.tamanho_bytes)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remover ${a.nome_arquivo}`}
                            onClick={() => setModal({ arquivo: a })}
                            disabled={ocupado}
                            className="shrink-0 rounded-full p-1 text-gray-500 transition hover:bg-red-50 hover:text-perigo disabled:opacity-50"
                          >
                            <TrashIcon className="h-4 w-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
              <div className="flex flex-col gap-6">
                {renderSecao("Prazos")}
                <section className="flex-1 rounded-xl border border-borda bg-cinza p-6">
                  <TituloSecao Icone={TagIcon} titulo="Áreas" />
                  <div className="mt-4 flex flex-wrap gap-2">
                    {[...AREAS, ...form.tags.filter((t) => !AREAS.includes(t))].map((area) => {
                      const ativa = form.tags.includes(area);
                      return (
                        <button
                          key={area}
                          type="button"
                          aria-pressed={ativa}
                          onClick={() => alternarArea(area)}
                          className={
                            "cursor-pointer rounded border px-3 py-1.5 text-sm font-bold transition " +
                            (ativa
                              ? "border-primaria-clara bg-primaria-suave/40 text-primaria"
                              : "border-borda bg-white text-gray-500 hover:border-primaria-clara hover:text-primaria")
                          }
                        >
                          {area}
                        </button>
                      );
                    })}
                  </div>

                  <label
                    htmlFor="campo-pesquisadores"
                    className="mt-6 block text-sm font-semibold text-texto"
                  >
                    Perfis de pesquisadores necessários
                  </label>
                  <textarea
                    id="campo-pesquisadores"
                    rows={4}
                    value={form.pesquisadores}
                    onChange={(e) => atualizar("pesquisadores", e.target.value)}
                    className={INPUT}
                  />
                  <p className="mt-1 text-xs text-gray-500">Um perfil por linha.</p>
                </section>
              </div>
            </div>

            {renderSecao("Conteúdo gerado pela IA", "mt-8", {
              aberto: Boolean(conteudoAberto),
              alternar: () => setConteudoAberto((a) => !a),
            })}

            {/* linha horizontal separando o conteúdo do edital da avaliação */}
            {comCuradoria && curadoria && <hr className="my-8 border-borda" />}
            {comCuradoria && curadoria && (
              <FormularioCuradoria
                valor={curadoria}
                onChange={setCuradoria}
                registro={edital.curadoria}
                avaliacaoIA={avaliacaoIA}
                onAvaliacaoIA={setAvaliacaoIA}
                editalId={novo ? null : id}
                temAlteracoes={Object.keys(mudancas).length > 0}
                desabilitado={ocupado}
              />
            )}

            <div className="rodape-fixo sticky bottom-0 rounded-b-xl -mx-5 mt-8 border-t border-borda bg-white px-5 py-4 sm:-mx-8 sm:px-8">
              {erroForm && (
                <p role="alert" className="mb-3 text-sm text-red-600">
                  {erroForm}
                </p>
              )}
              {prazoVencido && (
                <p className="mb-3 flex items-center gap-2 text-sm text-amber-800">
                  <ExclamationTriangleIcon className="h-4 w-4 shrink-0" />
                  {publicado
                    ? "O prazo final já passou: o edital fica na aba Vencidos e não recebe novos projetos."
                    : "O prazo final já passou: se você aceitar, o edital aparecerá na aba Vencidos."}
                </p>
              )}
              {publicado ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Link
                    to={voltarPara}
                    className="rounded-md border border-borda bg-white px-4 py-2 text-sm font-semibold text-texto transition hover:bg-gray-50"
                  >
                    {alterado ? "Cancelar" : "Voltar ao edital"}
                  </Link>
                  <div className="flex flex-wrap items-center gap-3">
                    {mostrarSalvo ? (
                      <span role="status" className="text-sm font-medium text-primaria">
                        Alterações salvas
                      </span>
                    ) : (
                      alterado && <span className="text-sm text-gray-500">Alterações não salvas</span>
                    )}
                    <button
                      type="button"
                      onClick={salvarPublicado}
                      disabled={!alterado || ocupado}
                      className="cursor-pointer rounded-md border border-primaria bg-primaria px-4 py-2 text-sm font-semibold text-white transition hover:bg-primaria-escura disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {salvando ? "Salvando..." : "Salvar alterações"}
                    </button>
                  </div>
                </div>
              ) : novo ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Link
                    to="/editais-triagem"
                    className="rounded-md border border-borda bg-white px-4 py-2 text-sm font-semibold text-texto transition hover:bg-gray-50"
                  >
                    Cancelar
                  </Link>
                  <div className="flex flex-wrap items-center gap-3">
                    <SeloResultadoCuradoria curadoria={curadoria} />
                    <button
                      type="button"
                      onClick={() => cadastrar(false)}
                      disabled={ocupado}
                      className="cursor-pointer rounded-md border border-primaria bg-white px-4 py-2 text-sm font-semibold text-primaria transition hover:bg-primaria/10 disabled:opacity-50"
                    >
                      {salvando ? "Cadastrando..." : "Salvar nos pendentes"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setModal("cadastrar")}
                      disabled={ocupado || pendenciasAceite.length > 0}
                      title={pendenciasAceite.length > 0 ? `Para aceitar, ${pendenciasAceite.join("; ")}.` : undefined}
                      className="cursor-pointer rounded-md border border-primaria bg-primaria px-4 py-2 text-sm font-semibold text-white transition hover:bg-primaria-escura disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Cadastrar e aceitar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setModal("descartar")}
                    disabled={ocupado}
                    className="rounded-md border border-perigo bg-white px-4 py-2 text-sm font-semibold text-perigo transition hover:bg-perigo/10 disabled:opacity-50"
                  >
                    Descartar edital
                  </button>

                  <div className="flex flex-wrap items-center gap-3">
                    {mostrarSalvo ? (
                      <span role="status" className="text-sm font-medium text-primaria">
                        Alterações salvas
                      </span>
                    ) : (
                      alterado && <span className="text-sm text-gray-500">Alterações não salvas</span>
                    )}
                    <SeloResultadoCuradoria curadoria={curadoria} />
                    <button
                      type="button"
                      onClick={() => salvar()}
                      disabled={!alterado || ocupado}
                      className="rounded-md border border-primaria bg-white px-4 py-2 text-sm font-semibold text-primaria transition hover:bg-primaria/10 disabled:opacity-50"
                    >
                      {salvando ? "Salvando..." : "Salvar alterações"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setModal("aceitar")}
                      disabled={ocupado || pendenciasAceite.length > 0}
                      title={pendenciasAceite.length > 0 ? `Para aceitar, ${pendenciasAceite.join("; ")}.` : undefined}
                      className="rounded-md border border-primaria bg-primaria px-4 py-2 text-sm font-semibold text-white transition hover:bg-primaria-escura disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Aceitar edital
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </LayoutPagina>

      <PerguntaModal
        aberto={modal === "aceitar"}
        tipo="confirmacao"
        variante="positivo"
        titulo="Aceitar edital?"
        mensagem={
          "Ele passará a aparecer na lista de editais para colaboradores e gerentes." +
          (alterado ? " As alterações não salvas serão gravadas antes." : "")
        }
        textoConfirmar="Aceitar"
        textoCancelar="Cancelar"
        aoConfirmar={() => decidir("aceitar")}
        aoFechar={() => setModal(null)}
      />
      <PerguntaModal
        aberto={modal === "cadastrar"}
        tipo="confirmacao"
        variante="positivo"
        titulo="Cadastrar e aceitar edital?"
        mensagem="Ele passará a aparecer na lista de editais para colaboradores e gerentes, sem passar pelos pendentes."
        textoConfirmar="Cadastrar e aceitar"
        textoCancelar="Cancelar"
        aoConfirmar={() => cadastrar(true)}
        aoFechar={() => setModal(null)}
      />
      <MotivoModal
        aberto={modal === "descartar"}
        titulo="Descartar edital?"
        mensagem="Ele irá para Arquivados e deixará de aparecer na triagem. Um gerente pode desarquivá-lo depois."
        motivos={MOTIVOS_DESCARTE_EDITAL}
        motivoInicial={(curadoria && motivoDaCuradoria(curadoria)) || avaliacaoIA?.motivo_reprovacao || ""}
        textoConfirmar="Descartar"
        textoCancelar="Não descartar"
        aoConfirmar={(motivo) => decidir("descartar", motivo)}
        aoFechar={() => setModal(null)}
      />
      <PerguntaModal
        aberto={Boolean(modal && modal.arquivo)}
        tipo="confirmacao"
        titulo="Remover arquivo?"
        mensagem={modal?.arquivo ? `"${modal.arquivo.nome_arquivo}" será removido deste edital.` : ""}
        textoConfirmar="Remover"
        textoCancelar="Cancelar"
        aoConfirmar={() => removerArquivo(modal.arquivo)}
        aoFechar={() => setModal(null)}
      />
    </>
  );
}


// Resumo da IA que falhou (com o motivo e uma nova tentativa) ou avisos do resumo.
function SituacaoResumo({ edital, temAlteracoes, onResumoGerado }) {
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const { execucao, acompanhar, executando } = useExecucaoPipeline((final) => {
    if (final.status === "concluido") {
      avisar("Resumo gerado pela IA. Os campos vazios foram preenchidos.");
      onResumoGerado();
    } else {
      setErro(final.mensagem || "A nova tentativa não deu certo.");
    }
  });

  // retoma o acompanhamento se a página abriu com uma tentativa em andamento
  useEffect(() => {
    if (edital.reprocessamento?.status === "executando") acompanhar(edital.reprocessamento);
  }, [edital.reprocessamento, acompanhar]);

  async function tentarDeNovo() {
    setErro("");
    setEnviando(true);
    try {
      const res = await apiFetch(`/editais/${edital.id}/resumo/reprocessar`, { method: "POST" });
      acompanhar(res.execucao);
    } catch (err) {
      setErro(err.message);
    } finally {
      setEnviando(false);
    }
  }

  const avisos = Array.isArray(edital.resumo_avisos) ? edital.resumo_avisos : [];
  if (edital.resumo_status !== "falhou") {
    if (avisos.length === 0) return null;
    return (
      <div className={`mt-6 rounded-xl border px-5 py-4 text-sm ${classesDoTom("alerta")}`}>
        <p className="font-semibold">Confira o resumo com atenção</p>
        <ul className="mt-1 list-disc pl-5">
          {avisos.map((a) => <li key={a}>{a}</li>)}
        </ul>
      </div>
    );
  }

  const rodando = enviando || executando;
  return (
    <div role="alert" className={`mt-6 rounded-xl border px-5 py-4 text-sm ${classesDoTom("perigo")}`}>
      <p className="font-semibold">A IA não conseguiu resumir este edital</p>
      <p className="mt-1">
        Motivo: {edital.resumo_erro || "não informado"}
        {edital.resumo_tentativas > 0 && ` (${edital.resumo_tentativas} ${edital.resumo_tentativas === 1 ? "tentativa" : "tentativas"})`}
      </p>
      <p className="mt-1">
        Os campos abaixo podem ser preenchidos à mão. A busca automática tenta de novo até 3 vezes; uma
        nova tentativa agora só preenche os campos que estiverem vazios.
      </p>
      {erro && <p className="mt-2 font-semibold">{erro}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={tentarDeNovo}
          disabled={rodando || temAlteracoes}
          title={temAlteracoes ? "Salve ou descarte suas alterações antes" : undefined}
          className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-800 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {rodando ? "Resumindo com a IA..." : "Tentar resumir de novo"}
        </button>
        {executando && execucao && (
          <span className="text-xs">Iniciada em {horaDe(execucao.iniciado_em)}. Pode levar alguns minutos.</span>
        )}
      </div>
    </div>
  );
}

function ListaErratas({ erratas }) {
  return (
    <section className={`mt-6 rounded-xl border px-5 py-4 text-sm ${classesDoTom("alerta")}`}>
      <p className="font-semibold">
        {erratas.length === 1 ? "Retificação publicada" : `${erratas.length} retificações publicadas`}: confira se
        algo no resumo mudou.
      </p>
      <ul className="mt-2 space-y-1">
        {erratas.map((e) => (
          <li key={e.id}>
            <a href={e.link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
              {e.titulo}
            </a>{" "}
            <span className="text-xs opacity-75">(detectada em {horaDe(e.detectada_em)})</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
