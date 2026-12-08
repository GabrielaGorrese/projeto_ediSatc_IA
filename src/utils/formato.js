export function formatarTamanho(bytes) {
  if (bytes == null || bytes === "") return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** "1234,5" -> 1234.5 (null se vazio ou inválido). */
export function valorParaNumero(v) {
  if (!v) return null;
  const numero = parseFloat(String(v).replace(",", "."));
  return Number.isNaN(numero) ? null : numero;
}

/** 1234.5 -> "1234,5" (para preencher o campo de valor). */
export function numeroParaValor(n) {
  return n == null || n === "" ? "" : String(n).replace(".", ",");
}

/** Mantém só dígitos e uma vírgula, com até 2 casas decimais. */
export function mascaraValor(texto) {
  let v = texto.replace(/[^0-9,]/g, "");
  const partes = v.split(",");
  if (partes.length > 2) v = partes[0] + "," + partes.slice(1).join("");
  const [inteiro, decimal] = v.split(",");
  if (decimal !== undefined && decimal.length > 2) v = inteiro + "," + decimal.slice(0, 2);
  return v;
}
