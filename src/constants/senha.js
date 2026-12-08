// Mesma regra da API (backend/auth.py): validada aqui só para avisar antes de enviar.
export const REGRA_SENHA = "A senha deve ter pelo menos 8 caracteres, com pelo menos uma letra e um número.";

/** Devolve a mensagem de erro, ou "" se a senha atende à regra. */
export function erroSenha(senha) {
  const ok = senha.length >= 8 && senha.length <= 128 && /[A-Za-zÀ-ÿ]/.test(senha) && /\d/.test(senha);
  return ok ? "" : REGRA_SENHA;
}
