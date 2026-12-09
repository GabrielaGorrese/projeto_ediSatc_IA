import useTitulo from "../hooks/useTitulo.js";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CameraIcon, CheckIcon, UserIcon } from "@heroicons/react/24/solid";
import { ArrowLeftIcon, ArrowRightIcon, TrashIcon } from "@heroicons/react/24/outline";
import { apiFetch } from "../api/client.js";
import { erroSenha, REGRA_SENHA } from "../constants/senha.js";
import { AREAS_INTERESSE } from "../constants/projeto.js";
import LayoutAcesso, { CAMPO, ROTULO } from "../components/LayoutAcesso.jsx";
import CampoSenha from "../components/CampoSenha.jsx";
import SeletorChips from "../components/SeletorChips.jsx";
import { BOTAO } from "../components/Secao.jsx";

// Cadastro em três etapas, numa página só: dados da conta, foto (opcional) e
// áreas de interesse. A conta só é criada no fim; voltar não perde nada.
const ETAPAS = [
  { titulo: "Seus dados" },
  { titulo: "Foto de perfil", descricao: "Opcional. Você pode adicionar ou trocar a foto depois, no perfil." },
  { titulo: "Áreas de interesse", descricao: "Você será avisado quando entrar um edital de uma dessas áreas." },
];

const OPCOES_AREAS = AREAS_INTERESSE.map((a) => ({ valor: a, label: a }));

