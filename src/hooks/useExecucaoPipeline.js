import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../api/client.js";

const INTERVALO_MS = 5000;

/**
 * Acompanha uma execução do pipeline (busca ou nova tentativa de resumo) até ela
 * terminar, consultando a API a cada 5 segundos.
 *
 *   const { execucao, acompanhar } = useExecucaoPipeline((final) => ...);
 *   acompanhar(execucaoDevolvidaPelaApi);
 *
 * `onTerminar` é chamado uma vez, com a execução já finalizada.
 */
export default function useExecucaoPipeline(onTerminar) {
  const [execucao, setExecucao] = useState(null);
  const aoTerminar = useRef(onTerminar);
  aoTerminar.current = onTerminar;

  const acompanhar = useCallback((x) => setExecucao(x), []);

  useEffect(() => {
    if (!execucao || execucao.status !== "executando") return undefined;
    const timer = setTimeout(async () => {
      try {
        const atual = await apiFetch(`/pipeline/execucoes/${execucao.id}`);
        setExecucao(atual);
        if (atual.status !== "executando") aoTerminar.current?.(atual);
      } catch {
        setExecucao((x) => ({ ...x })); // falha de rede: tenta de novo no próximo ciclo
      }
    }, INTERVALO_MS);
    return () => clearTimeout(timer);
  }, [execucao]);

  return { execucao, acompanhar, executando: execucao?.status === "executando" };
}

export const TOM_STATUS = {
  executando: "marca",
  concluido: "sucesso",
  alerta: "alerta",
  falhou: "perigo",
  interrompido: "neutro",
};

export function horaDe(iso) {
  return iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
}
