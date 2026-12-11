// Enlace público del catálogo de un stand (el que va en el QR).
// VITE_PUBLIC_URL permite fijar la dirección que ven los teléfonos (ej. http://192.168.1.20:5173);
// si no está, se usa la dirección con la que se abrió la app.
export function catalogUrl(slug) {
  const base = (import.meta.env.VITE_PUBLIC_URL || window.location.origin).replace(/\/$/, '');
  return `${base}/stand/${slug}`;
}

// localhost / 127.0.0.1 no sirven desde el teléfono del comprador
export function isLocalOnly(url) {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url);
}
