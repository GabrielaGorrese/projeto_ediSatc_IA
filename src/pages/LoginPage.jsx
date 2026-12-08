import useTitulo from "../hooks/useTitulo.js";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import logo from "../assets/edisatc-logo.png";
import { apiFetch, salvarSessao, consumirDestino } from "../api/client.js";

const BG_GRADIENT =
  "linear-gradient(180deg, #1B4D3B 0%, #143A2D 100%)";


export default function LoginPage() {
  useTitulo("Entrar");
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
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
    <div
      className="min-h-screen w-full flex items-center justify-center p-4 sm:p-8"
      style={{ background: BG_GRADIENT }}
    >
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-6xl rounded-xl bg-white px-12 py-10">
        <header className="text-center mb-10">
          <h1 className="text-2xl sm:text-3xl font-bold text-texto">
            Bem-vindo(a)!
          </h1>
          <p className="mt-1 text-sm sm:text-base text-gray-500">
            Faça login para continuar
          </p>
        </header>

        <div className="flex flex-col md:flex-row items-stretch">
          <div className="flex-1 flex items-center justify-center md:pr-12">
            <img
              src={logo}
              alt="WebNIT SATC"
              className="-mt-6 w-84 max-w-full select-none"
              draggable={false}
            />
          </div>

          <div className="hidden md:block w-px bg-divisor" />

          <div className="flex-1 w-full md:pl-12 flex items-center">
            <form onSubmit={handleSubmit} className="w-full space-y-5">
              <div>
                <label
                  htmlFor="email"
                  className="block font-semibold text-texto mb-2"
                >
                  E-mail
                </label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Digite seu e-mail"
                  required
                  className="w-full h-12 rounded-md border border-divisor bg-cinza px-4 text-center text-texto placeholder:text-gray-500 outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30"
                />
              </div>

              <div>
                <label
                  htmlFor="senha"
                  className="block font-semibold text-texto mb-2"
                >
                  Senha
                </label>
                <input
                  id="senha"
                  type="password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Digite sua senha"
                  required
                  className="w-full h-12 rounded-md border border-divisor bg-cinza px-4 text-center text-texto placeholder:text-gray-500 outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30"
                />
              </div>

              {erro && (
                <p className="text-sm text-red-600 font-medium">{erro}</p>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={carregando}
                  className="inline-flex items-center gap-2 h-11 rounded-md border border-divisor bg-cinza-medio px-6 font-semibold text-texto transition hover:bg-cinza-escuro active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-primaria/30 disabled:opacity-50"
                >
                  {carregando ? "Entrando..." : "Entrar"}
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            </form>
          </div>
        </div>

        <footer className="text-center mt-10 text-sm text-gray-500">
          Não possui login?{" "}
          <Link
            to="/cadastro"
            className="font-semibold text-texto underline underline-offset-2 hover:text-primaria"
          >
            Faça já seu cadastro
          </Link>
        </footer>
      </main>
    </div>
  );
}
