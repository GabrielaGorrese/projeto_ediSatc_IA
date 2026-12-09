// Etiqueta de área/categoria de um edital.
export default function CategoriaTag({ children }) {
  return (
    <span className="inline-block rounded bg-primaria/12 px-2 py-[3px] text-[11.5px] font-semibold leading-tight text-primaria-escura">
      {children}
    </span>
  );
}
