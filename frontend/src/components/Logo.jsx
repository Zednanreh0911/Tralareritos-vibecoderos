// Logos oficiales de Industrial Week (archivos en public/brand, copiados de /logo).
// Reglas del manual: no deformar, no rotar, no cambiar colores, mínimo 180 px de
// ancho para el horizontal y 96 px para el principal.

const SRC = {
  // Horizontal para fondos oscuros, sin el rectángulo de fondo y sin el lema
  // "Ingeniería · Innovación · Industria": a 60-96 px de alto el lema mide 2-4 px y
  // se ve borroso. Donde haga falta, el lema va como texto HTML aparte.
  horizontalDark: '/brand/industrial-week-horizontal-oscuro-sin-lema.svg',
  // Versión completa con lema: solo para tamaños grandes (≥ 300 px de alto)
  horizontalDarkFull: '/brand/industrial-week-horizontal-oscuro-sin-fondo.svg',
  horizontalLight: '/brand/industrial-week-horizontal-claro.svg',
  main: '/brand/industrial-week-logo.svg',
  mascot: '/brand/industrial-week-icono.svg',
};

export default function Logo({ variant = 'horizontalDark', className = '' }) {
  return (
    <img
      src={SRC[variant]}
      alt="Industrial Week"
      className={`block select-none ${className}`}
      draggable="false"
    />
  );
}
