import { useEffect, useState } from 'react';
import { CircleCheck, CloudOff, LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react';
import Modal from '../Modal.jsx';
import Notice from '../Notice.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNetwork } from '../../context/NetworkContext.jsx';
import { listOutbox, onOutboxChange, resolveConflict } from '../../offline/outbox.js';
import { fmtTime } from '../../utils/format.js';
import { fmtBs, fmtUsd } from '../../utils/money.js';

const RECENT_SYNCED = 5;

// Ventas hechas sin conexión: pendientes, en conflicto y las últimas enviadas.
export default function SyncPanel() {
  const { user } = useAuth();
  const { online, enabled, pending, syncing, syncNow, lastResult, panelOpen, closePanel } = useNetwork();
  const [entries, setEntries] = useState([]);

  useEffect(() => {
    if (!enabled || !panelOpen) return undefined;
    let alive = true;
    const load = () => listOutbox(user.id).then((list) => alive && setEntries(list));
    load();
    const off = onOutboxChange(load);
    return () => {
      alive = false;
      off();
    };
  }, [enabled, panelOpen, user]);

  if (!enabled) return null;

  const pendingList = entries.filter((e) => e.status === 'PENDING_SYNC');
  const conflictList = entries.filter((e) => e.status === 'CONFLICT');
  const syncedList = entries
    .filter((e) => e.status === 'SYNCED')
    .sort((a, b) => (b.synced_at ?? '').localeCompare(a.synced_at ?? ''))
    .slice(0, RECENT_SYNCED);

  return (
    <Modal open={panelOpen} onClose={closePanel} title="Ventas sin conexión" size="lg">
      <div className="grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm font-semibold">
            {online ? <CircleCheck size={18} className="text-ok" /> : <CloudOff size={18} className="text-warn" />}
            {online ? 'Conectado al servidor' : 'Sin conexión: las ventas se guardan en este equipo'}
          </p>
          <button type="button" className="btn btn-primary" onClick={syncNow} disabled={!online || syncing || pending === 0}>
            {syncing ? <LoaderCircle size={16} className="animate-spin" /> : <RefreshCw size={16} />}
            Sincronizar ahora
          </button>
        </div>

        {lastResult && (lastResult.synced > 0 || lastResult.conflicts > 0) && (
          <Notice type={lastResult.conflicts ? 'warn' : 'ok'}>
            Última sincronización ({fmtTime(lastResult.at)}): {lastResult.synced} enviadas
            {lastResult.conflicts > 0 && `, ${lastResult.conflicts} con conflicto`}.
          </Notice>
        )}

        {conflictList.length > 0 && (
          <section aria-labelledby="sync-conflictos">
            <h3 id="sync-conflictos" className="mb-1 flex items-center gap-2 text-lg text-danger">
              <TriangleAlert size={18} /> Con conflicto ({conflictList.length})
            </h3>
            <p className="mb-2 text-sm text-muted">
              El servidor no pudo registrarlas como ventas normales. No descontaron stock ni suman en el reporte:
              devuelve el dinero o cambia el producto, y márcalas como resueltas.
            </p>
            <ul className="grid gap-2">
              {conflictList.map((e) => (
                <SaleEntry key={e.client_sale_id} entry={e}>
                  <p className="text-sm font-semibold text-danger">{e.conflict_reason}</p>
                  <button
                    type="button"
                    className="btn btn-ghost mt-2 px-3 py-1.5 text-sm"
                    onClick={() => resolveConflict(user.id, e.client_sale_id)}
                  >
                    <CircleCheck size={14} /> Ya lo resolví
                  </button>
                </SaleEntry>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="sync-pendientes">
          <h3 id="sync-pendientes" className="mb-2 text-lg">Por enviar ({pendingList.length})</h3>
          {pendingList.length === 0 ? (
            <p className="rounded-brand-md bg-paper px-3 py-3 text-sm text-muted">No hay ventas pendientes.</p>
          ) : (
            <ul className="grid gap-2">
              {pendingList.map((e) => (
                <SaleEntry key={e.client_sale_id} entry={e} />
              ))}
            </ul>
          )}
        </section>

        {syncedList.length > 0 && (
          <section aria-labelledby="sync-enviadas">
            <h3 id="sync-enviadas" className="mb-2 text-lg">Enviadas hace poco</h3>
            <ul className="grid gap-2">
              {syncedList.map((e) => (
                <SaleEntry key={e.client_sale_id} entry={e}>
                  <p className="text-xs font-semibold text-ok">
                    Sincronizada {e.synced_at && fmtTime(e.synced_at)}
                    {e.server_status === 'ALREADY_SYNCED' && ' · ya estaba registrada, no se duplicó'}
                  </p>
                </SaleEntry>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
}

function SaleEntry({ entry, children }) {
  const { input, summary } = entry;
  return (
    <li className="rounded-brand-md border-2 border-line bg-white px-3 py-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted">Vendida {fmtTime(input.sold_at)}</p>
          <p className="font-semibold">
            {(summary?.items ?? input.items.map((it) => ({ quantity: it.quantity, name: 'producto' })))
              .map((it) => `${it.quantity}× ${it.name}`)
              .join(', ')}
          </p>
        </div>
        {summary && (
          <div className="shrink-0 text-right tabular-nums">
            <p className="font-display">{fmtUsd(summary.total_usd_cents)}</p>
            <p className="text-xs text-muted">{fmtBs(summary.total_bs_cents)}</p>
          </div>
        )}
      </div>
      {children}
    </li>
  );
}
