import useTitulo from "../hooks/useTitulo.js";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { apiFetch } from "../api/client.js";

const BG_GRADIENT =
  "linear-gradient(180deg, #1B4D3B 0%, #143A2D 100%)";

const AREAS = [
  "Inovação",
  "Empreendedorismo",
  "Biotecnologia",
  "Sustentabilidade",
  "Industrial",
  "Marketing",
  "Computação",
  "Mecânica",
  "Elétrica",
];

export default function AreasInteressePage() {
  useTitulo("Áreas de interesse");
  const navigate = useNavigate();
  const [selecionadas, setSelecionadas] = useState([]);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const location = useLocation();

  function toggle(area) {
    setSelecionadas((atual) =>
      atual.includes(area) ? atual.filter((a) => a !== area) : [...atual, area]
    );
  }

  async function handleContinuar() {
    if (selecionadas.length === 0) {
      setErro("Selecione pelo menos uma área antes de continuar.");
      return;
    }
    const cadastro = JSON.parse(sessionStorage.getItem("cadastro") || "{}");
    if (!cadastro.nome || !cadastro.email || !cadastro.senha) {
      navigate("/cadastro");
      return;
    }
    setErro("");
    setCarregando(true);
    try {
      const usuarioCriado = await apiFetch("/registrar", {
        method: "POST",
        body: JSON.stringify({
          nome: cadastro.nome,
          email: cadastro.email,
          senha: cadastro.senha,
          tag: selecionadas,
        }),
      });

      const foto = location.state?.foto;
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

      sessionStorage.removeItem("cadastro");
      navigate("/");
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
        <header className="text-center">
          <h1 className="text-2xl sm:text-3xl font-bold text-texto">
            Área de interesse
          </h1>
          <p className="mt-1 text-sm sm:text-base text-gray-500">
            Selecione a área em que você tem interesse para personalizar seus editais.
          </p>
        </header>

        <hr className="my-8 border-t border-divisor" />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {AREAS.map((area) => {
            const ativo = selecionadas.includes(area);
            return (
              <button
                key={area}
                type="button"
                onClick={() => toggle(area)}
                aria-pressed={ativo}
                className={
                  "flex items-center justify-center text-center h-18 rounded-md border px-4 font-semibold transition select-none focus:outline-none focus:ring-2 focus:ring-primaria/30 " +
                  (ativo
                    ? "border-primaria bg-primaria/10 text-primaria ring-1 ring-primaria"
                    : "border-divisor bg-cinza text-texto hover:border-primaria/60 hover:bg-primaria-fundo")
                }
              >
                {area}
              </button>
            );
          })}
        </div>

        {erro && (
          <p className="mt-4 text-sm text-red-600 font-medium">{erro}</p>
        )}

        <div className="mt-10 flex justify-end">
          <button
            type="button"
            onClick={handleContinuar}
            disabled={carregando}
            className="inline-flex items-center gap-2 h-11 rounded-md border border-divisor bg-cinza-medio px-6 font-semibold text-texto transition hover:bg-cinza-escuro active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-primaria/30 disabled:opacity-50"
          >
            {carregando ? "Cadastrando..." : "Continuar"}
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </main>
    </div>
  );
}
