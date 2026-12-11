import { useCallback, useEffect } from 'react';
import { LoaderCircle, Receipt, RefreshCw, TriangleAlert } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import Notice from '../../components/Notice.jsx';
import { NetworkError } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNetwork } from '../../context/NetworkContext.jsx';
import { getStandDayReport } from '../../services/reports.js';
import { useDayReport } from '../../hooks/useDayReport.js';
import { onOutboxChange } from '../../offline/outbox.js';
import { fmtCents, fmtLongDate, fmtRate, fmtTime } from '../../utils/format.js';
import { fmtBs, fmtUsd } from '../../utils/money.js';
import { METHODS } from '../../utils/paymentMethods.js';
import { CashClosing, DatePickerControls, Stat } from '../../components/report/ReportParts.jsx';

const STATUS_LABEL = {
  CONFLICT_STOCK: 'Conflicto de stock',
  CONFLICT_PAYMENT: 'Conflicto de pago',
  REJECTED: 'Rechazada',
};

export default function StandReportPage() {
  const { user } = useAuth();
  const { pending, openPanel } = useNetwork();
  const fetcher = useCallback(
    (date) => getStandDayReport({ date, stand: { id: user.stand_id, name: user.stand_name } }),
    [user.stand_id, user.stand_name],
  );
  const { today, date, setDate, data, loading, error, load } = useDayReport(fetcher);
  // Al sincronizar ventas hechas sin conexión, el reporte se actualiza solo
  useEffect(() => onOutboxChange(load), [load]);

  const report = data?.report;
  const sales = data?.sales ?? [];

  return (
    <>
      <PageHeader title="Mi reporte del día" subtitle={`${user.stand_name} · ${fmtLongDate(date)}`}>
        <DatePickerControls date={date} max={today} onDate={setDate} onReload={load} loading={loading} />
      </PageHeader>

      {pending > 0 && (
        <Notice
          type="warn"
          className="mb-4"
          action={
            <button type="button" className="btn btn-ghost px-3 py-1 text-sm" onClick={openPanel}>
              Ver
            </button>
          }
        >
          {pending === 1 ? 'Hay 1 venta hecha sin conexión' : `Hay ${pending} ventas hechas sin conexión`} que todavía no
          llegan al servidor: aparecerán en el reporte al sincronizar.
        </Notice>
      )}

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
          <div className="stagger mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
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

          <CashClosing byMethod={report.by_method} />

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
                <ul className="card stagger divide-y divide-line overflow-hidden">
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
