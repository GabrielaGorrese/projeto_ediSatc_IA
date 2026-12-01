import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import LoginPage from "./pages/LoginPage.jsx";
import RegisterPage from "./pages/RegisterPage.jsx";
import AreasInteressePage from "./pages/AreasInteressePage.jsx";
import EditaisAbertos from "./pages/EditaisAbertos.jsx";
import EditalDetalhePage from "./pages/EditalDetalhePage.jsx";
import CadastrarProjeto from "./pages/CadastrarProjeto.jsx";
import ProjetosPendentes from "./pages/ProjetosPendentes.jsx";
import ProjetoDetalhePage from "./pages/ProjetoDetalhePage.jsx";
import ProjetosAprovados from "./pages/ProjetosAprovados.jsx";
import ProjetosArquivados from "./pages/ProjetosArquivados.jsx";
import NotificacoesPage from "./pages/NotificacoesPage.jsx";
import MeusProjetos from "./pages/MeusProjetos.jsx";
import PerfilPage from "./pages/PerfilPage.jsx";
import EditarProjeto from "./pages/EditarProjeto.jsx";
import EditaisTriagem from "./pages/EditaisTriagem.jsx";
import EditalTriagemDetalhe from "./pages/EditalTriagemDetalhe.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import CentralDeAvisos from "./components/Avisos.jsx";

export default function App() {
  return (
    <BrowserRouter>
      <CentralDeAvisos />
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/cadastro" element={<RegisterPage />} />
        <Route path="/areas-interesse" element={<AreasInteressePage />} />
        <Route path="/editais-abertos" element={<EditaisAbertos />} />
        <Route path="/editais-arquivados" element={<Navigate to="/editais-triagem" replace />} />
        <Route path="/editais-triagem" element={<EditaisTriagem />} />
        <Route path="/editais-triagem/novo" element={<EditalTriagemDetalhe novo />} />
        <Route path="/editais-triagem/:id" element={<EditalTriagemDetalhe />} />
        <Route path="/editais/:id" element={<EditalDetalhePage />} />
        <Route path="/editais/:id/cadastrar-projeto" element={<CadastrarProjeto />} />
        <Route path="/editais/:id/editar" element={<EditalTriagemDetalhe publicado />} />
        <Route path="/meus-projetos" element={<MeusProjetos />} />
        <Route path="/projetos-pendentes" element={<ProjetosPendentes />} />
        <Route path="/projetos-aprovados" element={<ProjetosAprovados />} />
        <Route path="/projetos-arquivados" element={<ProjetosArquivados />} />
        <Route path="/projetos/:id" element={<ProjetoDetalhePage />} />
        <Route path="/projetos/:id/editar" element={<EditarProjeto />} />
        <Route path="/notificacoes" element={<NotificacoesPage />} />
        <Route path="/perfil" element={<PerfilPage />} />
        <Route path="/perfil/:id" element={<PerfilPage />} />
        <Route path="/dashboard" element={<Dashboard />} />
      </Routes>
    </BrowserRouter>
  );
}
