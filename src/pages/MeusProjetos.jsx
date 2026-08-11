import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import { FolderIcon, ChevronRightIcon } from "@heroicons/react/24/solid";
import { ExclamationCircleIcon } from "@heroicons/react/24/outline";
import { apiFetch } from "../api/client.js";

export default function MeusProjetos() {
    const [comoSolicitante, setComoSolicitante] = useState([]);
    const [comoMembro, setComoMembro] = useState([]);
    const [carregando, setCarregando] = useState(true);

    useEffect(() => {
        async function carregar() {
            try {
                const usuario = JSON.parse(localStorage.getItem("usuario") || "{}");
                const dados = await apiFetch(`/usuarios/${usuario.id}/projetos/meus`);
                setComoSolicitante(dados.como_solicitante);
                setComoMembro(dados.como_membro);
            } catch (err) {
                console.error("Erro ao carregar meus projetos:", err);
            } finally {
                setCarregando(false);
            }
        }
        carregar();
    }, []);

    return (
    <div className="flex h-screen overflow-hidden" style={{ background: '#fff' }}>
        <SideBar className="h-full flex-shrink-0"/>
        <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 py-6 sm:px-8 sm:py-6">
            <Header modo="voltar"/>
            <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-3xl font-bold tracking-tight text-[#2C382D] mb-3">Meus projetos</h2>
            </div>

            <div className="mt-4">

                <h2 className="text-lg text-gray-500 mb-4">Como solicitante</h2>
                    <ul className="grid grid-cols-2 gap-2">
                        {carregando ? (
                            <p className="col-span-2 text-center text-xs text-gray-400">Carregando...</p>
                        ) : comoSolicitante.length === 0 ? (
                            <>
                                <ExclamationCircleIcon className="col-span-2 stroke-1 mx-auto size-9 text-gray-400" />
                                <p className="col-span-2 text-center text-xs text-gray-400 mb-6">Nenhum projeto encontrado.</p>
                            </>
                        ) : (
                            comoSolicitante.map((p) => (
                                <li key={p.id} className="flex items-center justify-between gap-2">
                                    <Link
                                    to={`/projetos/${p.id}`}
                                    className="h-16 flex flex-1 min-w-0 items-center justify-between gap-2 cursor-pointer rounded-lg border border-borda bg-[#FFFFFF] px-3 py-2 hover:border-[#348953] hover:shadow-sm transition"
                                    >
                                    <span className="flex items-center w-86 gap-2 min-w-0">
                                        <FolderIcon className="mx-1 size-6 shrink-0 text-[#B1B1B1]" />
                                        <span className="min-w-0 flex-1">
                                        <p className="line-clamp-2 text-sm font-semibold text-[#2C382D]">{p.nome}</p>
                                        <p className="text-xs text-gray-500">
                                            {new Date(p.criado_em).toLocaleDateString("pt-BR")}
                                        </p>
                                        </span>
                                    </span>

                                    <span className="flex w-56 items-center justify-end gap-2">
                                        <ChevronRightIcon className="h-4 w-4 text-[#B1B1B1]" />
                                    </span>
                                    </Link>
                                </li>
                            ))
                        )}
                    </ul>

                <div className="my-6 h-1 border-b border-borda" />

                <h2 className="text-lg text-gray-500 mb-4">Como membro</h2>
                    <ul className="grid grid-cols-2 gap-2">
                        {carregando ? (
                            <p className="col-span-2 text-center text-xs text-gray-400">Carregando...</p>
                        ) : comoMembro.length === 0 ? (
                            <>
                                <ExclamationCircleIcon className="col-span-2 stroke-1 mx-auto size-9 text-gray-400" />
                                <p className="col-span-2 text-center text-xs text-gray-400 mb-6">Nenhum projeto encontrado.</p>
                            </>
                        ) : (
                            comoMembro.map((p) => (
                                <li key={p.id} className="flex items-center justify-between gap-2">
                                    <Link
                                    to={`/projeto/${p.id}`}
                                    className="h-18 flex flex-1 min-w-0 items-center justify-between gap-2 cursor-pointer rounded-lg border border-borda bg-[#FFFFFF] px-3 py-2 hover:border-[#348953] hover:shadow-sm transition"
                                    >
                                    <span className="flex items-center w-86 gap-2 min-w-0">
                                        <FolderIcon className="mx-1 size-6 shrink-0 text-[#B1B1B1]" />
                                        <span className="min-w-0 flex-1">
                                        <p className="line-clamp-2 text-sm font-semibold text-[#2C382D]">{p.nome}</p>
                                        <p className="text-xs text-gray-500">
                                            {new Date(p.criado_em).toLocaleDateString("pt-BR")}
                                        </p>
                                        </span>
                                    </span>

                                    <span className="flex w-56 items-center justify-end gap-2">
                                        <ChevronRightIcon className="h-4 w-4 text-[#B1B1B1]" />
                                    </span>
                                    </Link>
                                </li>
                            ))
                        )}
                    </ul>

            </div>
        </main>
    </div>
    );
}