import { useRef, useState } from "react";
import { UserIcon, PlusIcon, XMarkIcon, PaperClipIcon, GlobeAltIcon } from "@heroicons/react/24/solid";
import {
  IdentificationIcon as IconeIdentificacao,
  CalendarDaysIcon as IconePrazos,
  DocumentTextIcon as IconeEscopo,
  TagIcon as IconeClassificacao,
  UserGroupIcon as IconeEquipe,
  PaperClipIcon as IconeArquivos,
} from "@heroicons/react/24/outline";
import { API_URL } from "../../api/client.js";
import Obrigatorio from "../Obrigatorio.jsx";
import SeletorChips from "../SeletorChips.jsx";
import useBuscaUsuarios from "../../hooks/useBuscaUsuarios.js";
import { avisar } from "../Avisos.jsx";
import { CARGO_EXTERNO } from "../../constants/cargos.js";
import CadastroPesquisadorModal from "./CadastroPesquisadorModal.jsx";
import { formatarTamanho, mascaraValor, numeroParaValor, valorParaNumero } from "../../utils/formato.js";
import {
  REPASSE_RECURSO,
  OPCOES_ODS,
  AREAS_INTERESSE,
  MAX_ODS,
  MAX_AREAS,
  PLACEHOLDER_ESCOPO,
} from "../../constants/projeto.js";

const INPUT =
  "mt-1 w-full rounded-md border border-borda bg-white px-3 py-2 text-sm text-texto outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30";
const SECAO = "mt-6 rounded-xl border border-borda bg-cinza p-6";
const TITULO_SECAO = "flex items-center gap-2 text-lg text-primaria";
const ICONE_TITULO = "h-5 w-5 shrink-0";
const LABEL = "block text-sm font-semibold text-texto";

/**
 * Formulário de projeto, usado no cadastro e na edição.
 *
 * `inicial`: valores iniciais (nome, descricao, coordenador {id, nome}, previsaoInicio,
 *   previsaoTermino, valor (número), repasseRecurso, ods, areasInteresse,
 *   equipe [{id?, usuario_id, nome, eh_solicitante}], arquivos [{id, nome_arquivo, tamanho_bytes}]).
 * `onEnviar({ dados, equipe, arquivosNovos, arquivosRemovidos })`: grava; se lançar
 *   um erro, a mensagem aparece no rodapé do formulário.
 */
