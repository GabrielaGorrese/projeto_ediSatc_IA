import { useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { UserIcon, CameraIcon } from "@heroicons/react/24/solid";

const BG_GRADIENT =
  "linear-gradient(180deg, #DCFF7C 0%, #80CC71 12%, #15685A 85%, #14565D 98%)";

const inputClass =
  "w-full h-12 rounded-md border border-[#CCCCCC] bg-[#FCFCFC] px-4 text-center text-[#2F2F2F] placeholder:text-gray-400 outline-none transition focus:border-[#348953] focus:ring-2 focus:ring-[#348953]/30";

export default function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ nome: "", email: "", senha: "" });
  const [foto, setFoto] = useState(null);
  const [previewFoto, setPreviewFoto] = useState(null);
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
    sessionStorage.setItem("cadastro", JSON.stringify(form));
    navigate("/areas-interesse", { state: { foto } });
  }

  return (
    <div
      className="min-h-screen w-full flex items-center justify-center p-4 sm:p-8"
      style={{ background: BG_GRADIENT }}
    >
      <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-5 py-6 sm:px-8 sm:py-6">
        <header className="text-center mb-10">
          <h1 className="text-2xl sm:text-3xl font-bold text-[#2F2F2F]">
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
              className="group relative flex h-56 w-56 sm:h-72 sm:w-72 max-w-full items-center justify-center rounded-full border-2 border-dashed border-[#CCCCCC] bg-[#FCFCFC] transition hover:border-[#348953]"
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
              <span className="absolute bottom-2 right-2 flex h-10 w-10 items-center justify-center rounded-full bg-[#348953] text-white shadow-md transition group-hover:bg-[#2a7044]">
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

          <div className="hidden md:block w-px bg-[#CCCCCC]" />

          <div className="flex-1 w-full md:pl-12 flex items-center">
            <form onSubmit={handleSubmit} className="w-full space-y-5">
              <div>
                <label htmlFor="nome" className="block font-semibold text-[#2F2F2F] mb-2">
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
                <label htmlFor="email" className="block font-semibold text-[#2F2F2F] mb-2">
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
                <label htmlFor="senha" className="block font-semibold text-[#2F2F2F] mb-2">
                  Senha
                </label>
                <input
                  id="senha"
                  type="password"
                  value={form.senha}
                  onChange={update("senha")}
                  placeholder="Digite sua senha"
                  required
                  className={inputClass}
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 h-11 rounded-md border border-[#D3D3D3] bg-[#F3F3F3] px-6 font-semibold text-[#2F2F2F] transition hover:bg-[#e9e9e9] active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-[#348953]/30"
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
            className="font-semibold text-[#2F2F2F] underline underline-offset-2 hover:text-[#348953]"
          >
            Faça login
          </Link>
        </footer>
      </main>
    </div>
  );
}