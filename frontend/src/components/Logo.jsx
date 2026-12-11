// Logos oficiales de Industrial Week (archivos en public/brand, copiados de /logo).
// Reglas del manual: no deformar, no rotar, no cambiar colores, mínimo 180 px de
// ancho para el horizontal y 96 px para el principal.

const SRC = {
  // Horizontal para fondos oscuros, sin el rectángulo de fondo (va sobre el navbar marino)
  horizontalDark: '/brand/industrial-week-horizontal-oscuro-sin-fondo.svg',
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
