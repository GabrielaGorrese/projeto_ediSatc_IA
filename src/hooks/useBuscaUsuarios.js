import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../api/client.js";

/**
 * Busca usuários pelo nome enquanto a pessoa digita (a partir de 2 letras,
 * esperando 300 ms de pausa). `ignorar`: ids que não devem aparecer.
 */
export default function useBuscaUsuarios(texto, ignorar = []) {
  const [resultados, setResultados] = useState([]);
  const [buscando, setBuscando] = useState(false);
  const chaveIgnorar = ignorar.join(",");
  const ultima = useRef(0);

  useEffect(() => {
    const termo = texto.trim();
    if (termo.length < 2) {
      setResultados([]);
      setBuscando(false);
      return undefined;
    }
    setBuscando(true);
    const numero = ++ultima.current;
    const timer = setTimeout(async () => {
      try {
        const dados = await apiFetch(`/usuarios/buscar?q=${encodeURIComponent(termo)}`);
        const fora = new Set(chaveIgnorar ? chaveIgnorar.split(",").map(Number) : []);
        // descarta respostas de buscas antigas que chegaram atrasadas
        if (numero === ultima.current) setResultados(dados.filter((u) => !fora.has(u.id)));
      } catch (err) {
        console.error("Erro ao buscar usuários:", err);
      } finally {
        if (numero === ultima.current) setBuscando(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [texto, chaveIgnorar]);

  return { resultados, buscando };
}
