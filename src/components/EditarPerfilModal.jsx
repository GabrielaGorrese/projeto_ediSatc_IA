import { useEffect, useMemo, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { apiFetch } from "../api/client.js";
import { BOTAO } from "./Secao.jsx";
import { erroSenha } from "../constants/senha.js";
import { AREAS_INTERESSE } from "../constants/projeto.js";
import SeletorChips from "./SeletorChips.jsx";
import { CARGO_EXTERNO } from "../constants/cargos.js";

const CAMPO =
  "mt-1 w-full rounded-md border border-borda bg-white px-3 py-2 text-sm text-texto outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30";

function Campo({ id, rotulo, ajuda, children }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-texto">
        {rotulo}
      </label>
      {children}
      {ajuda && <p className="mt-1 text-xs text-gray-500">{ajuda}</p>}
    </div>
  );
}

// Edição dos dados do próprio usuário: nome, e-mail, áreas de interesse e senha.
// Trocar o e-mail ou a senha pede a senha atual.
export default function EditarPerfilModal({ aberto, usuario, aoFechar, aoSalvar }) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [areas, setAreas] = useState([]);
  const [trocarSenha, setTrocarSenha] = useState(false);
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [senhaAtual, setSenhaAtual] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setNome(usuario.nome ?? "");
    setEmail(usuario.email ?? "");
    setAreas(usuario.tag ?? []);
    setTrocarSenha(false);
    setNovaSenha("");
    setConfirmacao("");
    setSenhaAtual("");
    setErro("");
  }, [aberto, usuario]);

  useEffect(() => {
    if (!aberto) return;
    const fechar = (e) => e.key === "Escape" && !salvando && aoFechar();
    document.addEventListener("keydown", fechar);
    return () => document.removeEventListener("keydown", fechar);
  }, [aberto, salvando, aoFechar]);

  // áreas antigas que não estão mais na lista padrão continuam selecionáveis
  const opcoesAreas = useMemo(
    () => [...new Set([...AREAS_INTERESSE, ...(usuario?.tag ?? [])])].map((a) => ({ valor: a, label: a })),
    [usuario]
  );

  if (!aberto) return null;

  const areasAtuais = usuario.tag ?? [];
  const areasMudaram =
    areas.length !== areasAtuais.length || areas.some((a) => !areasAtuais.includes(a));
  const dadosMudaram = nome.trim() !== (usuario.nome ?? "") || email.trim() !== (usuario.email ?? "");
  const emailMudou = email.trim() !== (usuario.email ?? "");
  const pedeSenhaAtual = emailMudou || trocarSenha;
  const semMudanca = !dadosMudaram && !trocarSenha && !areasMudaram;

  async function salvar(e) {
    e.preventDefault();
    setErro("");
    if (!nome.trim()) return setErro("Informe o seu nome.");
    if (areasMudaram && areas.length === 0) return setErro("Escolha pelo menos uma área de interesse.");
    if (trocarSenha) {
      const problema = erroSenha(novaSenha);
      if (problema) return setErro(problema);
      if (novaSenha !== confirmacao) return setErro("A confirmação não confere com a nova senha.");
    }
    if (pedeSenhaAtual && !senhaAtual) return setErro("Digite a sua senha atual para confirmar.");

    setSalvando(true);
    try {
      let atualizado = { nome: usuario.nome, email: usuario.email };
      if (dadosMudaram || trocarSenha) {
        atualizado = await apiFetch(`/usuarios/${usuario.id}`, {
          method: "PUT",
          body: JSON.stringify({
            nome: nome.trim(),
            email: email.trim(),
            ...(pedeSenhaAtual && { senha_atual: senhaAtual }),
            ...(trocarSenha && { nova_senha: novaSenha }),
          }),
        });
      }
      let tag = areasAtuais;
      if (areasMudaram) {
        const res = await apiFetch(`/usuarios/${usuario.id}/areas`, {
          method: "PUT",
          body: JSON.stringify({ tag: areas }),
        });
        tag = res.tag;
      }
      aoSalvar({ ...atualizado, tag }, { senhaAlterada: trocarSenha });
    } catch (err) {
      setErro(err.message || "Não foi possível salvar as alterações.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
      onClick={() => !salvando && aoFechar()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="editar-perfil-titulo"
        onSubmit={salvar}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="editar-perfil-titulo" className="text-lg font-bold text-texto">
            Editar perfil
          </h2>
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
          <Campo id="perfil-nome" rotulo="Nome">
            <input id="perfil-nome" autoFocus maxLength={255} value={nome} onChange={(e) => setNome(e.target.value)} className={CAMPO} />
          </Campo>

          <Campo id="perfil-email" rotulo="E-mail" ajuda={emailMudou ? "Você passará a entrar com este e-mail." : undefined}>
            <input
              id="perfil-email"
              type="email"
              maxLength={255}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={CAMPO}
            />
          </Campo>

          {/* pesquisadores externos não recebem avisos de novos editais */}
          {usuario.cargo !== CARGO_EXTERNO && (
          <div>
            <p className="text-sm font-semibold text-texto">Áreas de interesse</p>
            <p className="mb-2 mt-0.5 text-xs text-gray-500">
              Você é avisado quando um edital destas áreas é publicado.
            </p>
            <SeletorChips opcoes={opcoesAreas} selecionados={areas} onChange={setAreas} />
          </div>
          )}

          {trocarSenha ? (
            <div className="space-y-4 rounded-lg border border-borda bg-cinza p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-texto">Nova senha</p>
                <button
                  type="button"
                  onClick={() => {
                    setTrocarSenha(false);
                    setNovaSenha("");
                    setConfirmacao("");
                  }}
                  className="cursor-pointer text-xs font-semibold text-gray-500 hover:text-texto"
                >
                  Não alterar
                </button>
              </div>
              <Campo id="perfil-nova-senha" rotulo="Senha" ajuda="Mínimo de 6 caracteres.">
                <input
                  id="perfil-nova-senha"
                  type="password"
                  autoComplete="new-password"
                  value={novaSenha}
                  onChange={(e) => setNovaSenha(e.target.value)}
                  className={CAMPO}
                />
              </Campo>
              <Campo id="perfil-confirmacao" rotulo="Confirme a nova senha">
                <input
                  id="perfil-confirmacao"
                  type="password"
                  autoComplete="new-password"
                  value={confirmacao}
                  onChange={(e) => setConfirmacao(e.target.value)}
                  className={CAMPO}
                />
              </Campo>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setTrocarSenha(true)}
              className="cursor-pointer text-sm font-semibold text-primaria hover:underline"
            >
              Alterar senha
            </button>
          )}

          {pedeSenhaAtual && (
            <Campo id="perfil-senha-atual" rotulo="Senha atual" ajuda="Necessária para trocar o e-mail ou a senha.">
              <input
                id="perfil-senha-atual"
                type="password"
                autoComplete="current-password"
                value={senhaAtual}
                onChange={(e) => setSenhaAtual(e.target.value)}
                className={CAMPO}
              />
            </Campo>
          )}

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
          <button type="submit" disabled={salvando || semMudanca} className={BOTAO.primario}>
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </form>
    </div>
  );
}
