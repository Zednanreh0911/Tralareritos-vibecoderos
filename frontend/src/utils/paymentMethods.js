// Cómo se muestra cada método de pago (caja y reportes)
import { Banknote, DollarSign, Smartphone } from 'lucide-react';

export const METHODS = {
  DIVISA_USD: { label: 'Divisas ($)', short: 'Divisas', chip: 'Divisas', icon: DollarSign, cls: 'bg-ok-bg text-ok' },
  EFECTIVO_BS: { label: 'Efectivo (Bs)', short: 'Efectivo Bs', chip: 'Efectivo', icon: Banknote, cls: 'bg-cream text-ink' },
  PAGO_MOVIL: { label: 'Pago Móvil (Bs)', short: 'Pago Móvil', chip: 'Pago Móvil', icon: Smartphone, cls: 'bg-sky/25 text-mascot-deep' },
};

export const METHOD_ORDER = ['DIVISA_USD', 'EFECTIVO_BS', 'PAGO_MOVIL'];
