import { CloudOff, LoaderCircle, RefreshCw, TriangleAlert, Wifi } from 'lucide-react';
import { useNetwork } from '../../context/NetworkContext.jsx';

// En la barra: conexión, ventas por enviar y conflictos. Abre el panel de sincronización.
export default function ConnectionBadge() {
  const { online, enabled, pending, conflicts, syncing, openPanel } = useNetwork();
  if (!enabled) return null;

  let cls = 'border-navy-800 bg-navy-900 text-sky-soft';
  let icon = <Wifi size={16} className="text-ok-bg" aria-hidden="true" />;
  let text = 'En línea';
  if (!online) {
    cls = 'border-helmet bg-helmet text-ink';
    icon = <CloudOff size={16} aria-hidden="true" />;
    text = 'Sin conexión';
  }
  if (syncing) icon = <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />;

  return (
    <button
      type="button"
      onClick={openPanel}
      className={`flex shrink-0 items-center gap-1 rounded-brand-md border-2 px-1.5 py-1.5 sm:gap-1.5 sm:px-2.5 text-xs font-bold cursor-pointer ${cls}`}
      aria-label={`${text}. ${pending} ventas por enviar, ${conflicts} con conflicto. Ver sincronización`}
      title="Ventas sin conexión"
    >
      {icon}
      <span className="hidden sm:inline">{text}</span>
      {/* Teléfono: un solo contador (rojo si hay conflictos) para que la barra quepa */}
      {pending + conflicts > 0 && (
        <span
          className={`flex items-center gap-0.5 rounded-full px-1.5 py-0.5 tabular-nums sm:hidden ${
            conflicts ? 'bg-danger text-white' : 'bg-white text-ink'
          }`}
        >
          {conflicts ? <TriangleAlert size={12} aria-hidden="true" /> : <RefreshCw size={12} aria-hidden="true" />}
          {pending + conflicts}
        </span>
      )}
      {pending > 0 && (
        <span className="hidden items-center gap-1 rounded-full bg-white px-1.5 py-0.5 text-ink tabular-nums sm:flex">
          <RefreshCw size={12} aria-hidden="true" /> {pending}
        </span>
      )}
      {conflicts > 0 && (
        <span className="hidden items-center gap-1 rounded-full bg-danger px-1.5 py-0.5 text-white tabular-nums sm:flex">
          <TriangleAlert size={12} aria-hidden="true" /> {conflicts}
        </span>
      )}
    </button>
  );
}
