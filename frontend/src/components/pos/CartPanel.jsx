import { Minus, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { fmtBs, fmtUsd } from '../../utils/money.js';

export default function CartPanel({ lines, totals, canCharge, onInc, onDec, onRemove, onClear, onCharge }) {
  const count = lines.reduce((a, l) => a + l.quantity, 0);

  return (
    <section className="card flex flex-col" aria-labelledby="cart-title">
      <div className="flex items-center justify-between border-b-2 border-ink px-4 py-3">
        <h2 id="cart-title" className="flex items-center gap-2 text-lg">
          <ShoppingCart size={20} aria-hidden="true" /> Carrito
          {count > 0 && <span className="font-sans text-sm font-semibold normal-case text-muted">({count})</span>}
        </h2>
        {lines.length > 0 && (
          <button type="button" onClick={onClear} className="text-sm font-semibold text-muted hover:text-danger cursor-pointer">
            Vaciar
          </button>
        )}
      </div>

      {lines.length === 0 ? (
        <p className="px-4 py-10 text-center text-muted">Toca un producto para agregarlo.</p>
      ) : (
        <ul className="max-h-[45dvh] divide-y divide-line overflow-y-auto lg:max-h-[calc(100dvh-24rem)]">
          {lines.map(({ product, quantity }) => (
            <li key={product.id} className="anim-slide-in flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{product.name}</p>
                <p className="text-xs text-muted tabular-nums">{fmtUsd(product.price_usd_cents)} c/u</p>
              </div>
              <div className="flex items-center rounded-brand-sm border-2 border-ink">
                <button
                  type="button"
                  onClick={() => (quantity === 1 ? onRemove(product.id) : onDec(product.id))}
                  className="grid h-8 w-8 place-items-center hover:bg-paper cursor-pointer"
                  aria-label={quantity === 1 ? `Quitar ${product.name}` : `Restar uno de ${product.name}`}
                >
                  {quantity === 1 ? <Trash2 size={15} /> : <Minus size={15} />}
                </button>
                <span key={quantity} className="anim-bump w-8 text-center font-display tabular-nums" aria-live="polite">{quantity}</span>
                <button
                  type="button"
                  onClick={() => onInc(product.id)}
                  disabled={quantity >= product.stock}
                  className="grid h-8 w-8 place-items-center hover:bg-paper disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                  aria-label={`Sumar uno de ${product.name}`}
                >
                  <Plus size={15} />
                </button>
              </div>
              <p className="w-16 text-right font-display text-sm tabular-nums">{fmtUsd(product.price_usd_cents * quantity)}</p>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto border-t-2 border-ink px-4 py-4">
        <div className="flex items-end justify-between">
          <span className="text-sm font-semibold text-muted">Total</span>
          <span key={totals.total_usd_cents} className="anim-bump origin-right font-display text-3xl tabular-nums">{fmtUsd(totals.total_usd_cents)}</span>
        </div>
        <p className="text-right text-muted tabular-nums">{totals.total_bs_cents != null ? fmtBs(totals.total_bs_cents) : '—'}</p>
        <button
          type="button"
          className="btn btn-primary btn-shine mt-3 w-full py-3.5 text-lg"
          onClick={onCharge}
          disabled={!canCharge}
        >
          Cobrar
        </button>
      </div>
    </section>
  );
}
