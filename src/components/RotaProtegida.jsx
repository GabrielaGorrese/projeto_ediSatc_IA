import { Navigate, Outlet, useLocation } from "react-router-dom";
import { estaLogado, ehGerente, ehPesquisadorExterno, lembrarDestino } from "../api/client.js";
import PaginaNaoEncontrada from "../pages/PaginaNaoEncontrada.jsx";

// Páginas internas: sem sessão, vai para o login e volta para cá depois.
// É só conforto de navegação: quem protege os dados de verdade é a API, que
// confere o token (e o cargo) em cada requisição.
export function RotaProtegida() {
  const { pathname, search } = useLocation();
  if (!estaLogado()) {
    lembrarDestino(pathname + search);
    return <Navigate to="/" replace />;
  }
  return <Outlet />;
}

// Páginas só de gerentes (dentro de RotaProtegida).
export function RotaGerente() {
  return ehGerente() ? <Outlet /> : <PaginaNaoEncontrada restrita />;
}

// Páginas fechadas para pesquisadores externos (ex.: cadastrar e editar projetos).
export function RotaInterna() {
  return ehPesquisadorExterno() ? <PaginaNaoEncontrada restrita /> : <Outlet />;
}

// Login e cadastro: quem já está logado vai direto para o sistema.
export function RotaPublica() {
  return estaLogado() ? <Navigate to="/editais-abertos" replace /> : <Outlet />;
}
