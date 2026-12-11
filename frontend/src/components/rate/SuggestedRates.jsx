import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import Notice from '../Notice.jsx';
import { settingsApi } from '../../api/endpoints.js';
import { useRate } from '../../context/RateContext.jsx';
import { fmtRate } from '../../utils/format.js';

// Botón "Usar BCV" con la tasa oficial de DolarApi (GET /rate/suggested).
// Solo se ofrece la BCV: la feria trabaja con la tasa oficial del día (no la paralela).
// Sin internet en el servidor (502) no se muestra nada: queda solo la tasa manual.
const ALLOWED_SOURCES = ['BCV'];
export default function SuggestedRates({ onSaved }) {
  const { updateRateFromSource } = useRate();
  const [rates, setRates] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    settingsApi
      .suggestedRates()
      .then(({ rates: list }) => alive && setRates(list.filter((r) => ALLOWED_SOURCES.includes(r.source))))
      .catch(() => alive && setRates([]));
    return () => {
      alive = false;
    };
  }, []);

  if (!rates?.length) return null;

  async function use(source) {
    setBusy(source);
    setError('');
    try {
      const data = await updateRateFromSource(source);
      onSaved?.(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-muted">O usa la tasa oficial</p>
      <div className="flex flex-wrap gap-2">
        {rates.map((r) => (
          <button
            key={r.source}
            type="button"
            className="btn btn-ghost"
            disabled={Boolean(busy)}
            onClick={() => use(r.source)}
          >
            {busy === r.source ? <LoaderCircle size={16} className="animate-spin" /> : null}
            Usar {r.label}: <span className="font-display tabular-nums">{fmtRate(r.rate_bs_per_usd)}</span>
          </button>
        ))}
      </div>
      {error && <Notice type="danger" className="mt-3">{error}</Notice>}
    </div>
  );
}
