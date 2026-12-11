// Etiqueta de stock (documento.md F3): verde > 5, amarillo 1–5, rojo agotado.
export function stockLevel(stock) {
  if (stock <= 0) return 'out';
  if (stock <= 5) return 'low';
  return 'ok';
}

const STYLE = {
  ok: 'bg-ok-bg text-ok border-ok',
  low: 'bg-warn-bg text-warn border-warn',
  out: 'bg-danger-bg text-danger border-danger',
};

export default function StockBadge({ stock, compact = false }) {
  const level = stockLevel(stock);
  const text =
    level === 'out' ? 'Agotado' : compact ? `${stock}` : `${stock} ${stock === 1 ? 'disponible' : 'disponibles'}`;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold whitespace-nowrap tabular-nums ${STYLE[level]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {text}
    </span>
  );
}
