import { Link } from 'react-router-dom';
import { Coins, LoaderCircle, RefreshCw, Store } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import Notice from '../../components/Notice.jsx';
import { CashClosing, DatePickerControls, Stat } from '../../components/report/ReportParts.jsx';
import { NetworkError } from '../../api/client.js';
import { useRate } from '../../context/RateContext.jsx';
import { useDayReport } from '../../hooks/useDayReport.js';
import { getGeneralDayReport } from '../../services/reports.js';
import { fmtCents, fmtLongDate, fmtRate } from '../../utils/format.js';
import { fmtBs, fmtUsd } from '../../utils/money.js';
import { METHODS, METHOD_ORDER } from '../../utils/paymentMethods.js';

const fetchGeneral = (date) => getGeneralDayReport({ date });

export default function DashboardPage() {
  const { rate, isToday } = useRate();
  const { today, date, setDate, data, loading, error, load } = useDayReport(fetchGeneral);
  const report = data?.report;

  const stands = report
    ? [...report.stands].sort((a, b) => b.total_usd_cents - a.total_usd_cents || a.stand_name.localeCompare(b.stand_name))
    : [];

  return (
    <>
      <PageHeader title="Resumen de la feria" subtitle={`Todos los stands · ${fmtLongDate(date)}`}>
        <DatePickerControls date={date} max={today} onDate={setDate} onReload={load} loading={loading} />
      </PageHeader>

      <Link
        to="/organizer/rate"
        className={`card mb-6 flex items-center gap-3 px-4 py-3 hover:bg-paper ${isToday ? '' : 'border-warn'}`}
      >
        <Coins size={20} className={isToday ? 'text-helmet' : 'text-warn'} aria-hidden="true" />
        <span className="flex-1 text-sm">
          <span className="font-semibold">Tasa vigente: </span>
          <span className="font-display tabular-nums">1 $ = {fmtRate(rate)} Bs</span>
          {!isToday && <span className="ml-2 font-semibold text-warn">· no es la de hoy</span>}
        </span>
        <span className="text-sm font-semibold text-mascot-deep">Cambiar</span>
      </Link>

      {error ? (
        <Notice
          type={error instanceof NetworkError ? 'offline' : 'danger'}
          title="No se pudo cargar el resumen"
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

          <CashClosing
            byMethod={report.by_method}
            title="Dinero de toda la feria"
            hint="Suma de todos los stands, por tipo: lo recibido menos el vuelto entregado."
          />

          <section aria-labelledby="por-stand">
            <h2 id="por-stand" className="mb-3 text-xl">Por stand</h2>
            {stands.length === 0 ? (
              <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
                <Store size={36} className="text-mascot" aria-hidden="true" />
                <p className="font-display text-lg uppercase">Aún no hay stands</p>
                <Link to="/organizer/stands" className="btn btn-primary">Crear stands</Link>
              </div>
            ) : (
              <div className="card overflow-hidden">
                <table className="hidden w-full text-left md:table">
                  <thead className="border-b-2 border-ink bg-paper text-xs uppercase text-muted">
                    <tr>
                      <th className="px-4 py-3 font-bold">Stand</th>
                      <th className="px-4 py-3 text-right font-bold">Ventas</th>
                      <th className="px-4 py-3 text-right font-bold">Total</th>
                      {METHOD_ORDER.map((m) => (
                        <th key={m} className="px-4 py-3 text-right font-bold">{METHODS[m].chip}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {stands.map((s) => (
                      <tr key={s.stand_id} className={s.sales_count ? '' : 'text-muted'}>
                        <td className="px-4 py-3">
                          <p className="font-semibold">{s.stand_name}</p>
                          {s.conflicts_count > 0 && (
                            <p className="text-xs font-bold text-warn">
                              {s.conflicts_count} con conflicto
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-display tabular-nums">{s.sales_count}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <p className="font-display">{fmtUsd(s.total_usd_cents)}</p>
                          <p className="text-xs text-muted">{fmtBs(s.total_bs_cents)}</p>
                        </td>
                        {METHOD_ORDER.map((m) => (
                          <td key={m} className="px-4 py-3 text-right text-sm tabular-nums">
                            {fmtCents(s.by_method[m].net_cents, s.by_method[m].currency)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>

                <ul className="divide-y divide-line md:hidden">
                  {stands.map((s) => (
                    <li key={s.stand_id} className="px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{s.stand_name}</p>
                          <p className="text-sm text-muted">
                            {s.sales_count} {s.sales_count === 1 ? 'venta' : 'ventas'}
                            {s.conflicts_count > 0 && <span className="font-bold text-warn"> · {s.conflicts_count} con conflicto</span>}
                          </p>
                        </div>
                        <div className="text-right tabular-nums">
                          <p className="font-display">{fmtUsd(s.total_usd_cents)}</p>
                          <p className="text-xs text-muted">{fmtBs(s.total_bs_cents)}</p>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                        {METHOD_ORDER.map((m) => (
                          <span key={m} className={`rounded-brand-sm px-2 py-0.5 font-semibold ${METHODS[m].cls}`}>
                            {METHODS[m].chip} {fmtCents(s.by_method[m].net_cents, s.by_method[m].currency)}
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}
