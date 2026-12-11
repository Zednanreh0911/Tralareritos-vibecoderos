import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowRight, Cake, Candy, Check, Donut, Eye, EyeOff, Footprints, Gamepad2, Image, Layers, LoaderCircle,
  Megaphone, Ticket, TriangleAlert,
} from 'lucide-react';
import Logo from '../components/Logo.jsx';
import { homePathFor, useAuth } from '../context/AuthContext.jsx';
import { NetworkError, USE_MOCKS } from '../api/client.js';

// Lo que se encuentra en la feria. Solo colores de la paleta oficial;
// sobre naranja siempre texto tinta (regla de contraste del manual).
const FAIR_TAGS = [
  { label: 'Donas', icon: Donut, cls: 'bg-helmet text-ink' },
  { label: 'Pósters', icon: Image, cls: 'bg-sky text-ink' },
  { label: 'Zona gamer', icon: Gamepad2, cls: 'bg-cream text-ink' },
  { label: 'Cartas', icon: Layers, cls: 'bg-white text-ink' },
  { label: 'Pasteles', icon: Cake, cls: 'bg-helmet text-ink' },
  { label: 'Chucherías', icon: Candy, cls: 'bg-sky text-ink' },
  { label: 'Calcetines', icon: Footprints, cls: 'bg-cream text-ink' },
  { label: 'Eventos', icon: Ticket, cls: 'bg-white text-ink' },
  { label: 'Stands', icon: Megaphone, cls: 'bg-helmet text-ink' },
];

// Engranaje del icono oficial (mismo polígono), solo como decoración de fondo
const GEAR_POINTS =
  '382.9,239.4 405.4,242.5 405.4,269.5 382.9,272.6 374.2,305.1 392.1,319 378.6,342.4 357.6,333.8 333.8,357.6 342.4,378.6 319,392.1 305.1,374.2 272.6,382.9 269.5,405.4 242.5,405.4 239.4,382.9 206.9,374.2 193,392.1 169.6,378.6 178.2,357.6 154.4,333.8 133.4,342.4 119.9,319 137.8,305.1 129.1,272.6 106.6,269.5 106.6,242.5 129.1,239.4 137.8,206.9 119.9,193 133.4,169.6 154.4,178.2 178.2,154.4 169.6,133.4 193,119.9 206.9,137.8 239.4,129.1 242.5,106.6 269.5,106.6 272.6,129.1 305.1,137.8 319,119.9 342.4,133.4 333.8,154.4 357.6,178.2 378.6,169.6 392.1,193 374.2,206.9';

