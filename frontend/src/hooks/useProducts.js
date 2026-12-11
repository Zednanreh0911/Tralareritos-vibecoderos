import { useCallback, useEffect, useState } from 'react';
import { productsApi } from '../api/endpoints.js';
import { NetworkError } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useNetwork } from '../context/NetworkContext.jsx';
import { onOutboxChange, readProductsSnapshot, saveProductsSnapshot, withLocalStock } from '../offline/outbox.js';

// Productos del stand del emprendedor (el backend ignora stand_id para ese rol).
// Con conexión se guarda una copia local; sin conexión se usa esa copia.
// El stock mostrado descuenta las ventas de este equipo que el servidor aún no conoce.
export function useProducts({ includeInactive = false } = {}) {
  const { user } = useAuth();
  const userId = user.id;
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [fromCache, setFromCache] = useState(false);
  const { online } = useNetwork();

  const reload = useCallback(async () => {
    setError(null);
    try {
      const requestedAt = new Date().toISOString();
      const { products: list } = await productsApi.list({ include_inactive: includeInactive || undefined });
      await saveProductsSnapshot(userId, list, requestedAt);
      setProducts(await withLocalStock(userId, list));
      setFromCache(false);
    } catch (err) {
      const cached = err instanceof NetworkError ? await readProductsSnapshot(userId) : null;
      if (cached) {
        setProducts(await withLocalStock(userId, cached));
        setFromCache(true);
      } else {
        setError(err);
      }
    } finally {
      setLoading(false);
    }
  }, [includeInactive, userId]);

  useEffect(() => {
    reload();
  }, [reload]);

  // Volvió la conexión: trae el stock real del servidor
  useEffect(() => {
    if (online && fromCache) reload();
  }, [online, fromCache, reload]);

  // Ventas encoladas/sincronizadas o una copia nueva del servidor cambian el stock local:
  // se recalcula con la copia guardada, sin llamar al servidor.
  const recompute = useCallback(async () => {
    const snapshot = await readProductsSnapshot(userId);
    if (!snapshot) return;
    const local = new Map((await withLocalStock(userId, snapshot)).map((p) => [p.id, p.stock]));
    setProducts((list) => list.map((p) => (local.has(p.id) ? { ...p, stock: local.get(p.id) } : p)));
  }, [userId]);
  useEffect(() => onOutboxChange(recompute), [recompute]);

  // Aplica el stock nuevo de una venta (ya ajustado por services/sales.js)
  const applyStock = useCallback((updated) => {
    const map = new Map(updated.map((u) => [u.product_id, u.stock]));
    setProducts((list) => list.map((p) => (map.has(p.id) ? { ...p, stock: map.get(p.id) } : p)));
  }, []);

  // Reemplaza o agrega un producto (tras crear/editar)
  const upsert = useCallback((product) => {
    setProducts((list) => {
      const i = list.findIndex((p) => p.id === product.id);
      if (i === -1) return [...list, product];
      const copy = list.slice();
      copy[i] = product;
      return copy;
    });
  }, []);

  return { products, loading, error, fromCache, reload, applyStock, upsert };
}
