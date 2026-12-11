// Pantallas que se construyen en los siguientes pasos de documento.md.
// Cada una se reemplaza por su archivo real cuando toque.
import ComingSoon from '../components/ComingSoon.jsx';

export const PosPage = () => (
  <ComingSoon title="Caja" subtitle="Vende y cobra en $ y Bs." step="F4" />
);
export const InventoryPage = () => (
  <ComingSoon title="Inventario" subtitle="Productos y stock de tu stand." step="F3" />
);
export const StandReportPage = () => (
  <ComingSoon title="Mi reporte del día" subtitle="Lo vendido y lo que hay en caja." step="F5" />
);
export const DashboardPage = () => (
  <ComingSoon title="Resumen de la feria" subtitle="Ventas de todos los stands." step="F2" />
);
export const StandsPage = () => (
  <ComingSoon title="Stands" subtitle="Crea y administra los stands." step="F2" />
);
