import { CloudOff } from 'lucide-react';
import { useNetwork } from '../../context/NetworkContext.jsx';

// Franja bajo la barra mientras no hay conexión con el servidor
export default function OfflineBanner() {
  const { online, enabled, pending, openPanel } = useNetwork();
  if (online) return null;
  return (
    <div role="status" className="anim-fade bg-helmet text-ink">
      <div className="hazard-tape h-1.5" aria-hidden="true" />
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm font-semibold">
        <CloudOff size={18} aria-hidden="true" />
        <span className="font-display uppercase">Modo sin conexión</span>
        <span className="font-medium">
          {enabled
            ? 'Puedes seguir vendiendo: las ventas se guardan en este equipo y se envían solas al volver el internet.'
            : 'No hay conexión con el servidor.'}
        </span>
        {enabled && pending > 0 && (
          <button type="button" onClick={openPanel} className="ml-auto underline cursor-pointer">
            {pending} {pending === 1 ? 'venta por enviar' : 'ventas por enviar'}
          </button>
        )}
      </div>
    </div>
  );
}
