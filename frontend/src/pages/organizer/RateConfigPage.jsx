import { useState } from 'react';
import { CircleCheck, Coins, LoaderCircle, TriangleAlert } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import { useRate } from '../../context/RateContext.jsx';
import { fmtRate } from '../../utils/format.js';
import { fmtBs, parseRate, usdToBs } from '../../utils/money.js';

const PREVIEW_USD = [100, 500, 1000, 2000]; // $1, $5, $10, $20

export default function RateConfigPage() {
  const { rate, updatedAt, updateRate } = useRate();
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null); // { type: 'ok' | 'error', text }

  // Acepta coma o punto como separador decimal
  const normalized = value.trim().replace(',', '.');
  let previewE4 = null;
  try {
    previewE4 = normalized ? parseRate(normalized) : null;
  } catch {
    previewE4 = null;
  }
  const valid = previewE4 !== null && previewE4 > 0;

  async function onSubmit(e) {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    setMsg(null);
    try {
      const data = await updateRate(normalized);
      setMsg({ type: 'ok', text: `Tasa actualizada: 1 $ = ${fmtRate(data.rate_bs_per_usd)} Bs` });
      setValue('');
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Tasa del día"
        subtitle="Todos los stands cobran con esta tasa. Cada venta guarda la tasa con la que se hizo."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card navy-panel p-6 text-white">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Coins size={18} className="text-helmet" aria-hidden="true" /> Tasa vigente
          </p>
          <p className="mt-2 font-display text-5xl text-helmet tabular-nums sm:text-6xl">
            {fmtRate(rate)} <span className="text-2xl text-white">Bs/$</span>
          </p>
          {updatedAt && (
            <p className="mt-2 text-sm text-sky-soft">
              Actualizada {new Date(updatedAt).toLocaleString('es-VE', { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          )}
        </div>

        <form onSubmit={onSubmit} className="card p-6">
          <label htmlFor="rate" className="label">Nueva tasa (Bs por cada $)</label>
          <div className="flex gap-3">
            <input
              id="rate"
              inputMode="decimal"
              className="input font-display text-xl tabular-nums"
              placeholder="Ej. 53,10"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={value !== '' && !valid}
            />
            <button type="submit" className="btn btn-primary shrink-0" disabled={!valid || saving}>
              {saving ? <LoaderCircle size={18} className="animate-spin" /> : 'Actualizar tasa'}
            </button>
          </div>
          {value !== '' && !valid && (
            <p className="mt-2 text-sm font-medium text-danger">Escribe un número mayor a 0, con hasta 4 decimales.</p>
          )}

          {valid && (
            <div className="mt-5">
              <p className="mb-2 text-sm font-semibold text-muted">Vista previa</p>
              <ul className="grid grid-cols-2 gap-2">
                {PREVIEW_USD.map((c) => (
                  <li key={c} className="flex justify-between rounded-brand-sm border border-line bg-paper px-3 py-2 text-sm tabular-nums">
                    <span className="font-semibold">${c / 100}</span>
                    <span>{fmtBs(usdToBs(c, previewE4))}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {msg && (
            <p
              role="status"
              className={`mt-5 flex items-center gap-2 rounded-brand-md border-2 px-3 py-2.5 text-sm font-semibold ${
                msg.type === 'ok' ? 'border-ok bg-ok-bg text-ok' : 'border-danger bg-danger-bg text-danger'
              }`}
            >
              {msg.type === 'ok' ? <CircleCheck size={18} /> : <TriangleAlert size={18} />}
              {msg.text}
            </p>
          )}
        </form>
      </div>
    </>
  );
}
