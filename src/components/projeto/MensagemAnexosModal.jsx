import { useEffect, useRef, useState } from "react";
import { XMarkIcon, PaperClipIcon } from "@heroicons/react/24/outline";
import { PlusIcon } from "@heroicons/react/24/solid";
import { BOTAO } from "../Secao.jsx";
import Obrigatorio from "../Obrigatorio.jsx";
import { formatarTamanho } from "../../utils/formato.js";

// Janela com mensagem e anexos, usada para o gerente solicitar alterações e para
// a equipe submeter o projeto de novo.
//   obrigatoria: a mensagem precisa ser preenchida
//   aoEnviar(mensagem, arquivos): promessa; se lançar, o erro aparece na janela
export default function MensagemAnexosModal({
  aberto,
  titulo,
  descricao,
  rotulo = "Mensagem",
  placeholder,
  obrigatoria = false,
  textoConfirmar,
  aoFechar,
  aoEnviar,
}) {
  const [mensagem, setMensagem] = useState("");
  const [arquivos, setArquivos] = useState([]);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!aberto) return;
    setMensagem("");
    setArquivos([]);
    setErro("");
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return undefined;
    const fechar = (e) => e.key === "Escape" && !enviando && aoFechar();
    document.addEventListener("keydown", fechar);
    return () => document.removeEventListener("keydown", fechar);
  }, [aberto, enviando, aoFechar]);

  if (!aberto) return null;

  async function enviar(e) {
    e.preventDefault();
    setErro("");
    if (obrigatoria && !mensagem.trim()) return setErro("Escreva a mensagem antes de enviar.");
    setEnviando(true);
    try {
      await aoEnviar(mensagem.trim(), arquivos);
    } catch (err) {
      setErro(err.message || "Não foi possível enviar. Tente novamente.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4" onClick={() => !enviando && aoFechar()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="mensagem-anexos-titulo"
        onSubmit={enviar}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="mensagem-anexos-titulo" className="text-lg font-bold text-texto">
              {titulo}
            </h2>
            {descricao && <p className="mt-1 text-sm text-gray-500">{descricao}</p>}
          </div>
          <button
            type="button"
            onClick={aoFechar}
            disabled={enviando}
            aria-label="Fechar"
            className="-mr-1 -mt-1 cursor-pointer rounded-md p-1 text-gray-500 transition hover:bg-gray-100"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <label htmlFor="mensagem-anexos-texto" className="mt-5 block text-sm font-semibold text-texto">
          {rotulo}
          {obrigatoria ? <Obrigatorio /> : <span className="ml-1 font-normal text-gray-500">(opcional)</span>}
        </label>
        <textarea
          id="mensagem-anexos-texto"
          autoFocus
          rows={6}
          maxLength={5000}
          value={mensagem}
          onChange={(e) => setMensagem(e.target.value)}
          placeholder={placeholder}
          className="mt-1 w-full rounded-md border border-borda bg-white px-3 py-2 text-sm text-texto outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30"
        />

        <div className="mt-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-texto">
              Anexos <span className="font-normal text-gray-500">(opcional)</span>
            </p>
            <input
              ref={inputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                const novos = Array.from(e.target.files || []);
                if (novos.length) setArquivos((atuais) => [...atuais, ...novos]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex cursor-pointer items-center gap-1 rounded-md border border-primaria bg-white px-2 py-1 text-xs font-semibold text-primaria transition hover:bg-primaria/10"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              Adicionar arquivos
            </button>
          </div>
          {arquivos.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {arquivos.map((a, i) => (
                <li
                  key={`${a.name}-${i}`}
                  className="flex items-center gap-2 rounded-md border border-borda bg-gray-50 px-3 py-1.5 text-sm text-texto"
                >
                  <PaperClipIcon className="h-4 w-4 shrink-0 text-icone" />
                  <span className="min-w-0 flex-1 truncate">{a.name}</span>
                  <span className="shrink-0 text-xs text-gray-500">{formatarTamanho(a.size)}</span>
                  <button
                    type="button"
                    onClick={() => setArquivos((atuais) => atuais.filter((_, j) => j !== i))}
                    aria-label={`Remover ${a.name}`}
                    className="cursor-pointer text-gray-500 hover:text-perigo"
                  >
                    <XMarkIcon className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {erro && (
          <p role="alert" className="mt-4 rounded-md bg-perigo/10 px-3 py-2 text-sm text-perigo">
            {erro}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={aoFechar} disabled={enviando} className={BOTAO.neutro}>
            Cancelar
          </button>
          <button type="submit" disabled={enviando} className={BOTAO.primario}>
            {enviando ? "Enviando..." : textoConfirmar}
          </button>
        </div>
      </form>
    </div>
  );
}
