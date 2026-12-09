// --- Endereço da API -------------------------------------------------------------
// Defina VITE_API_URL no arquivo .env da raiz (veja .env.example). Sem ela, o
// endereço é deduzido de onde o front está aberto, com a API na porta 8000:
//   http://localhost:5173                  -> http://localhost:8000
//   https://<codespace>-5173.app.github.dev -> https://<codespace>-8000.app.github.dev
export function deduzirApiUrl({ protocol, hostname } = window.location) {
  const codespace = hostname.match(/^(.*)-\d+(\.app\.github\.dev)$/);
  if (codespace) return `${protocol}//${codespace[1]}-8000${codespace[2]}`;
  return `${protocol}//${hostname}:8000`;
}

export const API_URL = (import.meta.env.VITE_API_URL || deduzirApiUrl()).replace(/\/+$/, "");

// --- Sessão -------------------------------------------------------------------
// O login devolve um token; ele vai em todas as requisições no cabeçalho
// Authorization. Os dados do usuário guardados aqui servem só para a interface:
// quem decide o que cada um pode fazer é a API, a partir do token.

const CHAVE_USUARIO = "usuario";
const CHAVE_TOKEN = "token";

/** Dados do usuário logado guardados no navegador ({} se não houver sessão). */
export function usuarioAtual() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_USUARIO) || "{}") || {};
  } catch {
    return {};
  }
}

export function estaLogado() {
  return Boolean(obterToken() && usuarioAtual().id);
}

export function ehGerente() {
  return usuarioAtual().cargo === "GERENTE";
}

// Pesquisador externo: só acompanha os projetos de que faz parte (e os editais deles).
export function ehPesquisadorExterno() {
  return usuarioAtual().cargo === "PESQUISADOR_EXTERNO";
}

// Página que o usuário tentou abrir antes de ser mandado para o login.
const CHAVE_DESTINO = "destinoAposLogin";

// O destino guardado tem dono: o último usuário que entrou nesta aba. Ele só vale
// para essa mesma pessoa (se outra entrar no mesmo navegador, vai para o início).
// Numa aba onde ninguém entrou ainda (link aberto sem login), vale para quem entrar.
const CHAVE_ULTIMO_USUARIO = "ultimo_usuario";

export function lembrarDestino(caminho) {
  if (!caminho || caminho === "/") return;
  const dono = Number(sessionStorage.getItem(CHAVE_ULTIMO_USUARIO)) || null;
  sessionStorage.setItem(CHAVE_DESTINO, JSON.stringify({ caminho, dono }));
}

export function consumirDestino(padrao = "/editais-abertos") {
  let salvo = null;
  try {
    salvo = JSON.parse(sessionStorage.getItem(CHAVE_DESTINO));
  } catch {
    salvo = null;
  }
  sessionStorage.removeItem(CHAVE_DESTINO);
  const caminho = salvo?.caminho;
  // só caminhos internos (evita redirecionar para fora do sistema)
  if (typeof caminho !== "string" || !caminho.startsWith("/") || caminho.startsWith("//")) return padrao;
  if (salvo.dono != null && salvo.dono !== usuarioAtual()?.id) return padrao;
  return caminho;
}

export function obterToken() {
  return localStorage.getItem(CHAVE_TOKEN);
}

export function salvarSessao({ token, ...usuario }) {
  if (token) localStorage.setItem(CHAVE_TOKEN, token);
  if (usuario.id != null) sessionStorage.setItem(CHAVE_ULTIMO_USUARIO, String(usuario.id));
  localStorage.setItem(CHAVE_USUARIO, JSON.stringify(usuario));
}

export function limparSessao() {
  localStorage.removeItem(CHAVE_TOKEN);
  localStorage.removeItem(CHAVE_USUARIO);
}

export async function sair() {
  try {
    if (obterToken()) await apiFetch("/logout", { method: "POST" });
  } catch {
    // mesmo se a API não responder, a sessão local é descartada
  } finally {
    limparSessao();
  }
}

/** Atualiza os dados do usuário (cargo, nome...) com o que está no servidor. */
export async function sincronizarSessao() {
  if (!obterToken()) return null;
  const usuario = await apiFetch("/sessao");
  const atual = usuarioAtual();
  localStorage.setItem(CHAVE_USUARIO, JSON.stringify({ ...atual, ...usuario }));
  return usuario;
}

function sessaoExpirada() {
  // Várias requisições em paralelo podem voltar 401: só a primeira trata a
  // expiração (as seguintes já encontram a sessão limpa).
  if (!obterToken()) return;
  limparSessao();
  const { pathname, search } = window.location;
  if (pathname !== "/") {
    lembrarDestino(pathname + search);
    window.location.assign("/");
  }
}

// --- Requisições ----------------------------------------------------------------

function montarCabecalhos(options) {
  const headers = new Headers(options.headers || {});
  // FormData define o próprio Content-Type (com o boundary do multipart)
  if (options.body !== undefined && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const token = obterToken();
  if (token && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);
  return headers;
}

async function lerErro(res) {
  const err = await res.json().catch(() => ({ detail: res.statusText }));
  console.error("Erro da API:", err);
  const mensagem = Array.isArray(err.detail)
    ? err.detail.map((e) => `${e.loc?.join(".")}: ${e.msg}`).join(" | ")
    : err.detail || "Erro na requisição";
  return new Error(mensagem);
}

async function requisicao(path, options = {}) {
  const res = await fetch(API_URL + path, { ...options, headers: montarCabecalhos(options) });
  if (res.status === 401 && path !== "/login") {
    sessaoExpirada();
  }
  if (!res.ok) throw await lerErro(res);
  return res;
}

export async function apiFetch(path, options = {}) {
  const res = await requisicao(path, options);
  return res.json();
}

/**
 * Baixa um arquivo protegido. Links <a href> não enviam o token, então o
 * arquivo é buscado com fetch e entregue ao navegador como download.
 */
export async function baixarArquivo(path, nomeArquivo) {
  const res = await requisicao(path);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nomeArquivo || "arquivo";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
