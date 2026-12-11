import { useEffect, useMemo, useState } from 'react';
import { LoaderCircle, RefreshCw, Search } from 'lucide-react';
import Notice from '../../components/Notice.jsx';
import ProductGrid from '../../components/pos/ProductGrid.jsx';
import CartPanel from '../../components/pos/CartPanel.jsx';
import PaymentModal from '../../components/pos/PaymentModal.jsx';
import { useProducts } from '../../hooks/useProducts.js';
import { NetworkError } from '../../api/client.js';
import { useRate } from '../../context/RateContext.jsx';
import { useNetwork } from '../../context/NetworkContext.jsx';
import { computeTotals, fmtUsd } from '../../utils/money.js';

function normalize(s) {
  return (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export default function PosPage() {
  const { rate, rateE4, isToday, rateDate } = useRate();
  const { products, loading, error, fromCache, reload, applyStock } = useProducts();
  const { conflicts, openPanel } = useNetwork();
  const [cart, setCart] = useState(() => new Map()); // product_id -> cantidad
  const [query, setQuery] = useState('');
  const [paying, setPaying] = useState(false);
  const [payKey, setPayKey] = useState(0);

  // Si cambia el catálogo (recarga, venta, conflicto), el carrito nunca supera el stock
  useEffect(() => {
    setCart((prev) => {
      let changed = false;
      const next = new Map();
      for (const [id, qty] of prev) {
        const p = products.find((x) => x.id === id && x.active);
        const allowed = p ? Math.min(qty, p.stock) : 0;
        if (allowed !== qty) changed = true;
        if (allowed > 0) next.set(id, allowed);
      }
      return changed ? next : prev;
    });
  }, [products]);

  const lines = useMemo(
    () => [...cart].map(([id, quantity]) => ({ product: products.find((p) => p.id === id), quantity }))
      .filter((l) => l.product),
    [cart, products],
  );
  const totals = useMemo(() => {
    const items = lines.map((l) => ({ quantity: l.quantity, unit_price_usd_cents: l.product.price_usd_cents }));
    return rateE4
      ? computeTotals(items, rateE4)
      : { total_usd_cents: items.reduce((a, i) => a + i.quantity * i.unit_price_usd_cents, 0), total_bs_cents: null };
  }, [lines, rateE4]);

  const visible = useMemo(() => {
    const q = normalize(query);
    return products
      .filter((p) => p.active && (!q || normalize(p.name).includes(q)))
      .sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0) || a.name.localeCompare(b.name));
  }, [products, query]);

  const setQty = (id, fn) =>
    setCart((prev) => {
      const next = new Map(prev);
      const p = products.find((x) => x.id === id);
      const qty = Math.max(0, Math.min(fn(prev.get(id) ?? 0), p?.stock ?? 0));
      if (qty === 0) next.delete(id);
      else next.set(id, qty);
      return next;
    });

  const canCharge = lines.length > 0 && Boolean(rate);

  function openPayment() {
    setPayKey((k) => k + 1);
    setPaying(true);
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="mr-2 text-3xl sm:text-4xl">Caja</h1>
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
      </div>

      {conflicts > 0 && (
        <Notice
          type="danger"
          title={conflicts === 1 ? '1 venta sin conexión quedó en conflicto' : `${conflicts} ventas sin conexión quedaron en conflicto`}
          className="mb-4"
          action={
            <button type="button" className="btn btn-ghost px-3 py-1 text-sm" onClick={openPanel}>
              Revisar
            </button>
          }
        >
          El producto se agotó en otro equipo o la referencia del Pago Móvil ya estaba usada. Revisa y devuelve el dinero o cambia el producto.
        </Notice>
      )}
      {fromCache && (
        <Notice type="offline" className="mb-4">
          Productos y stock de la última copia guardada en este equipo, descontando las ventas hechas sin conexión.
        </Notice>
      )}

      {!rate && (
        <Notice type="danger" title="No hay tasa del día descargada" className="mb-4">
          Conéctate a internet una vez para descargar la tasa del día; sin ella no se puede cobrar.
        </Notice>
      )}
      {rate && !isToday && (
        <Notice type="warn" title="Tasa de un día anterior" className="mb-4">
          El organizador aún no ha fijado la tasa de hoy; se usa la del{' '}
          {rateDate ? new Date(`${rateDate}T12:00:00`).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' }) : 'día anterior'}.
        </Notice>
      )}

      <div className="grid gap-5 pb-24 lg:grid-cols-[1fr_22rem] lg:pb-0">
        <div>
          {loading ? (
            <div className="card grid place-items-center py-16 text-muted"><LoaderCircle className="animate-spin" /></div>
          ) : error ? (
            <Notice
              type={error instanceof NetworkError ? 'offline' : 'danger'}
              title="No se pudieron cargar los productos"
              action={
                <button type="button" className="btn btn-ghost px-3 py-1 text-sm" onClick={reload}>
                  <RefreshCw size={14} /> Reintentar
                </button>
              }
            >
              {error.message}
            </Notice>
          ) : visible.length === 0 ? (
            <div className="card px-6 py-14 text-center text-muted">
              {products.some((p) => p.active) ? 'Ningún producto coincide con la búsqueda.' : 'No hay productos activos. Agrégalos en Inventario.'}
            </div>
          ) : (
            <ProductGrid
              products={visible}
              cartQty={cart}
              rateE4={rateE4}
              onAdd={(p) => setQty(p.id, (q) => q + 1)}
            />
          )}
        </div>

        <aside id="carrito" className="lg:sticky lg:top-24 lg:self-start">
          <CartPanel
            lines={lines}
            totals={totals}
            canCharge={canCharge}
            onInc={(id) => setQty(id, (q) => q + 1)}
            onDec={(id) => setQty(id, (q) => q - 1)}
            onRemove={(id) => setQty(id, () => 0)}
            onClear={() => setCart(new Map())}
            onCharge={openPayment}
          />
        </aside>
      </div>

      {/* Barra inferior en móvil: total y cobrar siempre a mano */}
      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-ink bg-white px-4 py-3 lg:hidden">
          <div className="mx-auto flex max-w-7xl items-center gap-3">
            <a href="#carrito" className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-muted">{lines.reduce((a, l) => a + l.quantity, 0)} en el carrito</p>
              <p className="font-display text-2xl tabular-nums">{fmtUsd(totals.total_usd_cents)}</p>
            </a>
            <button type="button" className="btn btn-primary px-8 py-3 text-lg" onClick={openPayment} disabled={!canCharge}>
              Cobrar
            </button>
          </div>
        </div>
      )}

      {paying && (
        <PaymentModal
          key={payKey}
          items={lines}
          onClose={() => setPaying(false)}
          onSaved={(result) => {
            applyStock(result.updated_stock ?? []);
            setCart(new Map());
          }}
          onStale={reload}
        />
      )}
    </>
  );
}
