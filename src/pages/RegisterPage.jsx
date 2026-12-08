import useTitulo from "../hooks/useTitulo.js";
import { useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { UserIcon, CameraIcon } from "@heroicons/react/24/solid";
import { erroSenha, REGRA_SENHA } from "../constants/senha.js";

const BG_GRADIENT =
  "linear-gradient(180deg, #1B4D3B 0%, #143A2D 100%)";

const inputClass =
  "w-full h-12 rounded-md border border-divisor bg-cinza px-4 text-center text-texto placeholder:text-gray-500 outline-none transition focus:border-primaria focus:ring-2 focus:ring-primaria/30";

export default function RegisterPage() {
  useTitulo("Cadastro");
  const navigate = useNavigate();
  const [form, setForm] = useState({ nome: "", email: "", senha: "" });
  const [foto, setFoto] = useState(null);
  const [previewFoto, setPreviewFoto] = useState(null);
  const [erro, setErro] = useState("");
  const inputFotoRef = useRef(null);

  function update(campo) {
    return (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));
  }

  function handleSelecionarFoto(e) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    setFoto(arquivo);
    setPreviewFoto(URL.createObjectURL(arquivo));
  }

  function handleSubmit(e) {
    e.preventDefault();
    const problema = erroSenha(form.senha);
    if (problema) {
      setErro(problema);
      return;
    }
    setErro("");
    sessionStorage.setItem("cadastro", JSON.stringify(form));
    navigate("/areas-interesse", { state: { foto } });
  }

  return (
    <div
      className="min-h-screen w-full flex items-center justify-center p-4 sm:p-8"
      style={{ background: BG_GRADIENT }}
    >
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-6xl rounded-xl bg-white px-12 py-10">
        <header className="text-center mb-10">
          <h1 className="text-2xl sm:text-3xl font-bold text-texto">
            Cadastro
          </h1>
          <p className="mt-1 text-sm sm:text-base text-gray-500">
            Crie sua conta para personalizar sua experiência
          </p>
        </header>

        <div className="flex flex-col md:flex-row items-stretch gap-10 md:gap-0">
          <div className="flex-1 flex items-center justify-center md:pr-12">
            <button
              type="button"
              onClick={() => inputFotoRef.current?.click()}
              className="group relative flex h-56 w-56 sm:h-72 sm:w-72 max-w-full items-center justify-center rounded-full border-2 border-dashed border-divisor bg-cinza transition hover:border-primaria"
            >
              {previewFoto ? (
                <img
                  src={previewFoto}
                  alt="Prévia da foto de perfil"
                  className="h-full w-full rounded-full object-cover"
                />
              ) : (
                <UserIcon className="h-20 w-20 text-gray-300" />
              )}
              <span className="absolute bottom-2 right-2 flex h-10 w-10 items-center justify-center rounded-full bg-primaria text-white shadow-md transition group-hover:bg-primaria-escura">
                <CameraIcon className="h-5 w-5" />
              </span>
            </button>
            <input
              ref={inputFotoRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleSelecionarFoto}
              className="hidden"
            />
          </div>

          <div className="hidden md:block w-px bg-divisor" />

          <div className="flex-1 w-full md:pl-12 flex items-center">
            <form onSubmit={handleSubmit} className="w-full space-y-5">
              <div>
                <label htmlFor="nome" className="block font-semibold text-texto mb-2">
                  Nome completo
                </label>
                <input
                  id="nome"
                  type="text"
                  value={form.nome}
                  onChange={update("nome")}
                  placeholder="Digite seu nome completo"
                  required
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="email" className="block font-semibold text-texto mb-2">
                  E-mail
                </label>
                <input
                  id="email"
                  type="email"
                  value={form.email}
                  onChange={update("email")}
                  placeholder="Digite seu e-mail"
                  required
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="senha" className="block font-semibold text-texto mb-2">
                  Senha
                </label>
                <input
                  id="senha"
                  type="password"
                  value={form.senha}
                  onChange={update("senha")}
                  placeholder="Digite sua senha"
                  required
                  minLength={8}
                  maxLength={128}
                  className={inputClass}
                />
                <p className="mt-1 text-xs text-gray-500">{REGRA_SENHA}</p>
              </div>

              {erro && <p className="text-sm text-red-600 font-medium">{erro}</p>}

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 h-11 rounded-md border border-divisor bg-cinza-medio px-6 font-semibold text-texto transition hover:bg-cinza-escuro active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-primaria/30"
                >
                  Continuar
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            </form>
          </div>
        </div>

        <footer className="text-center mt-10 text-sm text-gray-500">
          Já possui uma conta?{" "}
          <Link
            to="/"
            className="font-semibold text-texto underline underline-offset-2 hover:text-primaria"
          >
            Faça login
          </Link>
        </footer>
      </main>
    </div>
  );
}