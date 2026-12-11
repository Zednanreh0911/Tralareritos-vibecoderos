import { NavLink } from 'react-router-dom';
import { ChartColumn, Coins, LogOut, Package, ShoppingCart, Store } from 'lucide-react';
import Logo from './Logo.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRate } from '../context/RateContext.jsx';
import { fmtRate } from '../utils/format.js';

const LINKS = {
  emprendedor: [
    { to: '/pos', label: 'Caja', icon: ShoppingCart },
    { to: '/inventory', label: 'Inventario', icon: Package },
    { to: '/reports', label: 'Mi reporte', icon: ChartColumn },
  ],
  organizador: [
    { to: '/organizer', label: 'Resumen', icon: ChartColumn, end: true },
    { to: '/organizer/rate', label: 'Tasa del día', icon: Coins },
    { to: '/organizer/stands', label: 'Stands', icon: Store },
  ],
};

function NavItem({ to, label, icon: Icon, end }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors ${
          isActive ? 'bg-hazard text-ink' : 'text-paper/80 hover:bg-white/10 hover:text-paper'
        }`
      }
    >
      <Icon size={17} strokeWidth={2.4} aria-hidden="true" />
      {label}
    </NavLink>
  );
}

export default function Navbar() {
  const { user, logout } = useAuth();
  const { rate } = useRate();
  const links = LINKS[user.role] ?? [];

  return (
    <header className="sticky top-0 z-30">
      <div className="bg-ink">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
          <Logo onDark />

          <nav className="ml-4 hidden items-center gap-1 md:flex" aria-label="Principal">
            {links.map((l) => (
              <NavItem key={l.to} {...l} />
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            <div
              className="flex items-center gap-2 rounded-xl border-2 border-hazard px-3 py-1.5 text-paper"
              title="Tasa del día vigente"
            >
              <Coins size={16} className="text-hazard" aria-hidden="true" />
              <span className="text-xs text-paper/60 hidden sm:inline">Tasa</span>
              <span className="font-display text-sm font-bold tabular-nums">
                1 $ = {fmtRate(rate)} Bs
              </span>
            </div>

            <div className="hidden text-right leading-tight lg:block">
              <p className="text-sm font-semibold text-paper">{user.name}</p>
              <p className="text-xs text-paper/60">
                {user.role === 'organizador' ? 'Organización' : user.stand_name}
              </p>
            </div>

            <button
              type="button"
              onClick={logout}
              className="grid h-9 w-9 place-items-center rounded-lg text-paper/80 hover:bg-white/10 hover:text-paper cursor-pointer"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-2 md:hidden" aria-label="Principal móvil">
          {links.map((l) => (
            <NavItem key={l.to} {...l} />
          ))}
        </nav>
      </div>
      <div className="hazard-stripes h-2" aria-hidden="true" />
    </header>
  );
}
