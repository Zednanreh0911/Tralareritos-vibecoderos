// Cliente HTTP único. Todas las llamadas al backend pasan por aquí.
// Con VITE_USE_MOCKS=true responde el servidor simulado (src/api/mock/), con la
// misma forma que define docs/contrato-api.md.

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api';
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS !== 'false';
const TIMEOUT_MS = 8000;

export const TOKEN_KEY = 'iw.token';

// Error con respuesta del servidor: { error, code, details }
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error ?? `Error ${status}`);
    this.status = status;
    this.code = body?.code ?? 'INTERNAL_ERROR';
    this.details = body?.details ?? {};
  }
}

// Sin respuesta (sin internet, timeout, servidor caído). El modo offline se apoya en esto.
export class NetworkError extends Error {
  constructor(cause) {
    super('No hay conexión con el servidor');
    this.cause = cause;
  }
}

// Avisa si el servidor responde o no (lo escucha NetworkContext para el modo sin conexión)
export const connection = new EventTarget();
const report = (reachable) => connection.dispatchEvent(new CustomEvent('status', { detail: { reachable } }));

export async function request(method, path, { body, auth = true } = {}) {
  const token = auth ? localStorage.getItem(TOKEN_KEY) : null;

  try {
    let status;
    let data;

    if (USE_MOCKS) {
      const { handleMock } = await import('./mock/mockServer.js');
      try {
        ({ status, data } = await handleMock(method, path, body, token));
      } catch (err) {
        throw new NetworkError(err);
      }
    } else {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      let res;
      try {
        res = await fetch(BASE_URL + path, {
          method,
          headers: {
            'Content-Type': 'application/json',
            ...(token && { Authorization: `Bearer ${token}` }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: ctrl.signal,
        });
      } catch (err) {
        throw new NetworkError(err);
      } finally {
        clearTimeout(timer);
      }
      status = res.status;
      data = status === 204 ? null : await res.json().catch(() => null);
    }

    // 5xx sin cuerpo JSON (proxy caído, servidor reiniciando) = sin conexión.
    // 5xx con { code } (ej. 502 RATE_PROVIDER_UNAVAILABLE) es un error del backend con mensaje.
    if (status >= 500 && !data?.code) throw new NetworkError(new ApiError(status, data));
    report(true);
    if (status >= 400) throw new ApiError(status, data);
    return data;
  } catch (err) {
    if (err instanceof NetworkError) report(false);
    if (err instanceof ApiError && auth && ['UNAUTHORIZED', 'TOKEN_EXPIRED'].includes(err.code)) {
      window.dispatchEvent(new Event('auth:expired'));
    }
    throw err;
  }
}

export const api = {
  get: (path, opts) => request('GET', path, opts),
  post: (path, body, opts) => request('POST', path, { ...opts, body }),
  put: (path, body, opts) => request('PUT', path, { ...opts, body }),
  patch: (path, body, opts) => request('PATCH', path, { ...opts, body }),
  del: (path, opts) => request('DELETE', path, opts),
};

export function qs(params) {
  const s = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''),
  ).toString();
  return s ? `?${s}` : '';
}