function Gear({ className = '', reverse = false, spin = '40s' }) {
  return (
    <svg
      viewBox="100 100 312 312"
      className={`${reverse ? 'anim-spin-slow-rev' : 'anim-spin-slow'} ${className}`}
      style={{ '--spin': spin }}
      aria-hidden="true"
    >
      <polygon points={GEAR_POINTS} fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round" />
      <circle cx="256" cy="256" r="62" fill="none" stroke="currentColor" strokeWidth="5" />
      <circle cx="256" cy="256" r="18" fill="currentColor" />
    </svg>
  );
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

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
  // Al entrar: telón naranja/marino que se abre desde el botón y luego navega
  const [leaving, setLeaving] = useState(null);
  const panelRef = useRef(null);
  const buttonRef = useRef(null);
  const formRef = useRef(null);

  // Paralaje suave de engranajes y mascota con el mouse (sin re-render)
  useEffect(() => {
    const el = panelRef.current;
    if (!el || prefersReducedMotion()) return undefined;
    let frame = 0;
    const onMove = (ev) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', ((ev.clientX - r.left) / r.width - 0.5).toFixed(3));
        el.style.setProperty('--my', ((ev.clientY - r.top) / r.height - 0.5).toFixed(3));
      });
    };
    window.addEventListener('pointermove', onMove);
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, []);

  // Mientras se entra (loading) o corre el telón (leaving), no redirigir todavía
  if (user && !loading && !leaving) return <Navigate to={homePathFor(user)} replace />;

  async function doLogin(e, p) {
    setError('');
    setLoading(true);
    try {
      const u = await login(e, p);
      const go = () => navigate(homePathFor(u), { replace: true });
      if (prefersReducedMotion()) {
        go();
        return;
      }
      // El telón se abre desde el botón de entrar
      const b = buttonRef.current?.getBoundingClientRect();
      const origin = b
        ? { wx: `${((b.left + b.width / 2) / window.innerWidth) * 100}%`, wy: `${((b.top + b.height / 2) / window.innerHeight) * 100}%` }
        : {};
      setLeaving({ user: u, ...origin });
      setTimeout(go, 750);
    } catch (err) {
      setError(
        err instanceof NetworkError
          ? 'No hay conexión con el servidor. Revisa el internet e intenta de nuevo.'
          : err.message,
      );
      // Sacudir el formulario (reinicia la animación sin volver a montarlo)
      const f = formRef.current;
      if (f) {
        f.classList.remove('anim-card-in', 'anim-shake');
        void f.offsetWidth;
        f.classList.add('anim-shake');
      }
    } finally {
      setLoading(false);
    }
  }

  const parallax = (depth) => ({
    transform: `translate3d(calc(var(--mx, 0) * ${depth}px), calc(var(--my, 0) * ${depth}px), 0)`,
    transition: 'transform 0.25s ease-out',
  });

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.15fr_1fr]">
      {/* Panel de bienvenida */}
      <section ref={panelRef} className="navy-panel relative isolate flex flex-col overflow-hidden px-6 pt-6 pb-10 sm:px-10 lg:py-10">
        {/* Engranajes que giran al fondo */}
        <div className="pointer-events-none absolute -top-24 -right-24 -z-10 text-sky-soft/15" style={parallax(-30)}>
          <Gear className="h-80 w-80 sm:h-[26rem] sm:w-[26rem]" spin="60s" />
        </div>
        <div className="pointer-events-none absolute top-56 -right-10 -z-10 text-helmet/25 sm:top-72" style={parallax(-50)}>
          <Gear className="h-36 w-36 sm:h-44 sm:w-44" spin="26s" reverse />
        </div>
        <div className="pointer-events-none absolute -bottom-28 -left-24 -z-10 text-sky-soft/10" style={parallax(-20)}>
          <Gear className="h-72 w-72" spin="80s" reverse />
        </div>

        {/* Mascota flotando (escritorio) */}
        <div className="pointer-events-none absolute right-8 bottom-10 -z-10 hidden xl:block" style={parallax(25)}>
          <div className="anim-pop" style={{ '--d': '900ms' }}>
            <img
              src="/brand/industrial-week-icono.svg"
              alt=""
              className="anim-bob h-56 w-56 drop-shadow-[8px_10px_0_rgb(10_20_36_/_0.6)] 2xl:h-64 2xl:w-64"
              draggable="false"
            />
          </div>
        </div>

        <div className="anim-rise self-start">
          <Logo className="h-20 w-auto sm:h-24" />
          <p className="mt-1 text-[11px] font-semibold text-sky-soft tracking-brand sm:text-xs">
            INGENIERÍA · INNOVACIÓN · INDUSTRIA
          </p>
        </div>

        <div className="mt-8 lg:my-auto">
          <p className="tag anim-pop mb-5 bg-helmet text-ink" style={{ '--d': '150ms' }}>
            <Ticket size={14} aria-hidden="true" /> Edición 2026 · Feria de emprendedores
          </p>
          <h1 className="max-w-2xl text-[2.1rem] leading-[1.05] text-white sm:text-5xl xl:text-[3.4rem]">
            <span className="reveal-line"><span style={{ '--d': '250ms' }}>Vende rápido.</span></span>
            <span className="reveal-line">
              <span className="text-helmet" style={{ '--d': '400ms' }}>Cobra en $ y Bs.</span>
            </span>
            <span className="reveal-line">
              <span style={{ '--d': '550ms' }}>
                Cuadra la <span className="draw-underline pb-1" style={{ '--d': '1200ms' }}>caja</span>.
              </span>
            </span>
          </h1>
          <p className="anim-rise mt-5 max-w-md text-sky-soft" style={{ '--d': '750ms' }}>
            La caja de los emprendedores de la feria: inventario, cobro con pagos combinados,
            vuelto mixto y reporte del día.
          </p>

          <ul className="mt-8 hidden max-w-xl flex-wrap gap-2.5 sm:flex" aria-label="Lo que encuentras en la feria">
            {FAIR_TAGS.map(({ label, icon: Icon, cls }, i) => (
              <li
                key={label}
                className={`tag tag-float cursor-default ${cls}`}
                style={{ '--d': `${900 + i * 70}ms`, '--tilt': `${i % 2 ? -1.5 : 1.5}deg` }}
              >
                <Icon size={14} strokeWidth={2.6} aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
        </div>

        <div className="hazard-tape absolute inset-x-0 bottom-0 h-2.5 border-t-2 border-ink" aria-hidden="true" />
      </section>

      {/* Formulario */}
      <section className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-md">
          <form
            ref={formRef}
            className="card anim-card-in p-6 sm:p-8"
            onSubmit={(ev) => {
              ev.preventDefault();
              doLogin(email, password);
            }}
          >
            <h2 className="anim-rise text-3xl" style={{ '--d': '450ms' }}>Entrar</h2>
            <p className="anim-rise mt-1 mb-6 text-muted" style={{ '--d': '520ms' }}>Usa la cuenta de tu stand o de la organización.</p>

            <div className="anim-rise" style={{ '--d': '600ms' }}>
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
            </div>

            <div className="anim-rise" style={{ '--d': '680ms' }}>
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
                className="absolute inset-y-0 right-0 grid w-12 place-items-center text-muted hover:text-ink cursor-pointer"
                aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            </div>

            {error && (
              <p role="alert" className="anim-pop mb-4 flex items-start gap-2 rounded-brand-md border-2 border-danger bg-danger-bg px-3 py-2.5 text-sm font-medium text-danger">
                <TriangleAlert size={18} className="mt-px shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}

            <div className="anim-rise" style={{ '--d': '760ms' }}>
              <button
                ref={buttonRef}
                type="submit"
                className={`btn btn-primary btn-shine group w-full py-3 text-base disabled:opacity-100 ${loading ? 'hazard-tape' : ''} ${
                  leaving ? 'bg-ok! text-white' : ''
                }`}
                disabled={loading || !!leaving}
              >
                {leaving ? (
                  <>
                    <Check size={20} strokeWidth={3} className="anim-pop" /> ¡Adentro!
                  </>
                ) : loading ? (
                  <span className="grid h-8 w-8 place-items-center rounded-full border-2 border-ink bg-white">
                    <LoaderCircle size={18} className="animate-spin" />
                  </span>
                ) : (
                  <>
                    Entrar <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" />
                  </>
                )}
              </button>
            </div>
          </form>

          {USE_MOCKS && (
            <div className="anim-rise mt-6 rounded-brand-md border-2 border-dashed border-navy-800/40 bg-white/60 p-4" style={{ '--d': '900ms' }}>
              <p className="mb-3 text-sm font-semibold text-muted">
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

      {/* Telón de entrada */}
      {leaving && (
        <div
          className="login-wipe navy-panel fixed inset-0 z-[60] grid place-items-center overflow-hidden"
          style={{ '--wx': leaving.wx, '--wy': leaving.wy }}
          role="status"
        >
          <div className="pointer-events-none absolute -top-32 -left-32 text-sky-soft/15">
            <Gear className="h-[30rem] w-[30rem]" spin="8s" />
          </div>
          <div className="pointer-events-none absolute -right-24 -bottom-24 text-helmet/30">
            <Gear className="h-80 w-80" spin="6s" reverse />
          </div>
          <div className="flex flex-col items-center px-6 text-center">
            <img
              src="/brand/industrial-week-icono.svg"
              alt=""
              className="anim-pop h-36 w-36 drop-shadow-[6px_8px_0_rgb(10_20_36_/_0.6)] sm:h-44 sm:w-44"
              style={{ '--d': '180ms' }}
              draggable="false"
            />
            <p className="anim-rise mt-4 font-display text-3xl text-white uppercase sm:text-5xl" style={{ '--d': '280ms' }}>
              {leaving.user.role === 'organizador' ? '¡Bienvenido!' : '¡A vender!'}
            </p>
            <p className="anim-rise mt-2 font-semibold text-sky-soft" style={{ '--d': '360ms' }}>
              {leaving.user.stand_name ?? leaving.user.name}
            </p>
          </div>
          <div className="hazard-tape absolute inset-x-0 bottom-0 h-3 border-t-2 border-ink" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
