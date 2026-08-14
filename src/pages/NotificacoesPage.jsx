import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import { apiFetch } from "../api/client.js";
import { BellIcon, CheckCircleIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { EnvelopeIcon } from "@heroicons/react/24/outline";

export default function NotificacoesPage() {
    const [notificacoes, setNotificacoes] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState(null);

    function formatarDataBR(dataISO) {
        return new Date(dataISO).toLocaleString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    const usuario = useMemo(
        () => JSON.parse(localStorage.getItem("usuario") || "{}"),
        []
    );

    useEffect(() => {
        async function carregar() {
            if (!usuario?.id) return;
            setCarregando(true);
            setErro(null);
            try {
                const dados = await apiFetch(`/usuarios/${usuario.id}/notificacoes`);
                setNotificacoes(dados || []);
            } catch (err) {
                console.error("Erro ao carregar notificações:", err);
                setErro("Não foi possível carregar as notificações.");
            } finally {
                setCarregando(false);
            }
        }
        carregar();
    }, [usuario?.id]);

    function MensagemComNegrito({ texto, projetoId }) {
        const partes = texto.split(/(\*\*.*?\*\*)/g);
        return (
            <>
                {partes.map((parte, i) =>
                    parte.startsWith("**") && parte.endsWith("**") ? (
                        projetoId ? (
                            <Link
                                key={i}
                                to={`/projetos/${projetoId}`}
                                className="font-semibold text-[#348953] hover:underline"
                                onClick={(e) => e.stopPropagation()}
                            >
                                {parte.slice(2, -2)}
                            </Link>
                        ) : (
                            <strong key={i}>{parte.slice(2, -2)}</strong>
                        )
                    ) : (
                        <span key={i}>{parte}</span>
                    )
                )}
            </>
        );
    }

    async function marcarComoLida(notif) {
        if (notif.lida) return;

        setNotificacoes((prev) =>
            prev.map((n) => (n.id === notif.id ? { ...n, saindo: true } : n))
        );

        setTimeout(() => {
            setNotificacoes((prev) =>
                prev.map((n) => (n.id === notif.id ? { ...n, lida: true, saindo: false } : n))
            );
        }, 300);

        try {
            await apiFetch(`/notificacoes/${notif.id}/lida?usuario_id=${usuario.id}`, {
                method: "PATCH",
            });
        } catch (err) {
            console.error("Erro ao marcar notificação:", err);

            setNotificacoes((prev) =>
                prev.map((n) => (n.id === notif.id ? { ...n, lida: false, saindo: false } : n))
            );
        }
    }

    return (
        <div className="flex h-screen overflow-hidden" style={{ background: '#ffffff' }}>
            <SideBar className="h-full flex-shrink-0" />
            <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 py-6 sm:px-8 sm:py-6">
                <Header modo="voltar" />
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <h2 className="text-2xl font-bold text-[#2C382D]">Notificações</h2>
                </div>

                <div className="mt-8">
                    {carregando ? (
                        <p className="text-center text-gray-500">Carregando notificações...</p>
                    ) : erro ? (
                        <p className="text-center text-red-500">{erro}</p>
                    ) : notificacoes.length === 0 ? (
                        <p className="text-center text-gray-400">Nenhuma notificação por aqui.</p>
                    ) : (
                        <ul className="space-y-2">
                            {notificacoes.map((n) => (
                                <li
                                    key={n.id}
                                    className={
                                        "flex items-center gap-2 rounded-md border border-borda px-4 py-3 text-sm " +
                                        (n.lida ? "bg-cinza text-gray-500" : "font-medium text-[#2C382D]")
                                    }
                                >
                                    <BellIcon className={
                                                   "pt-0.5 mr-1 h-5 w-5 shrink-0 " +
                                                   (n.lida ? "text-gray-400" : "text-[#348953]")
                                                } />
                                    <span className="flex-1"><MensagemComNegrito texto={n.mensagem} projetoId={n.projeto_id} /></span>
                                    <span className="text-xs text-gray-400">{formatarDataBR(n.criado_em)}</span>
                                    <span className="w-4 ml-2 mr-1 flex items-center justify-center">
                                        {!n.lida ? (
                                            <CheckCircleIcon
                                                onClick={() => marcarComoLida(n)}
                                                className="h-6 w-6 shrink-0 cursor-pointer text-[#348953]"
                                            />
                                        ) : (
                                            <XMarkIcon
                                                onClick={() => marcarComoLida(n)}
                                                className="h-5 w-5 shrink-0 cursor-pointer text-gray-400 hover:text-gray-400/80"
                                            />
                                        )}
                                    </span>
                                    
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </main>
        </div>
    );
}