import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { settingsApi } from '../api/endpoints.js';
import { formatRate, parseRate } from '../utils/money.js';

const RATE_KEY = 'iw.rate';
const REFRESH_MS = 60_000;
const RateContext = createContext(null);

function readStored() {
  try {
    return JSON.parse(localStorage.getItem(RATE_KEY));
  } catch {
    return null;
  }
}

// Tasa del día vigente. Se guarda en localStorage para seguir cobrando sin internet.
export function RateProvider({ children }) {
  const [info, setInfo] = useState(readStored);

  const apply = useCallback((data) => {
    localStorage.setItem(RATE_KEY, JSON.stringify(data));
    setInfo(data);
  }, []);

  const refresh = useCallback(async () => {
    try {
      apply(await settingsApi.getRate());
    } catch {
      /* sin conexión: se mantiene la última tasa conocida */
    }
  }, [apply]);

  const updateRate = useCallback(async (rate) => {
    const data = await settingsApi.setRate(rate);
    apply(data);
    return data;
  }, [apply]);

  // Tasa tomada de DolarApi por el backend (source: 'BCV' | 'PARALELO')
  const updateRateFromSource = useCallback(async (source) => {
    const data = await settingsApi.setRateFromSource(source);
    apply(data);
    return data;
  }, [apply]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, REFRESH_MS);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  // El backend manda la tasa como número (939.3233); se normaliza a string "939.3233"
  // para usarla igual en todo el front y mandarla como rate_applied.
  const value = useMemo(
    () => ({
      rate: info ? formatRate(parseRate(info.rate_bs_per_usd)) : null,
      rateE4: info ? parseRate(info.rate_bs_per_usd) : null,
      updatedAt: info?.updated_at ?? null,
      isToday: info?.is_today ?? true,
      rateDate: info?.rate_date ?? null,
      source: info?.source ?? null,
      refresh,
      updateRate,
      updateRateFromSource,
    }),
    [info, refresh, updateRate, updateRateFromSource],
  );

  return <RateContext.Provider value={value}>{children}</RateContext.Provider>;
}

export function useRate() {
  const ctx = useContext(RateContext);
  if (!ctx) throw new Error('useRate debe usarse dentro de <RateProvider>');
  return ctx;
}
