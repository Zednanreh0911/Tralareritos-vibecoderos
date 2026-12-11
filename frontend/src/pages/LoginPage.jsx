import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowRight, Cake, Candy, Donut, Eye, EyeOff, Footprints, Gamepad2, Image, Layers, LoaderCircle,
  Megaphone, Ticket, TriangleAlert,
} from 'lucide-react';
import Logo from '../components/Logo.jsx';
import { homePathFor, useAuth } from '../context/AuthContext.jsx';
import { NetworkError, USE_MOCKS } from '../api/client.js';

// Lo que se encuentra en la feria: decora el panel de bienvenida
const STICKERS = [
  { label: 'Donas', icon: Donut, bg: 'bg-bubble text-ink', rot: '-rotate-6' },
  { label: 'Pósters', icon: Image, bg: 'bg-sky text-ink', rot: 'rotate-3' },
  { label: 'Zona gamer', icon: Gamepad2, bg: 'bg-grape text-white', rot: '-rotate-2' },
  { label: 'Cartas', icon: Layers, bg: 'bg-mint text-ink', rot: 'rotate-6' },
  { label: 'Pasteles', icon: Cake, bg: 'bg-hazard text-ink', rot: '-rotate-3' },
  { label: 'Chucherías', icon: Candy, bg: 'bg-coral text-white', rot: 'rotate-2' },
  { label: 'Calcetines', icon: Footprints, bg: 'bg-paper text-ink', rot: '-rotate-6' },
  { label: 'Eventos', icon: Ticket, bg: 'bg-hazard text-ink', rot: 'rotate-4' },
  { label: 'Stands', icon: Megaphone, bg: 'bg-sky text-ink', rot: '-rotate-2' },
];

// Mismos usuarios que el seed del backend (contrato, sección 8)
const DEMO_USERS = [
  { label: 'Organización', email: 'organizador@feria.com' },
  { label: 'Arepas La Gocha', email: 'arepas@feria.com' },
  { label: 'Artesanía Andina', email: 'artesania@feria.com' },
];

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (user) return <Navigate to={homePathFor(user)} replace />;

  async function doLogin(e, p) {
    setError('');
    setLoading(true);
    try {
      const u = await login(e, p);
      navigate(homePathFor(u), { replace: true });
    } catch (err) {
      setError(
        err instanceof NetworkError
          ? 'No hay conexión con el servidor. Revisa el internet e intenta de nuevo.'
          : err.message,
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      {/* Panel de bienvenida */}
      <section className="relative flex flex-col overflow-hidden bg-ink px-6 py-8 sm:px-10 lg:py-10">
        <Logo onDark size="lg" />

        <div className="my-10 lg:my-auto">
          <p className="sticker mb-5 bg-hazard text-ink">
            <Ticket size={16} aria-hidden="true" /> Edición 2026
          </p>
          <h1 className="max-w-xl text-4xl font-extrabold leading-[1.05] text-paper sm:text-5xl xl:text-6xl">
            Vende rápido.
            <br />
            <span className="text-hazard">Cobra en $ y Bs.</span>
            <br />
            Cuadra la caja.
          </h1>
          <p className="mt-5 max-w-md text-paper/70">
            La caja de los emprendedores de la feria: inventario, cobro con pagos combinados,
            vuelto mixto y reporte del día.
          </p>

          <ul className="mt-8 flex max-w-xl flex-wrap gap-3" aria-label="Lo que encuentras en la feria">
            {STICKERS.map(({ label, icon: Icon, bg, rot }) => (
              <li key={label} className={`sticker ${bg} ${rot}`}>
                <Icon size={16} strokeWidth={2.4} aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
        </div>

        <div className="hazard-stripes absolute inset-x-0 bottom-0 h-3" aria-hidden="true" />
      </section>

      {/* Formulario */}
      <section className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-md">
          <form
            className="card p-6 sm:p-8"
            onSubmit={(ev) => {
              ev.preventDefault();
              doLogin(email, password);
            }}
          >
            <h2 className="text-3xl font-extrabold">Entrar</h2>
            <p className="mt-1 mb-6 text-ink-soft">Usa la cuenta de tu stand o de la organización.</p>

            <label className="label" htmlFor="email">Correo</label>
            <input
              id="email"
              type="email"
              className="input mb-4"
              placeholder="tu-stand@feria.com"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <label className="label" htmlFor="password">Contraseña</label>
            <div className="relative mb-5">
              <input
                id="password"
                type={showPass ? 'text' : 'password'}
                className="input pr-12"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute inset-y-0 right-0 grid w-12 place-items-center text-ink-soft hover:text-ink cursor-pointer"
                aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            {error && (
              <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl border-2 border-danger bg-danger-bg px-3 py-2.5 text-sm font-medium text-danger">
                <TriangleAlert size={18} className="mt-px shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}

            <button type="submit" className="btn btn-primary w-full py-3 text-base" disabled={loading}>
              {loading ? <LoaderCircle size={20} className="animate-spin" /> : <>Entrar <ArrowRight size={18} /></>}
            </button>
          </form>

          {USE_MOCKS && (
            <div className="mt-6 rounded-2xl border-2 border-dashed border-ink/40 p-4">
              <p className="mb-3 text-sm font-semibold text-ink-soft">
                Modo demo (datos simulados) · entrar como:
              </p>
              <div className="flex flex-wrap gap-2">
                {DEMO_USERS.map((d) => (
                  <button
                    key={d.email}
                    type="button"
                    className="btn btn-ghost px-3 py-1.5 text-sm"
                    disabled={loading}
                    onClick={() => doLogin(d.email, 'feria123')}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
