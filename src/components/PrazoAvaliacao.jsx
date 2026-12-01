import { ClockIcon, ExclamationTriangleIcon } from "@heroicons/react/24/solid";
import Selo from "./Selo.jsx";

// Gerentes têm 2 dias após a submissão para avaliar um projeto pendente.
// `prazo_avaliacao` vem da API (criado_em + 2 dias).
export function situacaoAvaliacao(projeto) {
  if (projeto?.status !== "pendente" || !projeto.prazo_avaliacao) return null;
  const prazo = new Date(projeto.prazo_avaliacao);
  if (isNaN(prazo)) return null;
  const atrasada = prazo < new Date();
  const data = prazo.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const hora = prazo.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return { atrasada, data, hora };
}

export default function PrazoAvaliacao({ projeto, detalhado = false, className = "" }) {
  const s = situacaoAvaliacao(projeto);
  if (!s) return null;

  let texto;
  if (detalhado) {
    texto = s.atrasada
      ? `Avaliação atrasada: o prazo de 2 dias terminou em ${s.data} às ${s.hora}.`
      : `Os gerentes têm até ${s.data} às ${s.hora} para avaliar este projeto.`;
  } else {
    texto = s.atrasada ? "Avaliação atrasada" : `Avaliar até ${s.data} ${s.hora}`;
  }

  return (
    <Selo
      tom={s.atrasada ? "perigo" : "alerta"}
      tamanho={detalhado ? "md" : "sm"}
      quebrar={detalhado}
      Icone={s.atrasada ? ExclamationTriangleIcon : ClockIcon}
      title={detalhado ? undefined : `Prazo de avaliação: ${s.data} às ${s.hora}`}
      className={className}
    >
      {texto}
    </Selo>
  );
}
