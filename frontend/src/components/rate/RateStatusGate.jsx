import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { LoaderCircle, RefreshCw } from 'lucide-react';
import Modal from '../Modal.jsx';
import Notice from '../Notice.jsx';
import RateForm from './RateForm.jsx';
import SuggestedRates from './SuggestedRates.jsx';
import { settingsApi } from '../../api/endpoints.js';
import { useRate } from '../../context/RateContext.jsx';
import { fmtRate } from '../../utils/format.js';

// Al entrar el organizador se consulta GET /rate/status. Si no hay tasa de hoy
// (DolarApi caído o día nuevo), se abre este aviso para cargarla a mano.
// Ver docs/plan-respaldo-tasas.md §4.
export default function RateStatusGate() {
  const { refresh } = useRate();
  const [status, setStatus] = useState(null);
  const [open, setOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    let alive = true;
    settingsApi
      .rateStatus()
      .then((s) => {
        if (!alive) return;
        setStatus(s);
        setOpen(s.requires_manual_rate);
      })
      .catch(() => {
        /* sin conexión: no se puede saber; el POS usa la última tasa guardada */
      });
    return () => {
      alive = false;
    };
  }, []);

  async function retry() {
    setRetrying(true);
    try {
      const s = await settingsApi.rateStatus({ retry: true });
      setStatus(s);
      if (!s.requires_manual_rate) {
        await refresh();
        setOpen(false);
      }
    } catch {
      /* se mantiene el aviso */
    } finally {
      setRetrying(false);
    }
  }

  const done = () => setOpen(false);
  const last = status?.last_known_rate;

  return (
    <>
      <Outlet />
      <Modal open={open} onClose={done} title="Falta la tasa de hoy">
        <div className="grid gap-4">
          <Notice type="warn">{status?.message ?? 'Ingresa la tasa del día para poder cobrar.'}</Notice>
          {last && (
            <p className="text-sm text-muted">
              Última tasa conocida: <span className="font-display text-ink tabular-nums">{fmtRate(last.rate_bs_per_usd)} Bs/$</span>
              {last.rate_date && <> del {last.rate_date.split('-').reverse().join('/')}</>}
            </p>
          )}
          <RateForm idPrefix="gate-rate" onSaved={done} />
          <SuggestedRates onSaved={done} />
          <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-between">
            <button type="button" className="btn btn-ghost" onClick={done}>Más tarde</button>
            <button type="button" className="btn btn-ghost" onClick={retry} disabled={retrying}>
              {retrying ? <LoaderCircle size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              Reintentar BCV
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
