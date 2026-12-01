import useTitulo from "../hooks/useTitulo.js";
import { useState, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { apiFetch, API_URL } from "../api/client.js";
import { UserIcon, PlusIcon, XMarkIcon, PaperClipIcon } from "@heroicons/react/24/solid";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import Obrigatorio from "../components/Obrigatorio.jsx";
import IdentificacaoEdital from "../components/IdentificacaoEdital.jsx";
import { CabecalhoPagina } from "../components/Secao.jsx";
import { EsqueletoPagina } from "../components/Esqueleto.jsx";
import SeletorChips from "../components/SeletorChips.jsx";
import {
    REPASSE_RECURSO,
    OPCOES_ODS,
    AREAS_INTERESSE,
    MAX_ODS,
    MAX_AREAS,
    PLACEHOLDER_ESCOPO,
} from "../constants/projeto.js";

const INPUT =
    "mt-1 w-full rounded-md border border-borda bg-white px-3 py-2 text-sm text-texto outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30";
const SECAO = "mt-6 rounded-xl border border-borda bg-cinza p-6";
const TITULO_SECAO = "text-lg font-bold text-texto";
const LABEL = "block text-sm font-semibold text-texto";


export default function EditarProjeto() {
  useTitulo("Editar projeto");
    const { id } = useParams();
    const navigate = useNavigate();

    const [edital, setEdital] = useState(null);
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState("");

    const [nome, setNome] = useState("");
    const [descricao, setDescricao] = useState("");
    const [solicitante, setSolicitante] = useState("");
    const [coordenador, setCoordenador] = useState(null);
    const [previsaoInicio, setPrevisaoInicio] = useState("");
    const [previsaoTermino, setPrevisaoTermino] = useState("");
    const [enviando, setEnviando] = useState(false);
    const [erroEnvio, setErroEnvio] = useState("");

    const [valor, setValor] = useState("");
    const [repasseRecurso, setRepasseRecurso] = useState("");
    const [ods, setOds] = useState([]);
    const [areasInteresse, setAreasInteresse] = useState([]);

    const usuario = JSON.parse(localStorage.getItem("usuario") || "{}");
    const nomeSolicitante = usuario.nome || usuario.email?.split("@")[0] || "Usuário";

    const usuarioLogado = JSON.parse(localStorage.getItem("usuario") || "null");

    const [equipe, setEquipe] = useState(
        usuarioLogado
            ? [{ usuario_id: usuarioLogado.id, nome: usuarioLogado.nome }]
            : []
    );
    const [busca, setBusca] = useState("");
    const [sugestoes, setSugestoes] = useState([]);
    const [mostrarSugestoes, setMostrarSugestoes] = useState(false);
    const debounceRef = useRef(null);

    const [buscaCoordenador, setBuscaCoordenador] = useState("");
    const [sugestoesCoordenador, setSugestoesCoordenador] = useState([]);
    const [mostrarSugestoesCoordenador, setMostrarSugestoesCoordenador] = useState(false);
    const [buscandoCoordenador, setBuscandoCoordenador] = useState(false);
    const debounceCoordenadorRef = useRef(null);

    const inputArquivoRef = useRef(null);

    const [membrosOriginais, setMembrosOriginais] = useState([]);

    const [arquivosExistentes, setArquivosExistentes] = useState([]);
    const [arquivosNovos, setArquivosNovos] = useState([]);
    const [arquivosRemovidos, setArquivosRemovidos] = useState([]);

    const [buscando, setBuscando] = useState(false);

    function adicionarArquivos(e) {
        const novos = Array.from(e.target.files || []);
        if (novos.length === 0) return;
        setArquivosNovos((atual) => [...atual, ...novos]);
        e.target.value = "";
    }

    function removerArquivoExistente(id) {
        setArquivosExistentes((atual) => atual.filter((a) => a.id !== id));
        setArquivosRemovidos((atual) => [...atual, id]);
    }

    function removerArquivoNovo(index) {
        setArquivosNovos((atual) => atual.filter((_, i) => i !== index));
    }

    function formatarTamanho(bytes) {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    
    function valorParaNumero(v) {
        if (!v) return null;
        const normalizado = v.replace(",", ".");
        const numero = parseFloat(normalizado);
        return Number.isNaN(numero) ? null : numero;
    }

    useEffect(() => {
        async function carregar() {
            setCarregando(true);
            try {
                const projeto = await apiFetch(`/projetos/${id}`);
                setNome(projeto.nome);
                setDescricao(projeto.descricao || "");
                setPrevisaoInicio(projeto.previsao_inicio || "");
                setPrevisaoTermino(projeto.previsao_termino || "");
                setValor(projeto.valor ? String(projeto.valor).replace(".", ",") : "");
                setRepasseRecurso(projeto.repasse_recurso || "");
                setOds(projeto.ods || []);
                setAreasInteresse(projeto.areas_interesse || []);

                if (projeto.coordenador) {
                    setBuscaCoordenador(projeto.coordenador);
                    setCoordenador({ nome: projeto.coordenador });
                }

                const edital = await apiFetch(`/editais/${projeto.edital_id}`);
                setEdital(edital);

                const membrosData = await apiFetch(`/projetos/${id}/membros`);
                const carregados = membrosData.map((m) => ({
                    id: m.id,
                    usuario_id: m.usuario_id,
                    nome: m.nome,
                }));
                setEquipe(carregados);
                setMembrosOriginais(carregados);

                const arquivosData = await apiFetch(`/projetos/${id}/arquivos`);
                setArquivosExistentes(arquivosData);
                setArquivosNovos([]);
                setArquivosRemovidos([]);
            } catch (err) {
                setErro(err.message);
            } finally {
                setCarregando(false);
            }
        }
        carregar();
        console.log("Carregando projeto com ID:", id);
    }, [id]);

    async function handleSubmit(e) {
        e.preventDefault();

        if (!coordenador) {
            setErroEnvio("Selecione um coordenador válido na lista de sugestões.");
            return;
        }

        if (!repasseRecurso) {
            setErroEnvio("Selecione para onde vai o repasse de recurso.");
            return;
        }

        setEnviando(true);
        setErroEnvio("");

        const projetoId = id;

        try {
            await apiFetch(`/projetos/${projetoId}`, {
                method: "PUT",
                body: JSON.stringify({
                    nome,
                    descricao,
                    coordenador: coordenador.nome,
                    valor: valorParaNumero(valor),
                    previsao_inicio: previsaoInicio || null,
                    previsao_termino: previsaoTermino || null,
                    repasse_recurso: repasseRecurso,
                    ods,
                    areas_interesse: areasInteresse,
                }),
            });

            const idsOriginais = new Set(membrosOriginais.map((m) => m.usuario_id));
            const idsAtuais = new Set(equipe.filter((m) => m.usuario_id).map((m) => m.usuario_id));

            const novosMembros = equipe.filter(
                (m) => m.usuario_id && !idsOriginais.has(m.usuario_id)
            );
            const membrosRemovidos = membrosOriginais.filter(
                (m) => !idsAtuais.has(m.usuario_id)
            );

            await Promise.all([
                ...novosMembros.map((m) =>
                    apiFetch(`/projetos/${projetoId}/membros`, {
                        method: "POST",
                        body: JSON.stringify({ usuario_id: m.usuario_id }),
                    })
                ),
                ...membrosRemovidos.map((m) =>
                    apiFetch(`/projetos/${projetoId}/membros/${m.id}`, {
                        method: "DELETE",
                    })
                ),
            ]);

            if (arquivosNovos.length > 0) {
                const formData = new FormData();
                arquivosNovos.forEach((arquivo) => formData.append("arquivos", arquivo));
                await apiFetch(`/projetos/${projetoId}/arquivos/upload`, {
                    method: "POST",
                    headers: {},
                    body: formData,
                });
            }

            await Promise.all(
                arquivosRemovidos.map((arquivoId) =>
                    apiFetch(`/projetos/${projetoId}/arquivos/${arquivoId}`, {
                        method: "DELETE",
                    })
                )
            );

        navigate(`/projetos/${projetoId}`, { state: { projetoEditado: true } });
        } catch (err) {
            setErroEnvio(err.message || "Erro ao editar projeto");
        } finally {
            setEnviando(false);
        }
    }

    useEffect(() => {
        if (busca.trim().length < 2) {
            setSugestoes([]);
            setBuscando(false);
            clearTimeout(debounceRef.current);
            return;
        }

        setBuscando(true);

        clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(async () => {
            try {
                const dados = await apiFetch(`/usuarios/buscar?q=${encodeURIComponent(busca)}`);
                setSugestoes(dados.filter((u) => !equipe.some((m) => m.usuario_id === u.id)));
            } catch (err) {
                console.error("Erro ao buscar usuários:", err);
            } finally {
                setBuscando(false);
            }
        }, 300);

        return () => clearTimeout(debounceRef.current);
    }, [busca, equipe]);

    useEffect(() => {
        if (buscaCoordenador.trim().length < 2) {
            setSugestoesCoordenador([]);
            setBuscandoCoordenador(false);
            clearTimeout(debounceCoordenadorRef.current);
            return;
        }

        setBuscandoCoordenador(true);

        clearTimeout(debounceCoordenadorRef.current);
        debounceCoordenadorRef.current = setTimeout(async () => {
            try {
                const dados = await apiFetch(`/usuarios/buscar?q=${encodeURIComponent(buscaCoordenador)}`);
                setSugestoesCoordenador(dados);
            } catch (err) {
                console.error("Erro ao buscar coordenador:", err);
            } finally {
                setBuscandoCoordenador(false);
            }
        }, 300);

        return () => clearTimeout(debounceCoordenadorRef.current);
    }, [buscaCoordenador]);

    function adicionarMembro(usuario) {
        setEquipe((prev) => [...prev, { usuario_id: usuario.id, nome: usuario.nome }]);
        setBusca("");
        setSugestoes([]);
        setMostrarSugestoes(false);
    }

    function removerMembro(index) {
        setEquipe((prev) => prev.filter((_, i) => i !== index));
    }

    function selecionarCoordenador(usuario) {
        setCoordenador(usuario);
        setBuscaCoordenador(usuario.nome);
        setSugestoesCoordenador([]);
        setMostrarSugestoesCoordenador(false);
    }

    const spinner = (
        <svg
            className="absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-gray-500"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
        >
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
        </svg>
    );

    function itemSugestao(usuario, aoEscolher) {
        return (
            <li
                key={usuario.id}
                onMouseDown={() => aoEscolher(usuario)}
                className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-texto hover:bg-gray-100"
            >
                <span className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-avatar">
                    <img
                        src={`${API_URL}/usuarios/${usuario.id}/foto`}
                        alt={usuario.nome}
                        className="bg-primaria-fundo h-full w-full object-cover"
                        onError={(e) => {
                            e.currentTarget.style.display = "none";
                            e.currentTarget.nextSibling.style.display = "flex";
                        }}
                    />
                    <UserIcon className="hidden h-4 w-4 text-gray-500" />
                </span>
                <div className="min-w-0">
                    <div className="truncate font-medium">{usuario.nome}</div>
                    <div className="truncate text-xs text-gray-500">{usuario.email}</div>
                </div>
            </li>
        );
    }

    return (
        <div className="flex h-screen overflow-hidden" style={{ background: "#fff" }}>
        <SideBar className="h-full flex-shrink-0" />
        <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 pt-6 pb-6 sm:px-8 has-[.rodape-fixo]:pb-0">
            <Header modo="voltar" voltarPara={`/projetos/${id}`} />

            {carregando && <EsqueletoPagina secoes={3} />}

            {erro && <p className="mt-12 text-center text-red-600">{erro}</p>}

            {edital && !carregando && (
            <>
                <IdentificacaoEdital edital={edital} variante="pagina" className="mb-6" />
                <CabecalhoPagina titulo="Editar projeto" />

                <form onSubmit={handleSubmit}>

                    <section className={SECAO}>
                        <h2 className={TITULO_SECAO}>Identificação</h2>
                        <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
                            <div className="md:col-span-2">
                                <label htmlFor="campo-nome" className={LABEL}>
                                    Nome do projeto
                                    <Obrigatorio />
                                </label>
                                <input
                                    id="campo-nome"
                                    type="text"
                                    required
                                    value={nome}
                                    onChange={(e) => setNome(e.target.value)}
                                    className={INPUT}
                                />
                            </div>

                            <div>
                                <label htmlFor="campo-solicitante" className={LABEL}>
                                    Solicitante
                                    <Obrigatorio />
                                </label>
                                <input
                                    id="campo-solicitante"
                                    type="text"
                                    disabled
                                    value={nomeSolicitante}
                                    className="mt-1 w-full rounded-md border border-borda bg-gray-100 px-3 py-2 text-sm text-gray-500 outline-none"
                                />
                            </div>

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
                                        value={buscaCoordenador}
                                        onChange={(e) => {
                                            setBuscaCoordenador(e.target.value);
                                            setCoordenador(null);
                                            setMostrarSugestoesCoordenador(true);
                                        }}
                                        onFocus={() => setMostrarSugestoesCoordenador(true)}
                                        onBlur={() => setTimeout(() => setMostrarSugestoesCoordenador(false), 150)}
                                        placeholder="Buscar coordenador por nome..."
                                        className={`w-full rounded-md border bg-white px-3 py-2 pr-8 text-sm text-texto outline-none transition focus:ring-2 ${
                                            buscaCoordenador && !coordenador
                                                ? "border-red-400 focus:border-red-400 focus:ring-red-400/30"
                                                : "border-borda focus:border-primaria focus:ring-primaria/30"
                                        }`}
                                    />
                                    {buscandoCoordenador && spinner}
                                </div>

                                {mostrarSugestoesCoordenador && buscaCoordenador.trim().length >= 2 && (
                                    <ul className="absolute z-10 mt-1 max-h-40 w-full overflow-y-auto rounded-md border border-borda bg-white shadow-md">
                                        {buscandoCoordenador ? (
                                            <li className="px-3 py-2 text-sm text-gray-500">Buscando...</li>
                                        ) : sugestoesCoordenador.length > 0 ? (
                                            sugestoesCoordenador.map((u) => itemSugestao(u, selecionarCoordenador))
                                        ) : (
                                            <li className="px-3 py-2 text-sm text-gray-500">Nenhum usuário encontrado</li>
                                        )}
                                    </ul>
                                )}
                            </div>
                        </div>
                    </section>

                    <section className={SECAO}>
                        <h2 className={TITULO_SECAO}>Prazos e recursos</h2>
                        <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-3">
                            <div>
                                <label htmlFor="campo-inicio" className={LABEL}>
                                    Previsão de início
                                    <Obrigatorio />
                                </label>
                                <input
                                    id="campo-inicio"
                                    type="date"
                                    required
                                    value={previsaoInicio}
                                    onChange={(e) => setPrevisaoInicio(e.target.value)}
                                    className={INPUT}
                                />
                            </div>

                            <div>
                                <label htmlFor="campo-termino" className={LABEL}>
                                    Previsão de término
                                    <Obrigatorio />
                                </label>
                                <input
                                    id="campo-termino"
                                    type="date"
                                    required
                                    value={previsaoTermino}
                                    onChange={(e) => setPrevisaoTermino(e.target.value)}
                                    className={INPUT}
                                />
                            </div>

                            <div>
                                <label htmlFor="campo-valor" className={LABEL}>
                                    Valor total
                                    <Obrigatorio />
                                </label>
                                <div className="relative mt-1">
                                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-gray-500">
                                        R$
                                    </span>
                                    <input
                                        id="campo-valor"
                                        type="text"
                                        inputMode="decimal"
                                        required
                                        placeholder="0,00"
                                        value={valor}
                                        onChange={(e) => {
                                            let v = e.target.value.replace(/[^0-9,]/g, "");
                                            const partes = v.split(",");
                                            if (partes.length > 2) {
                                                v = partes[0] + "," + partes.slice(1).join("");
                                            }
                                            const [inteiro, decimal] = v.split(",");
                                            if (decimal !== undefined && decimal.length > 2) {
                                                v = inteiro + "," + decimal.slice(0, 2);
                                            }
                                            setValor(v);
                                        }}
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
                        <h2 className={TITULO_SECAO}>Escopo</h2>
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
                        <h2 className={TITULO_SECAO}>Classificação</h2>

                        <p className="mt-4 text-sm font-semibold text-texto">
                            Objetivos de desenvolvimento sustentável
                        </p>
                        <p className="mb-2 text-xs text-gray-500">Escolha até {MAX_ODS} ODS da ONU.</p>
                        <SeletorChips
                            opcoes={OPCOES_ODS}
                            selecionados={ods}
                            onChange={setOds}
                            maximo={MAX_ODS}
                        />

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
                            <h2 className={TITULO_SECAO}>Equipe executora</h2>
                            <div className="mt-4 flex h-[240px] w-full flex-col rounded-md border border-borda bg-white px-3 py-2">
                                <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-5 [scrollbar-gutter:stable]">
                                    {equipe.map((membro, i) => (
                                        <li
                                            key={membro.usuario_id ?? i}
                                            className={
                                                i === 0
                                                    ? "mt-1 w-full rounded-md border border-borda bg-gray-100 px-3 py-2 text-sm text-gray-500 outline-none flex items-center justify-between"
                                                    : "flex items-center justify-between rounded-md bg-gray-50 px-3 py-2 text-sm text-texto border border-borda"
                                            }
                                        >
                                            <span className="flex items-center gap-2">
                                                <span className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-avatar">
                                                    {membro.usuario_id ? (
                                                        <img
                                                            src={`${API_URL}/usuarios/${membro.usuario_id}/foto`}
                                                            alt={membro.nome}
                                                            className="bg-primaria-fundo h-full w-full object-cover"
                                                            onError={(e) => {
                                                                e.currentTarget.style.display = "none";
                                                                e.currentTarget.nextSibling.style.display = "flex";
                                                            }}
                                                        />
                                                    ) : null}
                                                    <UserIcon
                                                        className="h-3.5 w-3.5 text-gray-500"
                                                        style={{ display: membro.usuario_id ? "none" : "flex" }}
                                                    />
                                                </span>
                                                {membro.nome}
                                            </span>
                                            {i !== 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => removerMembro(i)}
                                                    className="text-gray-500 hover:text-red-500"
                                                    aria-label={`Remover ${membro.nome}`}
                                                >
                                                    <XMarkIcon className="h-4 w-4 cursor-pointer" />
                                                </button>
                                            )}
                                        </li>
                                    ))}
                                </ul>

                                <div className="relative mt-2 border-t border-borda pt-2">
                                    <div className="relative">
                                        <input
                                            type="text"
                                            value={busca}
                                            onChange={(e) => {
                                                setBusca(e.target.value);
                                                setMostrarSugestoes(true);
                                            }}
                                            onFocus={() => setMostrarSugestoes(true)}
                                            onBlur={() => setTimeout(() => setMostrarSugestoes(false), 150)}
                                            placeholder="Buscar integrante por nome..."
                                            className="w-full rounded-md border border-borda px-2 py-1 pr-7 text-sm text-texto outline-none focus:border-primaria focus:ring-2 focus:ring-primaria/30"
                                        />
                                        {buscando && spinner}
                                    </div>

                                    {mostrarSugestoes && (busca.trim().length >= 2) && (
                                        <ul className="absolute bottom-full z-10 mb-1 max-h-40 w-full overflow-y-auto rounded-md border border-borda bg-white shadow-md">
                                            {buscando ? (
                                                <li className="px-3 py-2 text-sm text-gray-500">Buscando...</li>
                                            ) : sugestoes.length > 0 ? (
                                                sugestoes.map((u) => itemSugestao(u, adicionarMembro))
                                            ) : (
                                                <li className="px-3 py-2 text-sm text-gray-500">Nenhum usuário encontrado</li>
                                            )}
                                        </ul>
                                    )}
                                </div>
                            </div>
                        </section>

                        <section className={SECAO}>
                            <h2 className={TITULO_SECAO}>Arquivos</h2>
                            <div className="mt-4 flex h-[240px] w-full flex-col rounded-md border border-borda bg-white px-3 py-2">
                                <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-5 [scrollbar-gutter:stable]">
                                {[
                                    ...arquivosExistentes.map((a) => ({
                                        chave: `existente-${a.id}`, nome: a.nome_arquivo, tamanho: a.tamanho_bytes,
                                        remover: () => removerArquivoExistente(a.id),
                                    })),
                                    ...arquivosNovos.map((a, i) => ({
                                        chave: `novo-${i}`, nome: a.name, tamanho: a.size,
                                        remover: () => removerArquivoNovo(i),
                                    })),
                                ].map((arquivo) => (
                                    <li
                                    key={arquivo.chave}
                                    className="flex items-center justify-between rounded-md bg-gray-50 px-3 py-2 text-sm text-texto border border-borda"
                                    >
                                    <span className="flex min-w-0 items-center gap-2">
                                        <PaperClipIcon className="h-4 w-4 shrink-0" />
                                        <span className="truncate">{arquivo.nome}</span>
                                        <span className="shrink-0 text-xs text-gray-500">
                                        {formatarTamanho(arquivo.tamanho)}
                                        </span>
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
                                    {arquivosExistentes.length + arquivosNovos.length} arquivo(s)
                                </span>
                                <input
                                    ref={inputArquivoRef}
                                    type="file"
                                    multiple
                                    onChange={adicionarArquivos}
                                    className="hidden"
                                />
                                <button
                                    type="button"
                                    onClick={() => inputArquivoRef.current?.click()}
                                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primaria text-white transition hover:bg-primaria-escura"
                                    aria-label="Adicionar arquivo"
                                >
                                    <PlusIcon className="h-4 w-4 cursor-pointer" />
                                </button>
                                </div>
                            </div>
                        </section>
                    </div>

                    <div className="rodape-fixo sticky bottom-0 z-20 -mx-5 mt-8 border-t border-borda bg-white px-5 py-4 sm:-mx-8 sm:px-8">
                        {erroEnvio && (
                            <p role="alert" className="mb-3 text-sm text-red-600">{erroEnvio}</p>
                        )}
                        <div className="flex justify-end">
                            <button
                                type="submit"
                                disabled={enviando}
                                className="cursor-pointer rounded-md border border-primaria bg-primaria px-5 py-2 text-sm font-semibold text-white transition hover:bg-primaria-escura disabled:opacity-50"
                            >
                                {enviando ? "Salvando..." : "Salvar alterações"}
                            </button>
                        </div>
                    </div>
                </form>
            </>
            )}
        </main>
        </div>
    );
    }
