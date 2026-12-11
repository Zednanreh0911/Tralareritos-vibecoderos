import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { LoaderCircle, PackageX, RefreshCw, Search } from 'lucide-react';
import Logo from '../../components/Logo.jsx';
import Notice from '../../components/Notice.jsx';
import { publicApi } from '../../api/endpoints.js';
import { ApiError, NetworkError } from '../../api/client.js';
import { fmtRate, fmtTime } from '../../utils/format.js';
import { fmtBs, fmtUsd } from '../../utils/money.js';

const REFRESH_MS = 60_000;
const cacheKey = (slug) => `iw.catalog.${slug}`;

function readCache(slug) {
  try {
    return JSON.parse(localStorage.getItem(cacheKey(slug)));
  } catch {
    return null;
  }
}

function normalize(s) {
  return (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// Catálogo público de un stand (lo abre el comprador al escanear el QR). Sin sesión.
// Los precios en Bs salen de la tasa del día del servidor y se refrescan cada minuto,
// así el catálogo sigue la tasa vigente. Sin conexión muestra la última copia guardada.
export default function CatalogPage() {
  const { slug } = useParams();
  const [cached] = useState(() => readCache(slug));
  const [catalog, setCatalog] = useState(cached?.data ?? null);
  const [fetchedAt, setFetchedAt] = useState(cached?.at ?? null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await publicApi.standCatalog(slug);
      const at = new Date().toISOString();
      setCatalog(data);
      setFetchedAt(at);
      setError(null);
      localStorage.setItem(cacheKey(slug), JSON.stringify({ data, at }));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    load();
    const id = setInterval(load, REFRESH_MS);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  useEffect(() => {
    if (catalog?.stand?.name) document.title = `${catalog.stand.name} · Feria IW`;
  }, [catalog]);

  const products = useMemo(() => {
    const q = normalize(query);
    return (catalog?.products ?? [])
      .filter((p) => !q || normalize(p.name).includes(q) || normalize(p.description).includes(q))
      .sort((a, b) => Number(b.in_stock) - Number(a.in_stock) || a.name.localeCompare(b.name));
  }, [catalog, query]);

  // Solo STAND_NOT_FOUND significa que el stand no existe; otro 404 (p. ej. "Ruta no encontrada")
  // es un backend sin el catálogo público (desactualizado o sin reiniciar).
  const notFound = error instanceof ApiError && error.code === 'STAND_NOT_FOUND';
  const offline = error instanceof NetworkError;

  return (
    <div className="min-h-dvh">
      <header className="navy-panel border-b-4 border-helmet text-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Logo className="h-[52px] w-auto" />
          {catalog && (
            <p className="rounded-brand-md border border-navy-800 bg-navy-950/60 px-3 py-1.5 text-right text-xs">
              <span className="text-sky-soft">Tasa BCV del día</span>
              <span className="block font-display text-base text-helmet tabular-nums">
                1 $ = {fmtRate(catalog.rate_bs_per_usd)} Bs
              </span>
            </p>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6">
        {!catalog && loading ? (
          <div className="grid place-items-center py-24 text-muted">
            <LoaderCircle className="animate-spin" />
          </div>
        ) : !catalog ? (
          <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
            <PackageX size={40} className="text-mascot" aria-hidden="true" />
            <p className="font-display text-lg uppercase">
              {notFound ? 'Este stand no existe' : 'No se pudo cargar el catálogo'}
            </p>
            <p className="text-sm text-muted">
              {notFound
                ? 'Revisa el código QR o pregunta en el stand.'
                : offline
                  ? 'Sin conexión. Inténtalo de nuevo en un momento.'
                  : error?.message}
            </p>
            {!notFound && (
              <button type="button" className="btn btn-ghost" onClick={load}>
                <RefreshCw size={16} /> Reintentar
              </button>
            )}
          </div>
        ) : (
          <>
            <h1 className="text-3xl sm:text-4xl">{catalog.stand.name}</h1>
            {catalog.stand.description && <p className="mt-1 text-muted">{catalog.stand.description}</p>}
            <p className="mt-2 text-xs text-muted">
              Precios en bolívares con la tasa BCV del día
              {fetchedAt && <> · actualizado {fmtTime(fetchedAt)}</>}
            </p>

            {error && (
              <Notice type={offline ? 'offline' : 'warn'} className="mt-4">
                {offline
                  ? 'Sin conexión: estos precios son de la última vez que se cargó el catálogo.'
                  : 'No se pudo actualizar el catálogo; se muestran los últimos precios.'}
              </Notice>
            )}

            {catalog.products.length > 6 && (
              <div className="relative mt-5">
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
            )}

            {catalog.products.length === 0 ? (
              <p className="card mt-5 px-4 py-10 text-center text-muted">Este stand aún no tiene productos.</p>
            ) : (
              <ul className="stagger mt-5 grid gap-3 sm:grid-cols-2">
                {products.map((p) => (
                  <li key={p.id} className={`card flex flex-col gap-2 p-4 ${p.in_stock ? '' : 'bg-paper/70'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <p className={`font-semibold ${p.in_stock ? '' : 'text-muted'}`}>{p.name}</p>
                      {!p.in_stock ? (
                        <span className="shrink-0 rounded-brand-sm bg-danger-bg px-2 py-0.5 text-xs font-bold uppercase text-danger">Agotado</span>
                      ) : p.stock <= 5 ? (
                        <span className="shrink-0 rounded-brand-sm bg-warn-bg px-2 py-0.5 text-xs font-bold text-warn">
                          {p.stock === 1 ? 'Queda 1' : `Quedan ${p.stock}`}
                        </span>
                      ) : null}
                    </div>
                    {p.description && <p className="text-sm text-muted">{p.description}</p>}
                    <div className={`mt-auto flex items-end justify-between gap-2 tabular-nums ${p.in_stock ? '' : 'text-muted'}`}>
                      <p className="font-display text-2xl">{fmtUsd(p.price_usd_cents)}</p>
                      <p className="font-display text-lg text-mascot-deep">{fmtBs(p.price_bs_cents)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </div>
  );
}
