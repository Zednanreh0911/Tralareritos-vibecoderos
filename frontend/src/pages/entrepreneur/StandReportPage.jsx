import { useCallback, useEffect, useRef, useState } from 'react';
import { LoaderCircle, Receipt, RefreshCw, TriangleAlert } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import Notice from '../../components/Notice.jsx';
import { NetworkError } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { getStandDayReport } from '../../services/reports.js';
import { fmtRate, fmtTime, todayCaracas } from '../../utils/format.js';
import { fmtBs, fmtUsd } from '../../utils/money.js';
import { METHODS, METHOD_ORDER } from '../../utils/paymentMethods.js';

const fmtCents = (cents, currency) => (currency === 'USD' ? fmtUsd(cents) : fmtBs(cents));

const STATUS_LABEL = {
  CONFLICT_STOCK: 'Conflicto de stock',
  CONFLICT_PAYMENT: 'Conflicto de pago',
  REJECTED: 'Rechazada',
};

function fmtLongDate(date) {
  // Mediodía para que la zona horaria del equipo no cambie el día
  return new Date(`${date}T12:00:00`).toLocaleDateString('es-VE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default function StandReportPage() {
  const { user } = useAuth();
  const today = todayCaracas();
  const [date, setDate] = useState(today);
  const [data, setData] = useState(null); // { report, sales }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const lastRequest = useRef(0);

  const load = useCallback(async () => {
    const id = ++lastRequest.current;
    setLoading(true);
    setError(null);
    try {
      const result = await getStandDayReport({ date, stand: { id: user.stand_id, name: user.stand_name } });
      if (id === lastRequest.current) setData(result);
    } catch (err) {
      if (id === lastRequest.current) setError(err);
    } finally {
      if (id === lastRequest.current) setLoading(false);
    }
  }, [date, user.stand_id, user.stand_name]);

  useEffect(() => {
    load();
  }, [load]);

  const report = data?.report;
  const sales = data?.sales ?? [];

  return (
    <>
      <PageHeader title="Mi reporte del día" subtitle={`${user.stand_name} · ${fmtLongDate(date)}`}>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <span className="sr-only sm:not-sr-only">Fecha</span>
          <input
            type="date"
            className="input w-auto py-2"
            value={date}
            max={today}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </label>
        <button type="button" className="btn btn-ghost" onClick={load} disabled={loading} aria-label="Actualizar">
          <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          <span className="hidden sm:inline">Actualizar</span>
        </button>
      </PageHeader>

      {error ? (
        <Notice
          type={error instanceof NetworkError ? 'offline' : 'danger'}
          title="No se pudo cargar el reporte"
          action={
            <button type="button" className="btn btn-ghost px-3 py-1 text-sm" onClick={load}>
              <RefreshCw size={14} /> Reintentar
            </button>
          }
        >
          {error.message}
        </Notice>
      ) : !report ? (
        <div className="card grid place-items-center py-16 text-muted">
          <LoaderCircle className="animate-spin" />
        </div>
      ) : (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'} aria-busy={loading}>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Ventas" value={report.sales_count} />
            <Stat label="Total en dólares" value={fmtUsd(report.total_usd_cents)} />
            <Stat label="Total en bolívares" value={fmtBs(report.total_bs_cents)} small />
            <Stat
              label="Ventas con conflicto"
              value={report.conflicts_count}
              tone={report.conflicts_count ? 'warn' : undefined}
            />
          </div>

          {report.conflicts_count > 0 && (
            <Notice type="warn" className="mb-6">
              {report.conflicts_count === 1 ? 'Hay 1 venta con conflicto' : `Hay ${report.conflicts_count} ventas con conflicto`}:
              no descontó stock y no suma en los totales. Revísala abajo.
            </Notice>
          )}

          <section className="mb-6" aria-labelledby="cierre-caja">
            <h2 id="cierre-caja" className="mb-1 text-xl">Cierre de caja</h2>
            <p className="mb-3 text-sm text-muted">Lo que debería haber de cada tipo: lo recibido menos el vuelto entregado.</p>
            <div className="grid gap-3 md:grid-cols-3">
              {METHOD_ORDER.map((m) => (
                <MethodCard key={m} method={m} totals={report.by_method[m]} />
              ))}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
            <section aria-labelledby="ventas-dia">
              <h2 id="ventas-dia" className="mb-3 text-xl">Ventas del día</h2>
              {sales.length === 0 ? (
                <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
                  <Receipt size={36} className="text-mascot" aria-hidden="true" />
                  <p className="font-display text-lg uppercase">
                    {date === today ? 'Todavía no hay ventas hoy' : 'No hubo ventas ese día'}
                  </p>
                </div>
              ) : (
                <ul className="card divide-y divide-line overflow-hidden">
                  {sales.map((s) => (
                    <SaleRow key={s.id} sale={s} />
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="mas-vendidos">
              <h2 id="mas-vendidos" className="mb-3 text-xl">Más vendidos</h2>
              {report.top_products.length === 0 ? (
                <p className="card px-4 py-6 text-center text-sm text-muted">Sin productos vendidos.</p>
              ) : (
                <ol className="card divide-y divide-line">
                  {report.top_products.map((p, i) => (
                    <li key={p.product_id} className="flex items-center gap-3 px-4 py-3">
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-navy-900 font-display text-sm text-white">
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{p.name}</span>
                        <span className="text-sm text-muted tabular-nums">{fmtUsd(p.total_usd_cents)}</span>
                      </span>
                      <span className="font-display text-lg tabular-nums">×{p.quantity}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </div>
      )}
    </>
  );
}

function Stat({ label, value, tone, small }) {
  const color = tone === 'warn' ? 'text-warn' : 'text-ink';
  return (
    <div className="card px-4 py-3">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className={`font-display tabular-nums ${small ? 'whitespace-nowrap text-lg sm:text-2xl' : 'text-3xl'} ${color}`}>{value}</p>
    </div>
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

function SaleRow({ sale }) {
  const conflict = sale.status !== 'COMPLETED';
  const ins = sale.payments.filter((p) => p.direction === 'IN');
  const changes = sale.payments.filter((p) => p.direction === 'CHANGE');
  return (
    <li className={`flex flex-wrap gap-x-4 gap-y-2 px-4 py-3 ${conflict ? 'bg-warn-bg/60' : ''}`}>
      <div className="w-24 shrink-0 whitespace-nowrap">
        <p className="font-display tabular-nums">{fmtTime(sale.sold_at)}</p>
        <p className="text-xs text-muted">Tasa {fmtRate(sale.rate_applied)}</p>
      </div>

      <div className="min-w-0 flex-1 basis-48">
        {conflict && (
          <p className="mb-1 flex items-center gap-1 text-xs font-bold uppercase text-warn">
            <TriangleAlert size={14} aria-hidden="true" />
            {STATUS_LABEL[sale.status] ?? sale.status}
            {sale.conflict_reason && <span className="font-medium normal-case">· {sale.conflict_reason}</span>}
          </p>
        )}
        <p className="font-semibold">
          {sale.items.map((it) => `${it.quantity}× ${it.product_name_snapshot}`).join(', ')}
        </p>
        <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
          {ins.map((p, i) => (
            <PaymentChip key={`in-${i}`} payment={p} />
          ))}
          {changes.map((p, i) => (
            <PaymentChip key={`ch-${i}`} payment={p} change />
          ))}
        </div>
      </div>

      <div className={`text-right tabular-nums ${conflict ? 'text-muted line-through' : ''}`}>
        <p className="font-display text-lg">{fmtUsd(sale.total_usd_cents)}</p>
        <p className="text-sm text-muted">{fmtBs(sale.total_bs_cents)}</p>
      </div>
    </li>
  );
}

function PaymentChip({ payment, change }) {
  const { chip, cls } = METHODS[payment.method] ?? { chip: payment.method, cls: 'bg-paper' };
  return (
    <span className={`rounded-brand-sm px-2 py-0.5 font-semibold ${change ? 'bg-paper text-muted' : cls}`}>
      {change ? 'Vuelto ' : ''}
      {chip} {fmtCents(payment.amount_cents, payment.currency)}
      {payment.reference_code && <span className="font-normal"> · #{payment.reference_code}</span>}
    </span>
  );
}
