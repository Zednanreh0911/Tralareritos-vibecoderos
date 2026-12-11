// Pantallas que se construyen en los siguientes pasos de documento.md.
// Cada una se reemplaza por su archivo real cuando toque.
import ComingSoon from '../components/ComingSoon.jsx';

export const DashboardPage = () => (
  <ComingSoon title="Resumen de la feria" subtitle="Ventas de todos los stands." step="F2" />
);
export const StandsPage = () => (
  <ComingSoon title="Stands" subtitle="Crea y administra los stands." step="F2" />
);
