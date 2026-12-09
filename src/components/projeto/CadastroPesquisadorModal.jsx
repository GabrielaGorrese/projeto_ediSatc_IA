import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { apiFetch } from "../../api/client.js";
import { BOTAO } from "../Secao.jsx";
import Obrigatorio from "../Obrigatorio.jsx";

const CAMPO =
  "mt-1 w-full rounded-md border border-borda bg-white px-3 py-2 text-sm text-texto outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30";

// Cadastro de um pesquisador externo (de fora da SATC) para a equipe executora.
// A API cria a conta (cargo Pesquisador externo) e envia uma senha aleatória para
// o e-mail informado; com ela, a pessoa acompanha só os projetos de que faz parte.
// Fica num portal: o formulário do projeto envolve a equipe, e formulários não
// podem ficar um dentro do outro.
export default function CadastroPesquisadorModal({ aberto, nomeInicial = "", aoFechar, aoCadastrar }) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [instituicao, setInstituicao] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setNome(nomeInicial);
    setEmail("");
    setInstituicao("");
    setErro("");
  }, [aberto, nomeInicial]);

  useEffect(() => {
    if (!aberto) return undefined;
    const fechar = (e) => e.key === "Escape" && !salvando && aoFechar();
    document.addEventListener("keydown", fechar);
    return () => document.removeEventListener("keydown", fechar);
  }, [aberto, salvando, aoFechar]);

  if (!aberto) return null;

  async function salvar(e) {
    e.preventDefault();
    e.stopPropagation(); // não deixa o envio chegar ao formulário do projeto
    setErro("");
    if (!nome.trim()) return setErro("Informe o nome do pesquisador.");
    if (!email.trim()) return setErro("Informe o e-mail do pesquisador.");
    if (!instituicao.trim()) return setErro("Informe a instituição do pesquisador.");

    setSalvando(true);
    try {
      const novo = await apiFetch("/pesquisadores-externos", {
        method: "POST",
        body: JSON.stringify({ nome: nome.trim(), email: email.trim(), instituicao: instituicao.trim() }),
      });
      aoCadastrar(novo);
    } catch (err) {
      setErro(err.message || "Não foi possível cadastrar o pesquisador.");
    } finally {
      setSalvando(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
      onClick={() => !salvando && aoFechar()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="cadastro-pesquisador-titulo"
        onSubmit={salvar}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="cadastro-pesquisador-titulo" className="text-lg font-bold text-texto">
              Cadastrar pesquisador externo
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              A pessoa recebe por e-mail uma senha para entrar no WebNIT e acompanhar os projetos de que faz parte.
            </p>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            disabled={salvando}
            aria-label="Fechar"
            className="-mr-1 -mt-1 cursor-pointer rounded-md p-1 text-gray-500 transition hover:bg-gray-100"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="externo-nome" className="block text-sm font-semibold text-texto">
              Nome
              <Obrigatorio />
            </label>
            <input id="externo-nome" autoFocus maxLength={255} value={nome} onChange={(e) => setNome(e.target.value)} className={CAMPO} />
          </div>
          <div>
            <label htmlFor="externo-email" className="block text-sm font-semibold text-texto">
              E-mail
              <Obrigatorio />
            </label>
            <input
              id="externo-email"
              type="email"
              maxLength={255}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={CAMPO}
            />
          </div>
          <div>
            <label htmlFor="externo-instituicao" className="block text-sm font-semibold text-texto">
              Instituição
              <Obrigatorio />
            </label>
            <input
              id="externo-instituicao"
              maxLength={255}
              value={instituicao}
              onChange={(e) => setInstituicao(e.target.value)}
              placeholder="Ex.: Universidade Federal de Santa Catarina"
              className={CAMPO}
            />
          </div>

          {erro && (
            <p role="alert" className="rounded-md bg-perigo/10 px-3 py-2 text-sm text-perigo">
              {erro}
            </p>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={aoFechar} disabled={salvando} className={BOTAO.neutro}>
            Cancelar
          </button>
          <button type="submit" disabled={salvando} className={BOTAO.primario}>
            {salvando ? "Cadastrando..." : "Cadastrar e enviar senha"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
