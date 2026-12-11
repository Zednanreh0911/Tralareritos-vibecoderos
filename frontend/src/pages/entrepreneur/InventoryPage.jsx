import { useMemo, useState } from 'react';
import { Eye, EyeOff, LoaderCircle, Package, Pencil, Plus, QrCode, RefreshCw, Search } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import Notice from '../../components/Notice.jsx';
import Modal from '../../components/Modal.jsx';
import StockBadge, { stockLevel } from '../../components/StockBadge.jsx';
import ProductFormModal from '../../components/inventory/ProductFormModal.jsx';
import StandQrModal from '../../components/qr/StandQrModal.jsx';
import { useProducts } from '../../hooks/useProducts.js';
import { productsApi } from '../../api/endpoints.js';
import { NetworkError } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useRate } from '../../context/RateContext.jsx';
import { fmtBs, fmtUsd, usdToBs } from '../../utils/money.js';

const FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'low', label: 'Por agotarse' },
  { id: 'out', label: 'Agotados' },
];

function normalize(s) {
  return (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export default function InventoryPage() {
  const { user } = useAuth();
  const { rateE4 } = useRate();
  const [showHidden, setShowHidden] = useState(false);
  const { products, loading, error, reload, upsert } = useProducts({ includeInactive: true });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null); // null | 'new' | product
  const [formKey, setFormKey] = useState(0);
  const [toHide, setToHide] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [showQr, setShowQr] = useState(false);

  const active = products.filter((p) => p.active);
  const stats = {
    products: active.length,
    units: active.reduce((a, p) => a + p.stock, 0),
    low: active.filter((p) => stockLevel(p.stock) === 'low').length,
    out: active.filter((p) => stockLevel(p.stock) === 'out').length,
  };

  const visible = useMemo(() => {
    const q = normalize(query);
    return products
      .filter((p) => showHidden || p.active)
      .filter((p) => filter === 'all' || (p.active && stockLevel(p.stock) === filter))
      .filter((p) => !q || normalize(p.name).includes(q) || normalize(p.description).includes(q))
      .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  }, [products, showHidden, filter, query]);

  function openForm(target) {
    setFormKey((k) => k + 1);
    setEditing(target);
  }

  async function setActive(product, value) {
    setBusyId(product.id);
    setActionError('');
    try {
      if (value) {
        const { product: saved } = await productsApi.update(product.id, { active: true });
        upsert(saved);
      } else {
        await productsApi.remove(product.id);
        upsert({ ...product, active: false });
      }
      setToHide(null);
    } catch (err) {
      setActionError(err instanceof NetworkError ? 'Sin conexión: no se pudo cambiar el producto.' : err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PageHeader title="Inventario" subtitle={`Productos y stock de ${user.stand_name}`}>
        {user.stand_slug && (
          <button type="button" className="btn btn-ghost" onClick={() => setShowQr(true)}>
            <QrCode size={18} /> QR del catálogo
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={() => openForm('new')}>
          <Plus size={18} /> Nuevo producto
        </button>
      </PageHeader>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Productos activos" value={stats.products} />
        <Stat label="Unidades en stock" value={stats.units} />
        <Stat label="Por agotarse (1–5)" value={stats.low} tone={stats.low ? 'warn' : undefined} />
        <Stat label="Agotados" value={stats.out} tone={stats.out ? 'danger' : undefined} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search size={18} className="pointer-events-none absolute inset-y-0 left-3.5 my-auto text-muted" aria-hidden="true" />
          <input
            type="search"
            className="input pl-10"
            placeholder="Buscar producto"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar producto"
          />
        </div>
        <div className="flex gap-1 rounded-brand-md border-2 border-ink bg-white p-1" role="group" aria-label="Filtrar por stock">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`rounded-brand-sm px-3 py-1.5 text-sm font-semibold cursor-pointer ${
                filter === f.id ? 'bg-navy-900 text-white' : 'text-muted hover:text-ink'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setShowHidden((v) => !v)}
          aria-pressed={showHidden}
          className="flex items-center gap-1.5 text-sm font-semibold text-mascot-deep hover:underline cursor-pointer"
        >
          {showHidden ? <EyeOff size={16} /> : <Eye size={16} />}
          {showHidden ? 'Ocultar retirados' : 'Ver retirados'}
        </button>
      </div>

      {actionError && <Notice type="danger" className="mb-4">{actionError}</Notice>}

      {loading ? (
        <div className="card grid place-items-center py-16 text-muted">
          <LoaderCircle className="animate-spin" />
        </div>
      ) : error ? (
        <Notice
          type={error instanceof NetworkError ? 'offline' : 'danger'}
          title="No se pudo cargar el inventario"
          action={
            <button type="button" className="btn btn-ghost px-3 py-1 text-sm" onClick={reload}>
              <RefreshCw size={14} /> Reintentar
            </button>
          }
        >
          {error.message}
        </Notice>
      ) : visible.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
          <Package size={36} className="text-mascot" aria-hidden="true" />
          <p className="font-display text-lg uppercase">
            {products.length === 0 ? 'Aún no tienes productos' : 'Nada coincide con el filtro'}
          </p>
          {products.length === 0 && (
            <button type="button" className="btn btn-primary" onClick={() => openForm('new')}>
              <Plus size={18} /> Crear el primero
            </button>
          )}
        </div>
      ) : (
        <div className="card overflow-hidden">
          {/* Escritorio: tabla */}
          <table className="hidden w-full text-left md:table">
            <thead className="border-b-2 border-ink bg-paper text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-3 font-bold">Producto</th>
                <th className="px-4 py-3 text-right font-bold">Precio</th>
                <th className="px-4 py-3 font-bold">Stock</th>
                <th className="px-4 py-3 text-right font-bold"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visible.map((p) => (
                <tr key={p.id} className={p.active ? '' : 'bg-paper/70 text-muted'}>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{p.name}{!p.active && <span className="ml-2 text-xs font-bold uppercase">· Retirado</span>}</p>
                    {p.description && <p className="text-sm text-muted">{p.description}</p>}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    <p className="font-display">{fmtUsd(p.price_usd_cents)}</p>
                    {rateE4 && <p className="text-xs text-muted">{fmtBs(usdToBs(p.price_usd_cents, rateE4))}</p>}
                  </td>
                  <td className="px-4 py-3"><StockBadge stock={p.stock} /></td>
                  <td className="px-4 py-3">
                    <RowActions
                      product={p}
                      busy={busyId === p.id}
                      onEdit={() => openForm(p)}
                      onHide={() => setToHide(p)}
                      onRestore={() => setActive(p, true)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Móvil: lista */}
          <ul className="divide-y divide-line md:hidden">
            {visible.map((p) => (
              <li key={p.id} className={`flex items-center gap-3 px-4 py-3 ${p.active ? '' : 'bg-paper/70 text-muted'}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.name}</p>
                  <p className="text-sm tabular-nums">
                    <span className="font-display">{fmtUsd(p.price_usd_cents)}</span>
                    {rateE4 && <span className="text-muted"> · {fmtBs(usdToBs(p.price_usd_cents, rateE4))}</span>}
                  </p>
                  <div className="mt-1">
                    {p.active ? <StockBadge stock={p.stock} /> : <span className="text-xs font-bold uppercase">Retirado</span>}
                  </div>
                </div>
                <RowActions
                  product={p}
                  busy={busyId === p.id}
                  onEdit={() => openForm(p)}
                  onHide={() => setToHide(p)}
                  onRestore={() => setActive(p, true)}
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      {showQr && (
        <StandQrModal stand={{ name: user.stand_name, slug: user.stand_slug }} onClose={() => setShowQr(false)} />
      )}

      {editing && (
        <ProductFormModal
          key={formKey}
          product={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            upsert(saved);
            setEditing(null);
          }}
        />
      )}

      <Modal open={Boolean(toHide)} onClose={() => setToHide(null)} title="Retirar producto" size="sm">
        <p>
          <strong>{toHide?.name}</strong> dejará de aparecer en la caja y en el catálogo QR.
          Las ventas ya hechas no cambian y puedes volver a activarlo cuando quieras.
        </p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-ghost" onClick={() => setToHide(null)}>Cancelar</button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busyId === toHide?.id}
            onClick={() => setActive(toHide, false)}
          >
            {busyId === toHide?.id ? <LoaderCircle size={18} className="animate-spin" /> : 'Retirar'}
          </button>
        </div>
      </Modal>
    </>
  );
}

function Stat({ label, value, tone }) {
  const color = tone === 'danger' ? 'text-danger' : tone === 'warn' ? 'text-warn' : 'text-ink';
  return (
    <div className="card px-4 py-3">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className={`font-display text-3xl tabular-nums ${color}`}>{value}</p>
    </div>
  );
}

function RowActions({ product, busy, onEdit, onHide, onRestore }) {
  if (!product.active) {
    return (
      <div className="flex justify-end">
        <button type="button" className="btn btn-ghost px-3 py-1.5 text-sm" onClick={onRestore} disabled={busy}>
          {busy ? <LoaderCircle size={16} className="animate-spin" /> : 'Reactivar'}
        </button>
      </div>
    );
  }
  return (
    <div className="flex justify-end gap-1.5">
      <button type="button" className="btn btn-ghost px-2.5 py-1.5" onClick={onEdit} aria-label={`Editar ${product.name}`} title="Editar">
        <Pencil size={16} />
      </button>
      <button type="button" className="btn btn-ghost px-2.5 py-1.5 text-danger" onClick={onHide} aria-label={`Retirar ${product.name}`} title="Retirar">
        <EyeOff size={16} />
      </button>
    </div>
  );
}