export default function FormularioProjeto({
  inicial,
  nomeSolicitante,
  onEnviar,
  textoEnviar,
  textoEnviando = "Enviando...",
  bloqueado = false,
}) {
  const [nome, setNome] = useState(inicial.nome ?? "");
  const [descricao, setDescricao] = useState(inicial.descricao ?? "");
  const [coordenador, setCoordenador] = useState(inicial.coordenador ?? null);
  const [previsaoInicio, setPrevisaoInicio] = useState(inicial.previsaoInicio ?? "");
  const [previsaoTermino, setPrevisaoTermino] = useState(inicial.previsaoTermino ?? "");
  const [valor, setValor] = useState(numeroParaValor(inicial.valor));
  const [repasseRecurso, setRepasseRecurso] = useState(inicial.repasseRecurso ?? "");
  const [ods, setOds] = useState(inicial.ods ?? []);
  const [areasInteresse, setAreasInteresse] = useState(inicial.areasInteresse ?? []);
  const [equipe, setEquipe] = useState(inicial.equipe ?? []);
  const [arquivosExistentes, setArquivosExistentes] = useState(inicial.arquivos ?? []);
  const [arquivosRemovidos, setArquivosRemovidos] = useState([]);
  const [arquivosNovos, setArquivosNovos] = useState([]);

  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState("");

  async function enviar(e) {
    e.preventDefault();
    if (!coordenador) {
      setErroEnvio("Selecione um coordenador válido na lista de sugestões.");
      return;
    }
    if (!repasseRecurso) {
      setErroEnvio("Selecione para onde vai o repasse de recurso.");
      return;
    }
    if (previsaoInicio && previsaoTermino && previsaoTermino < previsaoInicio) {
      setErroEnvio("A previsão de término não pode ser antes da previsão de início.");
      return;
    }
    setEnviando(true);
    setErroEnvio("");
    try {
      await onEnviar({
        dados: {
          nome,
          descricao,
          // projeto antigo sem vínculo (coordenador_id nulo) e coordenador não trocado: não altera
          coordenador_id: coordenador.id,
          valor: valorParaNumero(valor),
          previsao_inicio: previsaoInicio || null,
          previsao_termino: previsaoTermino || null,
          repasse_recurso: repasseRecurso,
          ods,
          areas_interesse: areasInteresse,
        },
        equipe,
        arquivosNovos,
        arquivosRemovidos,
      });
    } catch (err) {
      setErroEnvio(err.message || "Não foi possível salvar o projeto.");
    } finally {
      setEnviando(false);
    }
  }

  const arquivos = [
    ...arquivosExistentes.map((a) => ({
      chave: `existente-${a.id}`,
      nome: a.nome_arquivo,
      tamanho: a.tamanho_bytes,
      remover: () => {
        setArquivosExistentes((atual) => atual.filter((x) => x.id !== a.id));
        setArquivosRemovidos((atual) => [...atual, a.id]);
      },
    })),
    ...arquivosNovos.map((a, i) => ({
      chave: `novo-${i}-${a.name}`,
      nome: a.name,
      tamanho: a.size,
      remover: () => setArquivosNovos((atual) => atual.filter((_, j) => j !== i)),
    })),
  ];

  return (
    <form onSubmit={enviar}>
      <section className={SECAO}>
        <h2 className={TITULO_SECAO}><IconeIdentificacao className={ICONE_TITULO} aria-hidden="true" />Identificação</h2>
        <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="md:col-span-2">
            <label htmlFor="campo-nome" className={LABEL}>
              Nome do projeto
              <Obrigatorio />
            </label>
            <input id="campo-nome" type="text" required value={nome} onChange={(e) => setNome(e.target.value)} className={INPUT} />
          </div>

          <div>
            <label htmlFor="campo-solicitante" className={LABEL}>
              Solicitante
            </label>
            <input
              id="campo-solicitante"
              type="text"
              disabled
              value={nomeSolicitante}
              className="mt-1 w-full rounded-md border border-borda bg-gray-100 px-3 py-2 text-sm text-gray-500 outline-none"
            />
          </div>

          <CampoCoordenador coordenador={coordenador} onChange={setCoordenador} />
        </div>
      </section>

      <section className={SECAO}>
        <h2 className={TITULO_SECAO}><IconePrazos className={ICONE_TITULO} aria-hidden="true" />Prazos e recursos</h2>
        <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-3">
          <div>
            <label htmlFor="campo-inicio" className={LABEL}>
              Previsão de início
              <Obrigatorio />
            </label>
            <input id="campo-inicio" type="date" required min="2000-01-01" max="2100-12-31" value={previsaoInicio} onChange={(e) => setPrevisaoInicio(e.target.value)} className={INPUT} />
          </div>

          <div>
            <label htmlFor="campo-termino" className={LABEL}>
              Previsão de término
              <Obrigatorio />
            </label>
            <input id="campo-termino" type="date" required min={previsaoInicio || "2000-01-01"} max="2100-12-31" value={previsaoTermino} onChange={(e) => setPrevisaoTermino(e.target.value)} className={INPUT} />
          </div>

          <div>
            <label htmlFor="campo-valor" className={LABEL}>
              Valor total
              <Obrigatorio />
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-gray-500">R$</span>
              <input
                id="campo-valor"
                type="text"
                inputMode="decimal"
                required
                placeholder="0,00"
                value={valor}
                onChange={(e) => setValor(mascaraValor(e.target.value))}
                className="w-full rounded-md border border-borda bg-white py-2 pl-10 pr-3 text-sm text-texto outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30"
              />
            </div>
          </div>

          <fieldset className="md:col-span-3">
            <legend className={LABEL}>
              Repasse de recurso
              <Obrigatorio />
            </legend>
            <div className="mt-1 flex flex-col gap-2 sm:flex-row">
              {REPASSE_RECURSO.map((opcao) => {
                const ativo = repasseRecurso === opcao.valor;
                return (
                  <label
                    key={opcao.valor}
                    className={
                      "flex flex-1 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm transition " +
                      (ativo
                        ? "border-primaria-clara bg-primaria-suave/40 font-semibold text-primaria"
                        : "border-borda bg-white text-texto hover:border-primaria-clara")
                    }
                  >
                    <input
                      type="radio"
                      name="repasse_recurso"
                      required
                      value={opcao.valor}
                      checked={ativo}
                      onChange={() => setRepasseRecurso(opcao.valor)}
                      className="accent-primaria"
                    />
                    {opcao.label}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>
      </section>

      <section className={SECAO}>
        <h2 className={TITULO_SECAO}><IconeEscopo className={ICONE_TITULO} aria-hidden="true" />Escopo</h2>
        <label htmlFor="campo-escopo" className="sr-only">Escopo</label>
        <textarea
          id="campo-escopo"
          rows={5}
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          placeholder={PLACEHOLDER_ESCOPO}
          className={`${INPUT} mt-4`}
        />
      </section>

      <section className={SECAO}>
        <h2 className={TITULO_SECAO}><IconeClassificacao className={ICONE_TITULO} aria-hidden="true" />Classificação</h2>
        <p className="mt-4 text-sm font-semibold text-texto">Objetivos de desenvolvimento sustentável</p>
        <p className="mb-2 text-xs text-gray-500">Escolha até {MAX_ODS} ODS da ONU.</p>
        <SeletorChips opcoes={OPCOES_ODS} selecionados={ods} onChange={setOds} maximo={MAX_ODS} />

        <p className="mt-6 text-sm font-semibold text-texto">Áreas de interesse</p>
        <p className="mb-2 text-xs text-gray-500">Escolha até {MAX_AREAS} áreas.</p>
        <SeletorChips
          opcoes={AREAS_INTERESSE.map((a) => ({ valor: a, label: a }))}
          selecionados={areasInteresse}
          onChange={setAreasInteresse}
          maximo={MAX_AREAS}
        />
      </section>

      <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2">
        <section className={SECAO}>
          <h2 className={TITULO_SECAO}><IconeEquipe className={ICONE_TITULO} aria-hidden="true" />Equipe executora</h2>
          <EditorEquipe equipe={equipe} onChange={setEquipe} />
        </section>

        <section className={SECAO}>
          <h2 className={TITULO_SECAO}><IconeArquivos className={ICONE_TITULO} aria-hidden="true" />Arquivos</h2>
          <EditorArquivos arquivos={arquivos} onAdicionar={(novos) => setArquivosNovos((atual) => [...atual, ...novos])} />
        </section>
      </div>

      <div className="rodape-fixo sticky bottom-0 rounded-b-xl z-20 -mx-5 mt-8 border-t border-borda bg-white px-5 py-4 sm:-mx-8 sm:px-8">
        {erroEnvio && <p role="alert" className="mb-3 text-sm text-red-600">{erroEnvio}</p>}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={enviando || bloqueado}
            className="cursor-pointer rounded-md border border-primaria bg-primaria px-5 py-2 text-sm font-semibold text-white transition hover:bg-primaria-escura disabled:opacity-50"
          >
            {enviando ? textoEnviando : textoEnviar}
          </button>
        </div>
      </div>
    </form>
  );
}

// --- Partes do formulário ---------------------------------------------------

function Avatar({ usuarioId, nome, tamanho = "h-6 w-6", icone = "h-3.5 w-3.5" }) {
  const [falhou, setFalhou] = useState(!usuarioId);
  return (
    <span className={`relative flex ${tamanho} shrink-0 items-center justify-center overflow-hidden rounded-full bg-avatar`}>
      {falhou ? (
        <UserIcon className={`${icone} text-gray-500`} />
      ) : (
        <img
          src={`${API_URL}/usuarios/${usuarioId}/foto`}
          alt={nome}
          className="bg-primaria-fundo h-full w-full object-cover"
          onError={() => setFalhou(true)}
        />
      )}
    </span>
  );
}

const Spinner = () => (
  <svg
    className="absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-gray-500"
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
  </svg>
);

// "Pesquisador externo · Instituição", ao lado do nome de quem é de fora da SATC.
function RotuloExterno({ instituicao }) {
  return (
    <span className="flex items-center gap-1 truncate text-xs text-gray-500">
      <GlobeAltIcon className="h-3 w-3 shrink-0 text-icone" aria-hidden="true" />
      Pesquisador externo{instituicao && ` · ${instituicao}`}
    </span>
  );
}

// Lista de sugestões de usuários (busca por nome).
function Sugestoes({ texto, buscando, resultados, onEscolher, className }) {
  if (texto.trim().length < 2) return null;
  return (
    <ul className={`absolute z-10 max-h-40 w-full overflow-y-auto rounded-md border border-borda bg-white shadow-md ${className}`}>
      {buscando ? (
        <li className="px-3 py-2 text-sm text-gray-500">Buscando...</li>
      ) : resultados.length > 0 ? (
        resultados.map((u) => (
          <li
            key={u.id}
            // mousedown: escolhe antes do blur do campo fechar a lista
            onMouseDown={() => onEscolher(u)}
            className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-texto hover:bg-gray-100"
          >
            <Avatar usuarioId={u.id} nome={u.nome} tamanho="h-8 w-8" icone="h-4 w-4" />
            <span className="min-w-0">
              <span className="block truncate font-medium">{u.nome}</span>
              {u.cargo === CARGO_EXTERNO && <RotuloExterno instituicao={u.instituicao} />}
            </span>
          </li>
        ))
      ) : (
        <li className="px-3 py-2 text-sm text-gray-500">Nenhum usuário encontrado</li>
      )}
    </ul>
  );
}

function CampoCoordenador({ coordenador, onChange }) {
  const [texto, setTexto] = useState(coordenador?.nome ?? "");
  const [aberto, setAberto] = useState(false);
  const { resultados, buscando } = useBuscaUsuarios(aberto ? texto : "");
  const invalido = texto && !coordenador;

  return (
    <div className="relative">
      <label htmlFor="campo-coordenador" className={LABEL}>
        Coordenador
        <Obrigatorio />
      </label>
      <div className="relative mt-1">
        <input
          id="campo-coordenador"
          type="text"
          required
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            onChange(null);
            setAberto(true);
          }}
          onFocus={() => setAberto(true)}
          onBlur={() => setTimeout(() => setAberto(false), 150)}
          placeholder="Buscar coordenador por nome..."
          aria-invalid={invalido || undefined}
          className={`w-full rounded-md border bg-white px-3 py-2 pr-8 text-sm text-texto outline-none transition focus:ring-2 ${
            invalido
              ? "border-red-400 focus:border-red-400 focus:ring-red-400/30"
              : "border-borda focus:border-primaria focus:ring-primaria/30"
          }`}
        />
        {buscando && <Spinner />}
      </div>
      {aberto && (
        <Sugestoes
          texto={texto}
          buscando={buscando}
          resultados={resultados}
          className="mt-1"
          onEscolher={(u) => {
            onChange(u);
            setTexto(u.nome);
            setAberto(false);
          }}
        />
      )}
    </div>
  );
}

function EditorEquipe({ equipe, onChange }) {
  const [texto, setTexto] = useState("");
  const [aberto, setAberto] = useState(false);
  const [cadastrandoExterno, setCadastrandoExterno] = useState(false);
  const { resultados, buscando } = useBuscaUsuarios(
    aberto ? texto : "",
    equipe.map((m) => m.usuario_id)
  );

  return (
    <div className="mt-4 flex h-[240px] w-full flex-col rounded-md border border-borda bg-white px-3 py-2">
      <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-5 [scrollbar-gutter:stable]">
        {equipe.map((membro, i) => (
          <li
            key={membro.usuario_id ?? i}
            className={
              membro.eh_solicitante
                ? "mt-1 flex w-full items-center justify-between rounded-md border border-borda bg-gray-100 px-3 py-2 text-sm text-gray-500"
                : "flex items-center justify-between rounded-md border border-borda bg-gray-50 px-3 py-2 text-sm text-texto"
            }
          >
            <span className="flex min-w-0 items-center gap-2">
              <Avatar usuarioId={membro.usuario_id} nome={membro.nome} />
              <span className="min-w-0">
                <span className="block truncate">
                  {membro.nome}
                  {membro.eh_solicitante && <span className="ml-1 text-xs">(solicitante)</span>}
                </span>
                {membro.cargo === CARGO_EXTERNO && <RotuloExterno instituicao={membro.instituicao} />}
              </span>
            </span>
            {/* o solicitante sempre faz parte da equipe */}
            {!membro.eh_solicitante && (
              <button
                type="button"
                onClick={() => onChange(equipe.filter((_, j) => j !== i))}
                className="text-gray-500 hover:text-red-500"
                aria-label={`Remover ${membro.nome}`}
              >
                <XMarkIcon className="h-4 w-4 cursor-pointer" />
              </button>
            )}
          </li>
        ))}
      </ul>

      <div className="relative mt-2 flex items-start gap-2 border-t border-borda pt-2">
        <div className="relative flex-1">
          <input
            type="text"
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setAberto(true);
            }}
            onFocus={() => setAberto(true)}
            onBlur={() => setTimeout(() => setAberto(false), 150)}
            placeholder="Buscar integrante por nome..."
            aria-label="Buscar integrante por nome"
            className="w-full rounded-md border border-borda px-2 py-1 pr-7 text-sm text-texto outline-none focus:border-primaria focus:ring-2 focus:ring-primaria/30"
          />
          {buscando && <Spinner />}
          {aberto && (
            <Sugestoes
              texto={texto}
              buscando={buscando}
              resultados={resultados}
              className="bottom-full mb-1"
              onEscolher={(u) => {
                onChange([...equipe, { usuario_id: u.id, nome: u.nome, cargo: u.cargo, instituicao: u.instituicao }]);
                setTexto("");
                setAberto(false);
              }}
            />
          )}
        </div>
        <button
          type="button"
          onClick={() => setCadastrandoExterno(true)}
          title="Cadastrar alguém de fora da SATC, que recebe a senha por e-mail"
          className="flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-primaria bg-white px-2 py-1 text-xs font-semibold text-primaria transition hover:bg-primaria/10"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          Pesquisador externo
        </button>
      </div>

      <CadastroPesquisadorModal
        aberto={cadastrandoExterno}
        nomeInicial={texto.trim()}
        aoFechar={() => setCadastrandoExterno(false)}
        aoCadastrar={(novo) => {
          onChange([
            ...equipe,
            { usuario_id: novo.id, nome: novo.nome, cargo: novo.cargo, instituicao: novo.instituicao },
          ]);
          setTexto("");
          setCadastrandoExterno(false);
          avisar(`${novo.nome} foi cadastrado(a) e recebeu a senha em ${novo.email}. Salve o projeto para manter na equipe.`);
        }}
      />
    </div>
  );
}

