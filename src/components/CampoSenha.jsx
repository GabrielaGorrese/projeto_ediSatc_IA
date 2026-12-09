import { useState } from "react";
import { EyeIcon, EyeSlashIcon } from "@heroicons/react/24/outline";
import { CAMPO, ROTULO } from "./LayoutAcesso.jsx";

// Campo de senha das telas de acesso, com botão para mostrar/ocultar o texto.
export default function CampoSenha({ id, rotulo, dica, ...props }) {
  const [visivel, setVisivel] = useState(false);
  const Icone = visivel ? EyeSlashIcon : EyeIcon;
  return (
    <div>
      <label htmlFor={id} className={ROTULO}>{rotulo}</label>
      <div className="relative">
        <input id={id} type={visivel ? "text" : "password"} required className={`${CAMPO} pr-11`} {...props} />
        <button
          type="button"
          onClick={() => setVisivel((v) => !v)}
          aria-label={visivel ? "Ocultar senha" : "Mostrar senha"}
          aria-pressed={visivel}
          className="absolute right-1.5 top-1/2 mt-0.75 -translate-y-1/2 rounded p-1.5 text-gray-400 transition hover:text-primaria"
        >
          <Icone className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {dica && <p className="mt-1.5 text-xs text-gray-500">{dica}</p>}
    </div>
  );
}
