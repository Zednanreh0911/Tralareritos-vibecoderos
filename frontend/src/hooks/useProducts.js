import { useCallback, useEffect, useState } from 'react';
import { productsApi } from '../api/endpoints.js';

// Productos del stand del emprendedor (el backend ignora stand_id para ese rol).
export function useProducts({ includeInactive = false } = {}) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      const { products: list } = await productsApi.list({ include_inactive: includeInactive || undefined });
      setProducts(list);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [includeInactive]);

  useEffect(() => {
    reload();
  }, [reload]);

  // Aplica el stock nuevo que devuelve POST /api/sales (updated_stock)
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

  return { products, loading, error, reload, applyStock, upsert };
}
