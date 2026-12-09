import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import LoginPage from "./pages/LoginPage.jsx";
import RegisterPage from "./pages/RegisterPage.jsx";
import EditaisAbertos from "./pages/EditaisAbertos.jsx";
import EditalDetalhePage from "./pages/EditalDetalhePage.jsx";
import CadastrarProjeto from "./pages/CadastrarProjeto.jsx";
import ProjetosPage from "./pages/ProjetosPage.jsx";
import ProjetoDetalhePage from "./pages/ProjetoDetalhePage.jsx";
import NotificacoesPage from "./pages/NotificacoesPage.jsx";
import PerfilPage from "./pages/PerfilPage.jsx";
import EditarProjeto from "./pages/EditarProjeto.jsx";
import EditaisTriagem from "./pages/EditaisTriagem.jsx";
import EditalTriagemDetalhe from "./pages/EditalTriagemDetalhe.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import PaginaNaoEncontrada from "./pages/PaginaNaoEncontrada.jsx";
import CentralDeAvisos from "./components/Avisos.jsx";
import { RotaProtegida, RotaGerente, RotaInterna, RotaPublica } from "./components/RotaProtegida.jsx";
import { useEffect } from "react";
import { sincronizarSessao, usuarioAtual } from "./api/client.js";

// Confere a sessão com a API ao abrir o sistema. Se o cargo guardado no
// navegador não bate com o do servidor (foi alterado ou mudou), recarrega com o
// valor correto. O menu e os botões dependem dele, mas as permissões de verdade
// são sempre verificadas pela API.
function useSessaoSincronizada() {
  useEffect(() => {
    const antes = usuarioAtual().cargo;
    sincronizarSessao()
      .then((usuario) => {
        if (usuario && usuario.cargo !== antes) window.location.reload();
      })
      .catch(() => {}); // sem sessão válida: a primeira chamada protegida leva ao login
  }, []);
}

export default function App() {
  useSessaoSincronizada();
  return (
    <BrowserRouter>
      <CentralDeAvisos />
      <Routes>
        {/* login e cadastro (quem já está logado vai para os editais) */}
        <Route element={<RotaPublica />}>
          <Route path="/" element={<LoginPage />} />
          <Route path="/cadastro" element={<RegisterPage />} />
          {/* antiga 2ª página do cadastro: hoje as etapas ficam todas em /cadastro */}
          <Route path="/areas-interesse" element={<Navigate to="/cadastro" replace />} />
        </Route>

        {/* páginas internas: exigem login */}
        <Route element={<RotaProtegida />}>
          <Route path="/editais-abertos" element={<EditaisAbertos />} />
          <Route path="/editais/:id" element={<EditalDetalhePage />} />
          <Route path="/projetos" element={<ProjetosPage />} />
          <Route path="/projetos/:id" element={<ProjetoDetalhePage />} />

          {/* fechadas para pesquisadores externos (eles só acompanham os projetos) */}
          <Route element={<RotaInterna />}>
            <Route path="/editais/:id/cadastrar-projeto" element={<CadastrarProjeto />} />
            <Route path="/projetos/:id/editar" element={<EditarProjeto />} />
          </Route>
          <Route path="/notificacoes" element={<NotificacoesPage />} />
          <Route path="/perfil" element={<PerfilPage />} />
          <Route path="/perfil/:id" element={<PerfilPage />} />

          {/* só gerentes */}
          <Route element={<RotaGerente />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/editais-triagem" element={<EditaisTriagem />} />
            <Route path="/editais-triagem/novo" element={<EditalTriagemDetalhe novo />} />
            <Route path="/editais-triagem/:id" element={<EditalTriagemDetalhe />} />
            <Route path="/editais/:id/editar" element={<EditalTriagemDetalhe publicado />} />
          </Route>

          {/* endereços antigos (links salvos e notificações já enviadas) */}
          <Route path="/projetos-pendentes" element={<Navigate to="/projetos" replace />} />
          <Route path="/projetos-aprovados" element={<Navigate to="/projetos?status=aprovado" replace />} />
          <Route path="/projetos-arquivados" element={<Navigate to="/projetos?status=arquivado" replace />} />
          <Route path="/meus-projetos" element={<Navigate to="/perfil" replace />} />
          <Route path="/editais-arquivados" element={<Navigate to="/editais-triagem" replace />} />
        </Route>

        <Route path="*" element={<PaginaNaoEncontrada />} />
      </Routes>
    </BrowserRouter>
  );
}
