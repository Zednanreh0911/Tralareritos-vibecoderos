import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import Notice from '../Notice.jsx';
import { NetworkError } from '../../api/client.js';
import { useRate } from '../../context/RateContext.jsx';
import { fmtBs, parseRate, usdToBs } from '../../utils/money.js';

const PREVIEW_USD = [100, 500, 1000, 2000]; // $1, $5, $10, $20

// Ingresar la tasa del día a mano (PUT /api/settings/rate). Acepta coma o punto.
export default function RateForm({ onSaved, idPrefix = 'rate' }) {
  const { updateRate } = useRate();
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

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
    setError('');
    try {
      const data = await updateRate(normalized);
      setValue('');
      onSaved?.(data);
    } catch (err) {
      setError(err instanceof NetworkError ? 'Sin conexión con el servidor: la tasa no se guardó.' : err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <label htmlFor={`${idPrefix}-input`} className="label">Nueva tasa (Bs por cada $)</label>
      <div className="flex gap-3">
        <input
          id={`${idPrefix}-input`}
          inputMode="decimal"
          className="input font-display text-xl tabular-nums"
          placeholder="Ej. 939,32"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={value !== '' && !valid}
          data-autofocus
        />
        <button type="submit" className="btn btn-primary shrink-0" disabled={!valid || saving}>
          {saving ? <LoaderCircle size={18} className="animate-spin" /> : 'Guardar tasa'}
        </button>
      </div>
      {value !== '' && !valid && (
        <p className="mt-2 text-sm font-medium text-danger">Escribe un número mayor a 0, con hasta 4 decimales.</p>
      )}

      {valid && (
        <div className="mt-4">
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

      {error && <Notice type="danger" className="mt-4">{error}</Notice>}
    </form>
  );
}
