import { useState, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { apiFetch, API_URL } from "../api/client.js";
import { UserIcon, PlusIcon, XMarkIcon, PaperClipIcon } from "@heroicons/react/24/solid";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import Obrigatorio from "../components/Obrigatorio.jsx";


export default function CadastrarProjeto() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [edital, setEdital] = useState(null);
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState("");

    const [nome, setNome] = useState("");
    const [descricao, setDescricao] = useState("");
    const [solicitante, setSolicitante] = useState("");
    const [coordenador, setCoordenador] = useState("");
    const [previsaoInicio, setPrevisaoInicio] = useState("");
    const [previsaoTermino, setPrevisaoTermino] = useState("");
    const [enviando, setEnviando] = useState(false);
    const [erroEnvio, setErroEnvio] = useState("");

    const [valor, setValor] = useState("");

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

    const [arquivos, setArquivos] = useState([]);
    const inputArquivoRef = useRef(null);

    function adicionarArquivos(e) {
        const novos = Array.from(e.target.files || []);
        if (novos.length === 0) return;
        setArquivos((atual) => [...atual, ...novos]);
        e.target.value = "";
    }

    function removerArquivo(index) {
        setArquivos((atual) => atual.filter((_, i) => i !== index));
    }

    function formatarTamanho(bytes) {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    function adicionarMembro() {
        const nome = novoMembro.trim();
        if (!nome) return;
        setEquipe((atual) => [...atual, nome]);
        setNovoMembro("");
    }

    function removerMembro(index) {
        setEquipe((atual) => atual.filter((_, i) => i !== index));
    }

    function valorParaNumero(v) {
        if (!v) return null;
        const normalizado = v.replace(",", ".");
        const numero = parseFloat(normalizado);
        return Number.isNaN(numero) ? null : numero;
    }

    useEffect(() => {
        apiFetch(`/editais/${id}`)
        .then(setEdital)
        .catch((err) => setErro(err.message))
        .finally(() => setCarregando(false));
    }, [id]);

    async function handleSubmit(e) {
    e.preventDefault();
    setEnviando(true);
    setErroEnvio("");

    try {
        const projeto = await apiFetch("/projetos", {
            method: "POST",
            body: JSON.stringify({
                nome,
                descricao,
                solicitante_id: usuario.id,
                coordenador,
                valor: valorParaNumero(valor),
                previsao_inicio: previsaoInicio || null,
                previsao_termino: previsaoTermino || null,
                edital_id: Number(id),
                usuario_id: usuario.id,
            }),
        });

        const projetoId = projeto.id;

        await Promise.all(
            equipe
                .filter((membro) => membro.usuario_id)
                .map((membro) =>
                    apiFetch(`/projetos/${projetoId}/membros`, {
                        method: "POST",
                        body: JSON.stringify({ usuario_id: membro.usuario_id }),
                    })
                )
        );

        if (arquivos.length > 0) {
            const formData = new FormData();
            arquivos.forEach((arquivo) => formData.append("arquivos", arquivo));

            await apiFetch(`/projetos/${projetoId}/arquivos/upload`, {
                method: "POST",
                headers: {},
                body: formData,
            });
        }

        navigate("/projetos-pendentes", { state: { projetoCriado: true } });
        } catch (err) {
        setErroEnvio(err.message || "Erro ao cadastrar projeto");
        } finally {
        setEnviando(false);
        }
    }

    useEffect(() => {
        if (busca.trim().length < 2) {
            setSugestoes([]);
            return;
        }
        clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(async () => {
            try {
                const dados = await apiFetch(`/usuarios/buscar?q=${encodeURIComponent(busca)}`);
                setSugestoes(dados.filter((u) => !equipe.some((m) => m.usuario_id === u.id)));
            } catch (err) {
                console.error("Erro ao buscar usuários:", err);
            }
        }, 300);
        return () => clearTimeout(debounceRef.current);
    }, [busca, equipe]);

    function adicionarMembro(usuario) {
        setEquipe((prev) => [...prev, { usuario_id: usuario.id, nome: usuario.nome }]);
        setBusca("");
        setSugestoes([]);
        setMostrarSugestoes(false);
    }

    function removerMembro(index) {
        setEquipe((prev) => prev.filter((_, i) => i !== index));
    }

    return (
        <div className="flex h-screen overflow-hidden" style={{ background: "#fff" }}>
        <SideBar className="h-full flex-shrink-0" />
        <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 py-6 sm:px-8 sm:py-6">
            <Header modo="voltar" />
            {edital && (
            <>
                {carregando && (
                <p className="mt-12 text-center text-gray-500">Carregando edital...</p>
                )}

                {erro && <p className="mt-12 text-center text-red-600">{erro}</p>}

                <div className="flex items-center gap-4 mt-4 mb-8">
                  <p className="text-4xl font-bold tracking-tight text-[#2C382D] max-w-2xl line-clamp-2">N° {edital.codigo}</p>
                  <div className="hidden w-px self-stretch bg-[#CCCCCC] md:mx md:block" />
                  <p className="text-sm text-gray-600 max-w-2xl line-clamp-2">{edital.titulo}</p>
                </div>
                <div className="mt-8 border-t border-borda" />

                    <h2 className="text-3xl mt-8 font-bold tracking-tight text-[#2C382D] mb-3">Cadastrar projeto</h2>

                    <form onSubmit={handleSubmit} className="mt-6 space-y-5">

                        <div>
                            <label className="block text-sm font-semibold text-[#2C382D]">
                                Nome do projeto
                                <Obrigatorio />
                            </label>
                            <input
                                type="text"
                                required
                                value={nome}
                                onChange={(e) => setNome(e.target.value)}
                                className="mt-1 w-full rounded-md border border-borda bg-white px-3 py-2 text-sm text-[#2C382D] outline-none transition focus:border-[#348953] focus:ring-2 focus:ring-[#348953]/30"
                            />
                        </div>

                        <div className="flex flex-col gap-4 md:flex-row">

                            <div>
                                <label className="block text-sm font-semibold text-[#2C382D]">
                                    Solicitante
                                    <Obrigatorio />
                                </label>
                                <input
                                    type="text"
                                    disabled
                                    value={nomeSolicitante}
                                    className="mt-1 w-full rounded-md border border-borda bg-gray-100 px-3 py-2 text-sm text-gray-500 outline-none"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-semibold text-[#2C382D]">
                                    Coordenador
                                    <Obrigatorio />
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={coordenador}
                                    onChange={(e) => setCoordenador(e.target.value)}
                                    className="mt-1 w-full rounded-md border border-borda bg-white px-3 py-2 text-sm text-[#2C382D] outline-none transition focus:border-[#348953] focus:ring-2 focus:ring-[#348953]/30"
                                />
                            </div>

                            <div className="hidden w-px self-stretch bg-[#CCCCCC] md:mx-8 md:block" />

                            <div className="flex-1">
                                <label className="block text-sm font-semibold text-[#2C382D]">
                                    Previsão de início
                                    <Obrigatorio />
                                </label>
                                <input
                                    type="date"
                                    required
                                    value={previsaoInicio}
                                    onChange={(e) => setPrevisaoInicio(e.target.value)}
                                    className="mt-1 w-full min-w-[180px] rounded-md border border-borda bg-white px-3 py-2 text-sm text-[#2C382D] outline-none transition focus:border-[#348953] focus:ring-2 focus:ring-[#348953]/30"
                                />
                            </div>

                            <div className="flex-1">
                                <label className="block text-sm font-semibold text-[#2C382D]">
                                    Previsão de término
                                    <Obrigatorio />
                                </label>
                                <input
                                    type="date"
                                    required
                                    value={previsaoTermino}
                                    onChange={(e) => setPrevisaoTermino(e.target.value)}
                                    className="mt-1 w-full min-w-[180px] rounded-md border border-borda bg-white px-3 py-2 text-sm text-[#2C382D] outline-none transition focus:border-[#348953] focus:ring-2 focus:ring-[#348953]/30"
                                />
                            </div>

                            <div className="flex-1">
                                <label className="block text-sm font-semibold text-[#2C382D]">
                                    Valor total
                                    <Obrigatorio />
                                </label>
                                <div className="relative mt-1">
                                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-gray-500">
                                        R$
                                    </span>
                                    <input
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
                                        className="w-full rounded-md border border-borda bg-white py-2 pl-10 pr-3 text-sm text-gray-500 outline-none transition focus:border-[#348953] focus:ring-2 focus:ring-[#348953]/30"
                                    />
                                </div>
                            </div>
                        </div>
                    <div>
                        <label className="block text-sm font-semibold text-[#2C382D]">
                            Informações adicionais
                        </label>
                        <textarea
                            rows={5}
                            value={descricao}
                            onChange={(e) => setDescricao(e.target.value)}
                            className="mt-1 w-full rounded-md border border-borda bg-white px-3 py-2 text-sm text-[#2C382D] outline-none transition focus:border-[#348953] focus:ring-2 focus:ring-[#348953]/30"
                        />
                    </div>

                    <div className="flex flex-col gap-4 md:flex-row">

                        <div className="flex-1">
                            <label className="block text-sm font-semibold text-[#2C382D]">
                                Equipe executora
                            </label>
                            <div className="mt-1 flex h-[240px] w-full flex-col rounded-md border border-borda bg-white px-3 py-2">
                                <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-5 [scrollbar-gutter:stable]">
                                    {equipe.map((membro, i) => (
                                        <li
                                            key={membro.usuario_id ?? i}
                                            className={
                                                i === 0
                                                    ? "mt-1 w-full rounded-md border border-borda bg-gray-100 px-3 py-2 text-sm text-gray-500 outline-none flex items-center justify-between"
                                                    : "flex items-center justify-between rounded-md bg-gray-50 px-3 py-2 text-sm text-[#2C382D] border border-borda"
                                            }
                                        >
                                            <span className="flex items-center gap-2">
                                                <span className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E3E6EA]">
                                                    {membro.usuario_id ? (
                                                        <img
                                                            src={`${API_URL}/usuarios/${membro.usuario_id}/foto`}
                                                            alt={membro.nome}
                                                            className="h-full w-full object-cover"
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
                                                    className="text-gray-400 hover:text-red-500"
                                                    aria-label={`Remover ${membro.nome}`}
                                                >
                                                    <XMarkIcon className="h-4 w-4 cursor-pointer" />
                                                </button>
                                            )}
                                        </li>
                                    ))}
                                </ul>

                                <div className="relative mt-2 border-t border-borda pt-2">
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
                                        className="w-full rounded-md border border-borda px-2 py-1 text-sm text-[#2C382D] outline-none focus:border-[#348953] focus:ring-2 focus:ring-[#348953]/30"
                                    />
                                    {mostrarSugestoes && sugestoes.length > 0 && (
                                        <ul className="absolute bottom-full z-10 mb-1 max-h-40 w-full overflow-y-auto rounded-md border border-borda bg-white shadow-md">
                                            {sugestoes.map((usuario) => (
                                                <li
                                                    key={usuario.id}
                                                    onMouseDown={() => adicionarMembro(usuario)}
                                                    className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-[#2C382D] hover:bg-gray-100"
                                                >
                                                    <span className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E3E6EA]">
                                                        <img
                                                            src={`${API_URL}/usuarios/${usuario.id}/foto`}
                                                            alt={usuario.nome}
                                                            className="h-full w-full object-cover"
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
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="hidden w-px self-stretch bg-[#CCCCCC] md:mx-8 md:block" />

                        <div className="flex-1">
                            <label className="block text-sm font-semibold text-[#2C382D]">
                                Arquivos
                            </label>
                            <div className="mt-1 flex min-h-[240px] h-xl w-full flex-col rounded-md border border-borda bg-white px-3 py-2">
                                <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-5 [scrollbar-gutter:stable]">
                                {arquivos.map((arquivo, i) => (
                                    <li
                                    key={i}
                                    className="flex items-center justify-between rounded-md bg-gray-50 px-3 py-2 text-sm text-[#2C382D] border border-borda"
                                    >
                                    <span className="flex min-w-0 items-center gap-2">
                                        <PaperClipIcon className="h-4 w-4 shrink-0" />
                                        <span className="truncate">{arquivo.name}</span>
                                        <span className="shrink-0 text-xs text-gray-400">
                                        {formatarTamanho(arquivo.size)}
                                        </span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => removerArquivo(i)}
                                        className="text-gray-400 hover:text-red-500"
                                        aria-label={`Remover ${arquivo.name}`}
                                    >
                                        <XMarkIcon className="h-4 w-4 cursor-pointer" />
                                    </button>
                                    </li>
                                ))}
                                </ul>

                                <div className="mt-2 flex items-center justify-between border-t border-borda pt-2">
                                <span className="text-xs text-gray-400">
                                    {arquivos.length} arquivo{arquivos.length !== 1 ? "s" : ""} selecionado{arquivos.length !== 1 ? "s" : ""}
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
                                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#348953] text-white transition hover:bg-[#2a7044]"
                                    aria-label="Adicionar arquivo"
                                >
                                    <PlusIcon className="h-4 w-4 cursor-pointer" />
                                </button>
                                </div>
                            </div>
                            </div>

                    </div>

                {erroEnvio && (
                    <p className="text-sm text-red-600">{erroEnvio}</p>
                )}

                <div className="mt-8 border-t border-borda" />

                <button
                    type="submit"
                    disabled={enviando}
                    className="inline-flex items-center gap-2 rounded-md border border-[#348953] bg-[#348953] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#2a7044] disabled:opacity-50"
                >
                    {enviando ? "Enviando..." : "Cadastrar projeto"}
                </button>
                </form>
            </>
            )}
        </main>
        </div>
    );
    }
