export const API_URL = "https://fluffy-space-journey-v9vp6q56qqq2p5jv-8000.app.github.dev";

export async function apiFetch(path, options = {}) {
  const res = await fetch(API_URL + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    console.error("Erro da API:", err);
    const mensagem = Array.isArray(err.detail)
        ? err.detail.map((e) => `${e.loc?.join(".")}: ${e.msg}`).join(" | ")
        : err.detail || "Erro na requisição";
    throw new Error(mensagem);
  }
  return res.json();
}