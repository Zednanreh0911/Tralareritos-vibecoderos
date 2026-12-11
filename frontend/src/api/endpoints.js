// Un método por endpoint de docs/contrato-api.md. Las pantallas solo usan esto.
import { api, qs } from './client.js';

export const healthApi = {
  check: () => api.get('/health', { auth: false }),
};

export const authApi = {
  login: (email, password) => api.post('/auth/login', { email, password }, { auth: false }),
  me: () => api.get('/auth/me'),
};

export const settingsApi = {
  getRate: () => api.get('/settings/rate', { auth: false }),
  setRate: (rate_bs_per_usd) => api.put('/settings/rate', { rate_bs_per_usd }),
  setRateFromSource: (source) => api.put('/settings/rate', { source }),
  rateStatus: ({ retry } = {}) => api.get(`/settings/rate/status${qs({ retry })}`),
  suggestedRates: () => api.get('/settings/rate/suggested'),
};

export const standsApi = {
  list: () => api.get('/stands'),
  create: (data) => api.post('/stands', data),
  update: (id, data) => api.patch(`/stands/${id}`, data),
  addEntrepreneur: (id, data) => api.post(`/stands/${id}/entrepreneurs`, data),
};

export const productsApi = {
  list: ({ stand_id, include_inactive } = {}) =>
    api.get(`/products${qs({ stand_id, include_inactive })}`),
  create: (data) => api.post('/products', data),
  update: (id, data) => api.patch(`/products/${id}`, data),
  remove: (id) => api.del(`/products/${id}`),
};

export const salesApi = {
  create: (saleInput) => api.post('/sales', saleInput),
  list: ({ date, stand_id, status } = {}) => api.get(`/sales${qs({ date, stand_id, status })}`),
};

export const syncApi = {
  bootstrap: () => api.get('/sync/bootstrap'),
  sales: (sales) => api.post('/sync/sales', { sales }),
};

export const reportsApi = {
  stand: ({ date, stand_id } = {}) => api.get(`/reports/stand${qs({ date, stand_id })}`),
  general: ({ date } = {}) => api.get(`/reports/general${qs({ date })}`),
};

export const publicApi = {
  standCatalog: (slug) => api.get(`/public/stands/${slug}/catalog`, { auth: false }),
};

export const paymentsApi = {
  checkReference: (ref) => api.get(`/payments/check-reference${qs({ ref })}`),
  banks: () => api.get('/payments/banks', { auth: false }),
};
