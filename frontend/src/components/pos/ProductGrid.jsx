import { fmtBs, fmtUsd, usdToBs } from '../../utils/money.js';
import StockBadge from '../StockBadge.jsx';

// Color de la inicial: siempre de la paleta oficial (sobre naranja, texto tinta)
const SWATCHES = [
  'bg-helmet text-ink',
  'bg-sky text-ink',
  'bg-cream text-ink',
  'bg-navy-800 text-white',
  'bg-mascot text-white',
];
function swatch(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SWATCHES[h % SWATCHES.length];
}

export default function ProductGrid({ products, cartQty, rateE4, onAdd }) {
  return (
    <ul className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {products.map((p) => {
        const inCart = cartQty.get(p.id) ?? 0;
        const soldOut = p.stock <= 0;
        const maxed = !soldOut && inCart >= p.stock;
        const disabled = soldOut || maxed;
        return (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => onAdd(p)}
              disabled={disabled}
              className={`group relative flex h-full w-full flex-col rounded-brand-md border-2 border-ink bg-white p-3 text-left shadow-hard-sm transition-[transform,box-shadow] duration-100 ${
                disabled
                  ? 'cursor-not-allowed opacity-55'
                  : 'cursor-pointer hover:-translate-x-px hover:-translate-y-px hover:shadow-hard active:translate-x-0.5 active:translate-y-0.5 active:shadow-none'
              }`}
              aria-label={`${p.name}, ${fmtUsd(p.price_usd_cents)}${soldOut ? ', agotado' : ''}${inCart ? `, ${inCart} en el carrito` : ''}`}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`grid h-11 w-11 shrink-0 place-items-center rounded-brand-sm border-2 border-ink font-display text-lg transition-transform duration-200 ${disabled ? '' : 'group-hover:-rotate-6 group-hover:scale-110'} ${swatch(p.name)}`}
                  aria-hidden="true"
                >
                  {p.name.trim().charAt(0).toUpperCase()}
                </span>
                {inCart > 0 && (
                  <span
                    key={inCart}
                    className="anim-bump grid h-7 min-w-7 place-items-center rounded-full border-2 border-ink bg-navy-900 px-1.5 font-display text-sm text-white tabular-nums">
                    {inCart}
                  </span>
                )}
              </div>
              <p className="mt-2 line-clamp-2 min-h-[2.5rem] font-semibold leading-tight">{p.name}</p>
              <p className="mt-1 font-display text-xl tabular-nums">{fmtUsd(p.price_usd_cents)}</p>
              {rateE4 && <p className="text-xs text-muted tabular-nums">{fmtBs(usdToBs(p.price_usd_cents, rateE4))}</p>}
              <div className="mt-2">
                {maxed ? (
                  <span className="text-xs font-bold text-warn">Todo el stock está en el carrito</span>
                ) : (
                  <StockBadge stock={p.stock - inCart} />
                )}
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
