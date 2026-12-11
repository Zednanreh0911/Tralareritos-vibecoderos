import { useState } from 'react';
import { Coins } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import Notice from '../../components/Notice.jsx';
import RateForm from '../../components/rate/RateForm.jsx';
import SuggestedRates from '../../components/rate/SuggestedRates.jsx';
import { useRate } from '../../context/RateContext.jsx';
import { fmtRate } from '../../utils/format.js';

const SOURCE_LABEL = { MANUAL: 'cargada a mano', BCV: 'BCV', PARALELO: 'paralelo' };

export default function RateConfigPage() {
  const { rate, updatedAt, isToday, source } = useRate();
  const [saved, setSaved] = useState(null);

  const onSaved = (data) => setSaved(`Tasa actualizada: 1 $ = ${fmtRate(data.rate_bs_per_usd)} Bs`);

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
              {source && SOURCE_LABEL[source] && <> · {SOURCE_LABEL[source]}</>}
            </p>
          )}
          {!isToday && (
            <p className="mt-3 inline-block rounded-brand-sm bg-warn-bg px-2 py-1 text-sm font-bold text-warn">
              No es la tasa de hoy: actualízala.
            </p>
          )}
        </div>

        <div className="card grid gap-5 p-6">
          <RateForm onSaved={onSaved} />
          <SuggestedRates onSaved={onSaved} />
          {saved && <Notice type="ok">{saved}</Notice>}
        </div>
      </div>
    </>
  );
}
