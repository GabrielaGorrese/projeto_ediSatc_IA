import useTitulo from "../hooks/useTitulo.js";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { apiFetch, salvarSessao, consumirDestino } from "../api/client.js";
import LayoutAcesso, { CAMPO, ROTULO } from "../components/LayoutAcesso.jsx";
import CampoSenha from "../components/CampoSenha.jsx";
import { BOTAO } from "../components/Secao.jsx";

export default function LoginPage() {
  useTitulo("Entrar");
  const navigate = useNavigate();
  // vindo do cadastro: avisa que a conta foi criada e já preenche o e-mail
  const cadastro = useLocation().state?.cadastrado;
  const [email, setEmail] = useState(cadastro?.email ?? "");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    try {
      const sessao = await apiFetch("/login", {
        method: "POST",
        body: JSON.stringify({ email, senha }),
      });
      salvarSessao(sessao);
      navigate(consumirDestino("/editais-abertos"), { replace: true });
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <LayoutAcesso
      titulo={"Bem-vindo(a) ao WebNIT\u00a0SATC!"}
      antes={
        cadastro && (
          <p className="mb-8 flex items-start gap-2 rounded-md border border-primaria-clara bg-primaria-fundo px-4 py-3 text-sm text-texto">
            <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-primaria" aria-hidden="true" />
            <span>
              <strong className="font-semibold">Conta criada.</strong> Entre com o seu e-mail e senha.
            </span>
          </p>
        )
      }
      rodape={
        <>
          Ainda não tem conta?{" "}
          <Link to="/cadastro" className="font-semibold text-primaria hover:underline">
            Cadastre-se
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="email" className={ROTULO}>E-mail</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nome@exemplo.com"
            required
            autoFocus={!cadastro}
            className={CAMPO}
          />
        </div>

        <CampoSenha
          id="senha"
          rotulo="Senha"
          autoComplete="current-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          autoFocus={!!cadastro}
        />

        {erro && <p className="text-sm font-medium text-perigo" role="alert">{erro}</p>}

        <button type="submit" disabled={carregando} className={`${BOTAO.primario} w-full py-2.5`}>
          {carregando ? "Entrando..." : "Entrar"}
        </button>
      </form>
    </LayoutAcesso>
  );
}