function EditorArquivos({ arquivos, onAdicionar }) {
  const inputRef = useRef(null);
  return (
    <div className="mt-4 flex h-[240px] w-full flex-col rounded-md border border-borda bg-white px-3 py-2">
      <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-5 [scrollbar-gutter:stable]">
        {arquivos.map((arquivo) => (
          <li
            key={arquivo.chave}
            className="flex items-center justify-between rounded-md border border-borda bg-gray-50 px-3 py-2 text-sm text-texto"
          >
            <span className="flex min-w-0 items-center gap-2">
              <PaperClipIcon className="h-4 w-4 shrink-0" />
              <span className="truncate">{arquivo.nome}</span>
              <span className="shrink-0 text-xs text-gray-500">{formatarTamanho(arquivo.tamanho)}</span>
            </span>
            <button
              type="button"
              onClick={arquivo.remover}
              className="text-gray-500 hover:text-red-500"
              aria-label={`Remover ${arquivo.nome}`}
            >
              <XMarkIcon className="h-4 w-4 cursor-pointer" />
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-2 flex items-center justify-between border-t border-borda pt-2">
        <span className="text-xs text-gray-500">
          {arquivos.length} arquivo{arquivos.length !== 1 ? "s" : ""}
        </span>
        <input
          ref={inputRef}
          type="file"
          multiple
          onChange={(e) => {
            const novos = Array.from(e.target.files || []);
            if (novos.length) onAdicionar(novos);
            e.target.value = "";
          }}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primaria text-white transition hover:bg-primaria-escura"
          aria-label="Adicionar arquivo"
        >
          <PlusIcon className="h-4 w-4 cursor-pointer" />
        </button>
      </div>
    </div>
  );
}
