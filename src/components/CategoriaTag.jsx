// Etiqueta de área/categoria de um edital.
export default function CategoriaTag({ children }) {
  return (
    <span className="inline-block rounded border border-primaria-clara bg-primaria-suave/25 px-3 py-1 text-xs font-bold tracking-wide text-primaria">
      {children}
    </span>
  );
}