function IndicadorEtapas({ atual }) {
  return (
    <nav aria-label="Etapas do cadastro" className="mb-8">
      <p className="text-xs font-semibold uppercase tracking-wide text-primaria">
        Etapa {atual + 1} de {ETAPAS.length}
      </p>
      <ol className="mt-3 flex items-center">
        {ETAPAS.map((etapa, i) => {
          const feita = i < atual;
          const ativa = i === atual;
          return (
            <li key={etapa.titulo} className={`flex items-center ${i < ETAPAS.length - 1 ? "flex-1" : ""}`}>
              <div className="flex items-center gap-2" aria-current={ativa ? "step" : undefined}>
                <span
                  className={
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition " +
                    (feita
                      ? "border-primaria bg-primaria text-white"
                      : ativa
                        ? "border-primaria bg-primaria-fundo text-primaria ring-4 ring-primaria/15"
                        : "border-borda bg-white text-gray-400")
                  }
                >
                  {feita ? <CheckIcon className="h-4 w-4" aria-hidden="true" /> : i + 1}
                </span>
                <span
                  className={
                    "hidden whitespace-nowrap text-xs font-semibold sm:inline " +
                    (ativa ? "text-texto" : feita ? "text-primaria" : "text-gray-400")
                  }
                >
                  {etapa.titulo}
                </span>
              </div>
              {i < ETAPAS.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`mx-3 h-px flex-1 transition ${feita ? "bg-primaria" : "bg-borda"}`}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export default function RegisterPage() {
  useTitulo("Cadastro");
  const navigate = useNavigate();
  const [etapa, setEtapa] = useState(0);
  const [form, setForm] = useState({ nome: "", email: "", senha: "", confirmacao: "" });
  const [foto, setFoto] = useState(null);
  const [previewFoto, setPreviewFoto] = useState(null);
  const [areas, setAreas] = useState([]);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const inputFotoRef = useRef(null);

  useEffect(() => () => previewFoto && URL.revokeObjectURL(previewFoto), [previewFoto]);

  function update(campo) {
    return (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));
  }

  function irPara(nova) {
    setErro("");
    setEtapa(nova);
  }

  function handleSelecionarFoto(e) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    setFoto(arquivo);
    setPreviewFoto(URL.createObjectURL(arquivo));
  }

  function removerFoto() {
    setFoto(null);
    setPreviewFoto(null);
  }

  function enviarDados(e) {
    e.preventDefault();
    const problema = erroSenha(form.senha);
    if (problema) return setErro(problema);
    if (form.senha !== form.confirmacao) return setErro("As senhas não conferem.");
    irPara(1);
  }

  async function concluir(e) {
    e.preventDefault();
    if (areas.length === 0) return setErro("Selecione pelo menos uma área antes de concluir.");
    setErro("");
    setEnviando(true);
    try {
      const usuarioCriado = await apiFetch("/registrar", {
        method: "POST",
        body: JSON.stringify({ nome: form.nome, email: form.email, senha: form.senha, tag: areas }),
      });

      if (foto) {
        const formData = new FormData();
        formData.append("foto", foto);
        // a conta já existe: se a foto falhar, a pessoa pode trocá-la depois no perfil
        try {
          await apiFetch(`/usuarios/${usuarioCriado.id}/foto`, {
            method: "POST",
            headers: { Authorization: `Bearer ${usuarioCriado.token}` },
            body: formData,
          });
        } catch (err) {
          console.error("Foto de perfil não enviada:", err);
        }
      }
      // o cadastro termina na tela de login: a sessão aberta para a foto é encerrada
      await apiFetch("/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${usuarioCriado.token}` },
      }).catch(() => {});

      navigate("/", { state: { cadastrado: { email: form.email } } });
    } catch (err) {
      // e-mail repetido só aparece aqui no fim: volta para a etapa onde ele é corrigido
      if (/e-?mail/i.test(err.message)) {
        setEtapa(0);
        setErro(`${err.message} Use outro e-mail ou entre com a conta existente.`);
      } else {
        setErro(err.message);
      }
    } finally {
      setEnviando(false);
    }
  }

  const mensagemErro = erro && <p className="text-sm font-medium text-perigo" role="alert">{erro}</p>;

  const voltar = (
    <button type="button" onClick={() => irPara(etapa - 1)} disabled={enviando} className={BOTAO.neutro}>
      <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
      Voltar
    </button>
  );

  return (
    <LayoutAcesso
      titulo={ETAPAS[etapa].titulo}
      descricao={ETAPAS[etapa].descricao}
      antes={<IndicadorEtapas atual={etapa} />}
      rodape={
        <>
          Já tem conta?{" "}
          <Link to="/" className="font-semibold text-primaria hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      {etapa === 0 && (
        <form onSubmit={enviarDados} className="space-y-5">
          <div>
            <label htmlFor="nome" className={ROTULO}>Nome completo</label>
            <input
              id="nome"
              type="text"
              autoComplete="name"
              value={form.nome}
              onChange={update("nome")}
              required
              autoFocus
              className={CAMPO}
            />
          </div>
          <div>
            <label htmlFor="email" className={ROTULO}>E-mail</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={update("email")}
              placeholder="nome@exemplo.com"
              required
              className={CAMPO}
            />
          </div>
          <CampoSenha
            id="senha"
            rotulo="Senha"
            autoComplete="new-password"
            value={form.senha}
            onChange={update("senha")}
            minLength={8}
            maxLength={128}
            dica={REGRA_SENHA}
          />
          <CampoSenha
            id="confirmacao"
            rotulo="Confirme a senha"
            autoComplete="new-password"
            value={form.confirmacao}
            onChange={update("confirmacao")}
            maxLength={128}
          />
          {mensagemErro}
          <div className="flex justify-end pt-1">
            <button type="submit" className={`${BOTAO.primario} py-2.5`}>
              Continuar
              <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      )}

      {etapa === 1 && (
        <form onSubmit={(e) => { e.preventDefault(); irPara(2); }} className="space-y-6">
          <div className="flex items-center gap-6 rounded-xl border border-borda bg-cinza p-5">
            <button
              type="button"
              onClick={() => inputFotoRef.current?.click()}
              aria-label={previewFoto ? "Trocar foto de perfil" : "Escolher foto de perfil"}
              className="group relative flex h-28 w-28 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-divisor bg-white transition hover:border-primaria"
            >
              {previewFoto ? (
                <img src={previewFoto} alt="" className="h-full w-full rounded-full object-cover" />
              ) : (
                <UserIcon className="h-12 w-12 text-gray-300" aria-hidden="true" />
              )}
              <span className="absolute -bottom-1 -right-1 flex h-9 w-9 items-center justify-center rounded-full border-2 border-white bg-primaria text-white transition group-hover:bg-primaria-escura">
                <CameraIcon className="h-4 w-4" aria-hidden="true" />
              </span>
            </button>
            <div className="min-w-0 text-sm">
              <p className="font-semibold text-texto">{form.nome.trim().split(/\s+/)[0] || "Sua foto"}</p>
              <p className="mt-0.5 text-xs text-gray-500">PNG, JPG ou WEBP.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => inputFotoRef.current?.click()} className={BOTAO.secundario}>
                  {previewFoto ? "Trocar foto" : "Escolher foto"}
                </button>
                {previewFoto && (
                  <button type="button" onClick={removerFoto} className={BOTAO.perigo} aria-label="Remover foto">
                    <TrashIcon className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <input
              ref={inputFotoRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleSelecionarFoto}
              className="hidden"
            />
          </div>
          {mensagemErro}
          <div className="flex items-center justify-between">
            {voltar}
            <button type="submit" className={`${BOTAO.primario} py-2.5`}>
              {foto ? "Continuar" : "Pular por enquanto"}
              <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      )}

      {etapa === 2 && (
        <form onSubmit={concluir} className="space-y-6">
          <SeletorChips opcoes={OPCOES_AREAS} selecionados={areas} onChange={(v) => { setAreas(v); setErro(""); }} />
          <p className="text-xs text-gray-500">
            {areas.length === 0
              ? "Selecione pelo menos uma área."
              : `${areas.length} ${areas.length === 1 ? "área selecionada" : "áreas selecionadas"}.`}
          </p>
          {mensagemErro}
          <div className="flex items-center justify-between">
            {voltar}
            <button type="submit" disabled={enviando} className={`${BOTAO.primario} py-2.5`}>
              {enviando ? "Criando conta..." : "Criar conta"}
              {!enviando && <CheckIcon className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </form>
      )}
    </LayoutAcesso>
  );
}
