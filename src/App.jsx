import { BrowserRouter, Routes, Route } from "react-router-dom";
import LoginPage from "./pages/LoginPage.jsx";
import RegisterPage from "./pages/RegisterPage.jsx";
import AreasInteressePage from "./pages/AreasInteressePage.jsx";
import EditaisAbertos from "./pages/EditaisAbertos.jsx";
import EditalDetalhePage from "./pages/EditalDetalhePage.jsx";
import CadastrarProjeto from "./pages/CadastrarProjeto.jsx";
import ProjetosCadastrados from "./pages/ProjetosCadastrados.jsx";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/cadastro" element={<RegisterPage />} />
        <Route path="/areas-interesse" element={<AreasInteressePage />} />
        <Route path="/editais-abertos" element={<EditaisAbertos />} />
        <Route path="/editais/:id" element={<EditalDetalhePage />} />
        <Route path="/editais/:id/cadastrar-projeto" element={<CadastrarProjeto />} />
        <Route path="/projetos-cadastrados" element={<ProjetosCadastrados />} />
      </Routes>
    </BrowserRouter>
  );
}
