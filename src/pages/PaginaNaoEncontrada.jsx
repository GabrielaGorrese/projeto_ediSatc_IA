import { Link } from "react-router-dom";
import useTitulo from "../hooks/useTitulo.js";
import logo from "../assets/webnit-logo.png";
import { estaLogado } from "../api/client.js";

// 404 (rota inexistente) e acesso restrito (página só de gerentes).
export default function PaginaNaoEncontrada({ restrita = false }) {
  useTitulo(restrita ? "Acesso restrito" : "Página não encontrada");
  const logado = estaLogado();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-white px-6 text-center">
      <img src={logo} alt="WebNIT SATC" className="mb-8 h-12" />
      <p className="text-sm font-semibold text-primaria">{restrita ? "Acesso restrito" : "Erro 404"}</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-texto">
        {restrita ? "Esta página é só para gerentes" : "Página não encontrada"}
      </h1>
      <p className="mt-3 max-w-md text-sm text-gray-500">
        {restrita
          ? "Seu usuário não tem permissão para acessar esta área. Se precisar, fale com a equipe do NIT."
          : "O endereço pode estar errado ou a página pode ter sido removida."}
      </p>
      <Link
        to={logado ? "/editais-abertos" : "/"}
        className="mt-8 rounded-md border border-primaria bg-primaria px-5 py-2 text-sm font-semibold text-white transition hover:bg-primaria-escura"
      >
        {logado ? "Voltar para os editais" : "Ir para o login"}
      </Link>
    </main>
  );
}
