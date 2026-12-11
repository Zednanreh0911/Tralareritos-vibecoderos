import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { connection } from '../api/client.js';
import { healthApi } from '../api/endpoints.js';
import { useAuth } from './AuthContext.jsx';
import { outboxCounts, onOutboxChange, replaceKnownRefs, saveProductsSnapshot } from '../offline/outbox.js';
import { fetchBootstrap, syncPending } from '../offline/syncEngine.js';

const RETRY_MS = 15_000;
const NetworkContext = createContext(null);

// Estado de la conexión y de la cola de ventas sin conexión (giro "Se fue el internet").
// - online: el navegador tiene red Y el servidor responde (un timeout o un 5xx sin cuerpo cuentan como caída).
// - Al volver la conexión (evento 'online', una respuesta del servidor o el ping cada 15 s) se sincroniza solo.
export function NetworkProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.role === 'emprendedor' ? user.id : null;
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine !== false);
  const [reachable, setReachable] = useState(true);
  const [counts, setCounts] = useState({ pending: 0, conflicts: 0 });
  const [syncing, setSyncing] = useState(false);
  const [lastResult, setLastResult] = useState(null); // { synced, conflicts, at }
  const [panelOpen, setPanelOpen] = useState(false);
  const online = browserOnline && reachable;
  const onlineRef = useRef(online);
  useEffect(() => {
    onlineRef.current = online;
  }, [online]);

  useEffect(() => {
    const on = () => setBrowserOnline(true);
    const off = () => setBrowserOnline(false);
    const onStatus = (e) => setReachable(e.detail.reachable);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    connection.addEventListener('status', onStatus);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      connection.removeEventListener('status', onStatus);
    };
  }, []);

  const refreshCounts = useCallback(async () => {
    if (!userId) return setCounts({ pending: 0, conflicts: 0 });
    setCounts(await outboxCounts(userId));
  }, [userId]);

  useEffect(() => {
    refreshCounts();
    return onOutboxChange(refreshCounts);
  }, [refreshCounts]);

  // Copia fresca del servidor para trabajar sin conexión (§7.1)
  const bootstrap = useCallback(async () => {
    if (!userId) return;
    const requestedAt = new Date().toISOString();
    const data = await fetchBootstrap().catch(() => null);
    if (!data) return;
    await saveProductsSnapshot(userId, data.products, requestedAt);
    await replaceKnownRefs(userId, data.recent_pago_movil_refs ?? []);
  }, [userId]);

  const syncNow = useCallback(async () => {
    if (!userId) return null;
    setSyncing(true);
    try {
      const result = await syncPending(userId);
      setLastResult({ ...result, at: new Date().toISOString() });
      if (result.synced || result.conflicts) await bootstrap();
      return result;
    } catch {
      return null; // sin conexión otra vez: las pendientes se quedan en la cola
    } finally {
      setSyncing(false);
      refreshCounts();
    }
  }, [userId, bootstrap, refreshCounts]);

  // Al entrar (y cada vez que vuelve la conexión): snapshot + enviar pendientes
  useEffect(() => {
    if (userId && online) {
      bootstrap();
      syncNow();
    }
  }, [userId, online, bootstrap, syncNow]);

  // Sin conexión con el servidor pero con red: ping enseguida (p. ej. al volver la red)
  // y luego cada 15 s para detectar que el servidor volvió
  useEffect(() => {
    if (online || !browserOnline) return undefined;
    const ping = () => healthApi.check().catch(() => {});
    ping();
    const id = setInterval(ping, RETRY_MS);
    return () => clearInterval(id);
  }, [online, browserOnline]);

  // Con conexión y ventas pendientes (p. ej. falló a mitad): reintento periódico
  useEffect(() => {
    if (!userId || !online || counts.pending === 0) return undefined;
    const id = setInterval(() => onlineRef.current && syncNow(), RETRY_MS * 2);
    return () => clearInterval(id);
  }, [userId, online, counts.pending, syncNow]);

  const value = useMemo(
    () => ({
      online,
      enabled: Boolean(userId),
      pending: counts.pending,
      conflicts: counts.conflicts,
      syncing,
      lastResult,
      syncNow,
      panelOpen,
      openPanel: () => setPanelOpen(true),
      closePanel: () => setPanelOpen(false),
    }),
    [online, userId, counts, syncing, lastResult, syncNow, panelOpen],
  );

  return <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>;
}

export function useNetwork() {
  const ctx = useContext(NetworkContext);
  if (!ctx) throw new Error('useNetwork debe usarse dentro de <NetworkProvider>');
  return ctx;
}
