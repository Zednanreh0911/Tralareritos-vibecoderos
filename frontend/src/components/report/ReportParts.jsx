// Piezas comunes de los reportes del día (stand y general).
import { RefreshCw } from 'lucide-react';
import { fmtCents } from '../../utils/format.js';
import { METHODS, METHOD_ORDER } from '../../utils/paymentMethods.js';

export function Stat({ label, value, tone, small }) {
  const color = tone === 'warn' ? 'text-warn' : 'text-ink';
  return (
    <div className="card px-4 py-3 transition-[transform,box-shadow] duration-150 hover:-translate-x-px hover:-translate-y-0.5 hover:shadow-hard-lg">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className={`font-display tabular-nums ${small ? 'whitespace-nowrap text-lg sm:text-2xl' : 'text-3xl'} ${color}`}>{value}</p>
    </div>
  );
}

export function DatePickerControls({ date, max, onDate, onReload, loading }) {
  return (
    <>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <span className="sr-only sm:not-sr-only">Fecha</span>
        <input
          type="date"
          className="input w-auto py-2"
          value={date}
          max={max}
          onChange={(e) => e.target.value && onDate(e.target.value)}
        />
      </label>
      <button type="button" className="btn btn-ghost" onClick={onReload} disabled={loading} aria-label="Actualizar">
        <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
        <span className="hidden sm:inline">Actualizar</span>
      </button>
    </>
  );
}

// Cierre de caja: por método, recibido − vuelto en la moneda del método
export function CashClosing({ byMethod, title = 'Cierre de caja', hint = 'Lo que debería haber de cada tipo: lo recibido menos el vuelto entregado.' }) {
  return (
    <section className="mb-6" aria-labelledby="cierre-caja">
      <h2 id="cierre-caja" className="mb-1 text-xl">{title}</h2>
      <p className="mb-3 text-sm text-muted">{hint}</p>
      <div className="stagger grid gap-3 md:grid-cols-3">
        {METHOD_ORDER.map((m) => (
          <MethodCard key={m} method={m} totals={byMethod[m]} />
        ))}
      </div>
    </section>
  );
}

function MethodCard({ method, totals }) {
  const { label, icon: Icon, cls } = METHODS[method];
  const { currency, in_cents, change_cents, net_cents } = totals;
  return (
    <div className="card px-4 py-3">
      <p className="flex items-center gap-2 text-sm font-bold">
        <span className={`grid size-7 place-items-center rounded-brand-sm ${cls}`}>
          <Icon size={16} aria-hidden="true" />
        </span>
        {label}
      </p>
      <p className="mt-2 font-display text-2xl tabular-nums">{fmtCents(net_cents, currency)}</p>
      <dl className="mt-1 grid grid-cols-2 gap-x-2 text-sm text-muted tabular-nums">
        <dt>Recibido</dt>
        <dd className="text-right">{fmtCents(in_cents, currency)}</dd>
        <dt>Vuelto</dt>
        <dd className="text-right">{change_cents ? `−${fmtCents(change_cents, currency)}` : fmtCents(0, currency)}</dd>
      </dl>
    </div>
  );
}
