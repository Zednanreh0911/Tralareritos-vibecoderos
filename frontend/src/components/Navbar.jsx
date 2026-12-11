import { Link, NavLink } from 'react-router-dom';
import { ChartColumn, Coins, LogOut, Package, ShoppingCart, Store } from 'lucide-react';
import Logo from './Logo.jsx';
import { homePathFor, useAuth } from '../context/AuthContext.jsx';
import { useRate } from '../context/RateContext.jsx';
import { fmtRate } from '../utils/format.js';
import ConnectionBadge from './offline/ConnectionBadge.jsx';
import OfflineBanner from './offline/OfflineBanner.jsx';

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
        `flex items-center gap-2 rounded-brand-sm px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors ${
          isActive ? 'bg-helmet text-ink' : 'text-sky-soft hover:bg-white/10 hover:text-white'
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
      <div className="bg-navy-950">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-2 py-2 sm:gap-4 sm:px-4">
          <Link to={homePathFor(user)} className="shrink-0" aria-label="Inicio">
            <Logo className="h-9 w-auto sm:h-[60px]" />
          </Link>

          <nav className="ml-2 hidden items-center gap-1 lg:flex" aria-label="Principal">
            {links.map((l) => (
              <NavItem key={l.to} {...l} />
            ))}
          </nav>

          <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:gap-3">
            <ConnectionBadge />
            <div
              className="flex items-center gap-1.5 rounded-brand-md border-2 border-navy-800 bg-navy-900 px-2 py-1.5 text-white sm:gap-2 sm:px-3"
              title="Tasa del día vigente"
            >
              <Coins size={16} className="hidden text-helmet sm:block" aria-hidden="true" />
              <span className="hidden text-xs text-sky-soft sm:inline">Tasa</span>
              <span className="font-display text-xs whitespace-nowrap tabular-nums sm:text-sm">
                <span className="hidden sm:inline">1 $ = </span>{fmtRate(rate)} Bs
              </span>
            </div>

            <div className="hidden text-right leading-tight xl:block">
              <p className="text-sm font-semibold text-white">{user.name}</p>
              <p className="text-xs text-sky-soft">
                {user.role === 'organizador' ? 'Organización' : user.stand_name}
              </p>
            </div>

            <button
              type="button"
              onClick={logout}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-brand-sm text-sky-soft hover:bg-white/10 hover:text-white cursor-pointer"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-2 lg:hidden" aria-label="Principal móvil">
          {links.map((l) => (
            <NavItem key={l.to} {...l} />
          ))}
        </nav>
      </div>
      <div className="accent-bar h-1" aria-hidden="true" />
      <OfflineBanner />
    </header>
  );
}
