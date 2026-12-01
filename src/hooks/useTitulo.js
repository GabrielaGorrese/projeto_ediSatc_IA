import { useEffect } from "react";

export const NOME_SISTEMA = "WebNIT SATC";

// Define o título da aba do navegador: "Página · WebNIT SATC".
export default function useTitulo(titulo) {
  useEffect(() => {
    document.title = titulo ? `${titulo} · ${NOME_SISTEMA}` : NOME_SISTEMA;
  }, [titulo]);
}
