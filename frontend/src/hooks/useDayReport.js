import { useCallback, useEffect, useRef, useState } from 'react';
import { todayCaracas } from '../utils/format.js';

// Carga un reporte por fecha (zona Caracas). `fetcher(date)` debe ser estable (useCallback).
// Si se cambia de fecha antes de que llegue la respuesta anterior, esa respuesta se descarta.
export function useDayReport(fetcher) {
  const today = todayCaracas();
  const [date, setDate] = useState(today);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const lastRequest = useRef(0);

  const load = useCallback(async () => {
    const id = ++lastRequest.current;
    setLoading(true);
    setError(null);
    try {
      const result = await fetcher(date);
      if (id === lastRequest.current) setData(result);
    } catch (err) {
      if (id === lastRequest.current) setError(err);
    } finally {
      if (id === lastRequest.current) setLoading(false);
    }
  }, [date, fetcher]);

  useEffect(() => {
    load();
  }, [load]);

  return { today, date, setDate, data, loading, error, load };
}
