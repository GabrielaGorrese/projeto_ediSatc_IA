import { useEffect, useState } from "react";
import { CheckCircleIcon, ExclamationCircleIcon, XMarkIcon } from "@heroicons/react/24/solid";

// Avisos rápidos (toasts) no canto da tela, no lugar de alert().
// Uso: import { avisar } from "../components/Avisos.jsx";
//      avisar("Projeto aprovado.");            // sucesso
//      avisar("Não foi possível...", "erro");   // erro
// A <CentralDeAvisos /> fica montada uma vez no App.

const ouvintes = new Set();
let proximoId = 1;

export function avisar(mensagem, tipo = "sucesso") {
  const aviso = { id: proximoId++, mensagem, tipo };
  ouvintes.forEach((fn) => fn(aviso));
}

const DURACAO_MS = 4500;

export default function CentralDeAvisos() {
  const [avisos, setAvisos] = useState([]);

  useEffect(() => {
    function receber(aviso) {
      setAvisos((lista) => [...lista.slice(-2), aviso]);
      setTimeout(() => setAvisos((lista) => lista.filter((a) => a.id !== aviso.id)), DURACAO_MS);
    }
    ouvintes.add(receber);
    return () => ouvintes.delete(receber);
  }, []);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
    >
      {avisos.map((a) => {
        const erro = a.tipo === "erro";
        const Icone = erro ? ExclamationCircleIcon : CheckCircleIcon;
        return (
          <div
            key={a.id}
            role={erro ? "alert" : "status"}
            className="pointer-events-auto flex items-start gap-3 rounded-lg border border-borda bg-white px-4 py-3 text-sm text-texto shadow-lg animate-aviso"
          >
            <Icone className={`mt-px h-5 w-5 shrink-0 ${erro ? "text-perigo" : "text-primaria"}`} />
            <p className="flex-1">{a.mensagem}</p>
            <button
              type="button"
              aria-label="Fechar aviso"
              onClick={() => setAvisos((lista) => lista.filter((x) => x.id !== a.id))}
              className="cursor-pointer text-gray-500 hover:text-texto"
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
