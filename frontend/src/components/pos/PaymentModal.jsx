import { useMemo, useState } from 'react';
import { ArrowLeft, Banknote, CircleCheck, CloudOff, DollarSign, LoaderCircle, Smartphone, Trash2 } from 'lucide-react';
import Modal from '../Modal.jsx';
import Notice from '../Notice.jsx';
import { saveSale } from '../../services/sales.js';
import { ApiError, NetworkError } from '../../api/client.js';
import { useRate } from '../../context/RateContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { centsToInput, fmtRate, parseAmountInput } from '../../utils/format.js';
import { uuid } from '../../utils/uuid.js';
import { METHODS } from '../../utils/paymentMethods.js';
import { isValidBankCode } from '../../utils/banks.js';
import { useBanks } from '../../hooks/useBanks.js';
import {
  METHOD_CURRENCY, TOLERANCE_BS_CENTS, bsToUsd, checkPayments, computeTotals, fmtBs, fmtUsd, usdToBs,
} from '../../utils/money.js';

const REF_RE = /^\d{4,20}$/;

// Monto en $ equivalente a `bs` céntimos. Se redondea normal (ej. vuelto de $2, no $1,99);
// solo si ese redondeo rompe el cuadre se ajusta: hacia arriba al cobrar, hacia abajo al dar vuelto.
function usdFor(bs, rateE4, mode) {
  const rounded = bsToUsd(bs, rateE4);
  if (Math.abs(usdToBs(rounded, rateE4) - bs) <= TOLERANCE_BS_CENTS) return rounded;
  return mode === 'in'
    ? Math.floor((bs * 10000 + rateE4 - 1) / rateE4)
    : Math.floor((bs * 10000) / rateE4);
}

let lineSeq = 0;
const newLine = (direction, method, amountCents) => ({
  key: ++lineSeq,
  direction,
  method,
  amount: amountCents ? centsToInput(amountCents) : '',
  reference: '',
  bank: '',
});

/**
 * Cobro de una venta. Se monta de nuevo en cada apertura (key en el padre):
 * congela la tasa y genera el client_sale_id UNA vez, así reintentar nunca duplica.
 * items: [{ product, quantity }]
 */
// Confeti con los colores de la marca (solo CSS; posiciones fijas, sin azar en el render)
const CONFETTI_COLORS = ['#f5861f', '#5aa8f5', '#ffcf8a', '#2f7fd6', '#ffffff', '#e8670f'];
const CONFETTI = Array.from({ length: 22 }, (_, i) => {
  const angle = (i / 22) * Math.PI * 2 + (i % 3) * 0.3;
  const dist = 90 + ((i * 37) % 70);
  return {
    x: `${Math.round(Math.cos(angle) * dist * 1.25)}px`,
    y: `${Math.round(Math.sin(angle) * dist - 40 + ((i * 13) % 50))}px`,
    r: `${((i * 97) % 720) - 360}deg`,
    d: `${120 + (i % 5) * 25}ms`,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    round: i % 4 === 0,
  };
});

function Confetti() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {CONFETTI.map((c, i) => (
        <span
          key={i}
          className="confetti-piece"
          style={{
            '--x': c.x, '--y': c.y, '--r': c.r, '--d': c.d,
            background: c.color,
            borderRadius: c.round ? '999px' : undefined,
            width: c.round ? '10px' : undefined,
            height: c.round ? '10px' : undefined,
          }}
        />
      ))}
    </div>
  );
}

export default function PaymentModal({ items, onClose, onSaved, onStale }) {
  const { rate, rateE4 } = useRate();
  const { user } = useAuth();
  const banks = useBanks();
  const [frozen] = useState(() => ({ rate, rateE4, clientSaleId: uuid() }));
  const [lines, setLines] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null); // { text, stale?: boolean }
  const [refErrors, setRefErrors] = useState({}); // key -> mensaje
  const [done, setDone] = useState(null);

  const saleItems = useMemo(
    () => items.map(({ product, quantity }) => ({
      product_id: product.id,
      quantity,
      unit_price_usd_cents: product.price_usd_cents,
    })),
    [items],
  );
  const totals = useMemo(() => computeTotals(saleItems, frozen.rateE4), [saleItems, frozen.rateE4]);

  // Líneas con monto válido, en formato del contrato
  const parsed = lines.map((l) => {
    const amount_cents = parseAmountInput(l.amount);
    return { ...l, amount_cents, currency: METHOD_CURRENCY[l.method] };
  });
  const payments = parsed.filter((l) => l.amount_cents > 0);
  const check = checkPayments(totals.total_bs_cents, payments, frozen.rateE4);
  const { diff_bs: diff, ok: TOL_OK } = check;
  const missingBs = !TOL_OK && diff < 0 ? -diff : 0;
  const extraBs = !TOL_OK && diff > 0 ? diff : 0;

  // Validaciones por línea
  const lineIssues = {};
  const refsSeen = new Map();
  for (const l of parsed) {
    if (l.amount !== '' && !(l.amount_cents > 0)) lineIssues[l.key] = 'Monto inválido';
    if (l.method === 'PAGO_MOVIL' && l.direction === 'IN') {
      const ref = l.reference.trim();
      if (!REF_RE.test(ref)) lineIssues[l.key] = lineIssues[l.key] ?? 'Referencia de 4 a 20 dígitos';
      else if (refsSeen.has(ref)) lineIssues[l.key] = 'Referencia repetida en esta venta';
      refsSeen.set(ref, l.key);
    }
    // Banco: obligatorio al cobrar por Pago Móvil; en un vuelto es opcional (contrato §4)
    if (l.method === 'PAGO_MOVIL') {
      if (l.direction === 'IN' && !l.bank) lineIssues[l.key] = lineIssues[l.key] ?? 'Elige el banco del Pago Móvil';
      else if (l.bank && !isValidBankCode(l.bank, banks)) lineIssues[l.key] = lineIssues[l.key] ?? 'Banco no válido';
    }
  }
  const hasIn = payments.some((p) => p.direction === 'IN');
  const canConfirm = TOL_OK && hasIn && Object.keys(lineIssues).length === 0
    && Object.keys(refErrors).length === 0 && lines.every((l) => l.amount !== '') && !saving;

  // --- Acciones ---
  function addIn(method) {
    const amount = METHOD_CURRENCY[method] === 'USD' ? usdFor(missingBs, frozen.rateE4, 'in') : missingBs;
    setLines((ls) => [...ls, newLine('IN', method, amount)]);
  }
  function addChange(method) {
    const amount = METHOD_CURRENCY[method] === 'USD' ? usdFor(extraBs, frozen.rateE4, 'change') : extraBs;
    if (amount <= 0) return;
    setLines((ls) => [...ls, newLine('CHANGE', method, amount)]);
  }
  function update(key, patch) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    if ('reference' in patch) setRefErrors(({ [key]: _drop, ...rest }) => rest);
    setError(null);
  }
  const remove = (key) => {
    setLines((ls) => ls.filter((l) => l.key !== key));
    setRefErrors(({ [key]: _drop, ...rest }) => rest);
  };

  async function confirm() {
    setSaving(true);
    setError(null);
    const saleInput = {
      client_sale_id: frozen.clientSaleId,
      rate_applied: frozen.rate,
      sold_at: new Date().toISOString(),
      items: saleItems,
      payments: payments.map((p) => ({
        direction: p.direction,
        method: p.method,
        currency: p.currency,
        amount_cents: p.amount_cents,
        ...(p.method === 'PAGO_MOVIL' && p.reference.trim() && { reference_code: p.reference.trim() }),
        ...(p.method === 'PAGO_MOVIL' && p.bank && { bank_code: p.bank }),
      })),
    };
    try {
      const result = await saveSale(user.id, saleInput, {
        total_usd_cents: totals.total_usd_cents,
        total_bs_cents: totals.total_bs_cents,
        items: items.map(({ product, quantity }) => ({ name: product.name, quantity })),
      });
      onSaved(result);
      setDone({ result, totals, change: payments.filter((p) => p.direction === 'CHANGE') });
    } catch (err) {
      if (err instanceof NetworkError) {
        setError({ text: 'Sin conexión con el servidor: la venta todavía NO se guardó. Reintenta; no se va a duplicar.' });
      } else if (err instanceof ApiError && err.code === 'DUPLICATE_PAGO_MOVIL') {
        const ref = err.details?.reference_code;
        const line = parsed.find((l) => l.method === 'PAGO_MOVIL' && l.direction === 'IN' && l.reference.trim() === ref);
        if (line) setRefErrors((r) => ({ ...r, [line.key]: err.message }));
        setError({ text: `¡Atención! ${err.message.replace(/\.+$/, '')}. Pide al cliente el comprobante correcto.` });
      } else if (err instanceof ApiError && ['STOCK_INSUFICIENTE', 'PRICE_CHANGED', 'NOT_FOUND'].includes(err.code)) {
        onStale();
        setError({ text: `${err.message}. Se actualizó la lista de productos: revisa el carrito.`, stale: true });
      } else {
        setError({ text: err.message });
      }
    } finally {
      setSaving(false);
    }
  }

  // --- Venta registrada ---
  if (done) {
    const changeText = done.change.length
      ? done.change.map((c) => (c.currency === 'USD' ? fmtUsd(c.amount_cents) : `${fmtBs(c.amount_cents)} (${METHODS[c.method].short})`)).join(' + ')
      : null;
    const offline = done.result.offline;
    return (
      <Modal open onClose={onClose} title={offline ? 'Venta guardada sin conexión' : 'Venta registrada'} size="sm">
        <div className="relative flex flex-col items-center text-center">
          {!offline && <Confetti />}
          <div className="relative">
            <span
              className={`ring-pulse absolute inset-0 rounded-full border-4 ${offline ? 'border-warn' : 'border-ok'}`}
              aria-hidden="true"
            />
            <div
              className={`anim-stamp relative grid h-16 w-16 place-items-center rounded-full border-2 border-ink shadow-hard-sm ${
                offline ? 'bg-warn-bg text-warn' : 'bg-ok-bg text-ok'
              }`}
            >
              {offline ? <CloudOff size={32} /> : <CircleCheck size={34} />}
            </div>
          </div>
          <p className="anim-rise mt-4 font-display text-4xl tabular-nums" style={{ '--d': '250ms' }}>{fmtUsd(done.totals.total_usd_cents)}</p>
          <p className="text-muted tabular-nums">{fmtBs(done.totals.total_bs_cents)}</p>
          {offline && (
            <p className="mt-2 text-sm font-semibold text-warn">
              Quedó guardada en este equipo y se enviará sola cuando vuelva el internet. El stock ya se descontó.
            </p>
          )}
          {done.result.already_existed && (
            <p className="mt-2 text-sm text-muted">Esta venta ya estaba registrada; no se duplicó.</p>
          )}
          <div className="anim-pop mt-5 w-full rounded-brand-md border-2 border-ink bg-cream/60 px-4 py-3" style={{ '--d': '400ms' }}>
            <p className="text-xs font-bold uppercase text-muted">Vuelto a entregar</p>
            <p className="mt-0.5 font-display text-xl tabular-nums">{changeText ?? 'Sin vuelto'}</p>
          </div>
          <button type="button" className="btn btn-primary btn-shine mt-5 w-full py-3 text-base" onClick={onClose} data-autofocus>
            Nueva venta
          </button>
        </div>
      </Modal>
    );
  }

  const inLines = parsed.filter((l) => l.direction === 'IN');
  const changeLines = parsed.filter((l) => l.direction === 'CHANGE');
  const changeUsdPossible = usdFor(extraBs, frozen.rateE4, 'change') > 0;

  return (
    <Modal open onClose={onClose} title="Cobrar" size="lg" dismissable={!saving}>
      {/* Total */}
      <div className="navy-panel -mx-5 -mt-5 mb-5 flex flex-wrap items-end justify-between gap-3 px-5 py-4 text-white">
        <div>
          <p className="text-xs font-semibold uppercase text-sky-soft">Total a pagar</p>
          <p className="font-display text-4xl text-helmet tabular-nums">{fmtUsd(totals.total_usd_cents)}</p>
        </div>
        <div className="text-right">
          <p className="font-display text-2xl tabular-nums">{fmtBs(totals.total_bs_cents)}</p>
          <p className="text-xs text-sky-soft">Tasa congelada: {fmtRate(frozen.rate)} Bs/$</p>
        </div>
      </div>

      {/* Pagos recibidos */}
      <section aria-labelledby="pagos-in">
        <h3 id="pagos-in" className="mb-2 text-base">Pagos recibidos</h3>
        <div className="grid gap-2">
          {inLines.map((l) => (
            <PaymentLine
              key={l.key}
              line={l}
              rateE4={frozen.rateE4}
              banks={banks}
              issue={refErrors[l.key] ?? lineIssues[l.key]}
              onChange={(patch) => update(l.key, patch)}
              onRemove={() => remove(l.key)}
            />
          ))}
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {Object.entries(METHODS).map(([m, meta]) => (
            <button
              key={m}
              type="button"
              className="btn btn-ghost flex-col gap-0.5 px-2 py-2 text-sm sm:flex-row sm:gap-2"
              onClick={() => addIn(m)}
            >
              <meta.icon size={18} aria-hidden="true" />
              <span>{inLines.length === 0 ? meta.label : `+ ${meta.short}`}</span>
            </button>
          ))}
        </div>
        {inLines.length === 0 && (
          <p className="mt-2 text-sm text-muted">Toca cómo paga el cliente: se llena con el monto exacto y lo puedes cambiar (ej. si entrega un billete de $10).</p>
        )}
      </section>

      {/* Estado del cuadre */}
      <div className="my-5">
        {inLines.length === 0 ? null : TOL_OK ? (
          <Notice type="ok" title="Cuadrado">Pagos y vuelto coinciden con el total.</Notice>
        ) : missingBs > 0 ? (
          <Notice type="warn" title="Falta por cobrar">
            <span className="tabular-nums">{fmtUsd(usdFor(missingBs, frozen.rateE4, 'in'))} · {fmtBs(missingBs)}</span>
          </Notice>
        ) : (
          <Notice type="info" title="El cliente pagó de más: entrega vuelto">
            <span className="tabular-nums">{fmtUsd(usdFor(extraBs, frozen.rateE4, 'change'))} · {fmtBs(extraBs)}</span>
          </Notice>
        )}
      </div>

      {/* Vuelto */}
      {(changeLines.length > 0 || extraBs > 0) && (
        <section aria-labelledby="vuelto" className="mb-5">
          <h3 id="vuelto" className="mb-2 text-base">Vuelto a entregar</h3>
          <div className="grid gap-2">
            {changeLines.map((l) => (
              <PaymentLine
                key={l.key}
                line={l}
                rateE4={frozen.rateE4}
                banks={banks}
                issue={lineIssues[l.key]}
                onChange={(patch) => update(l.key, patch)}
                onRemove={() => remove(l.key)}
              />
            ))}
          </div>
          {extraBs > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => addChange('DIVISA_USD')} disabled={!changeUsdPossible}>
                <DollarSign size={16} /> Vuelto en $
              </button>
              <button type="button" className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => addChange('EFECTIVO_BS')}>
                <Banknote size={16} /> Completar restante en Bs
              </button>
              <button type="button" className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => addChange('PAGO_MOVIL')}>
                <Smartphone size={16} /> Restante por Pago Móvil
              </button>
            </div>
          )}
        </section>
      )}

      {error && (
        <Notice
          type={error.stale ? 'warn' : 'danger'}
          className="mb-4"
          action={error.stale && (
            <button type="button" className="btn btn-ghost px-3 py-1 text-sm" onClick={onClose}>
              <ArrowLeft size={14} /> Al carrito
            </button>
          )}
        >
          {error.text}
        </Notice>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Volver</button>
        <button type="button" className="btn btn-primary px-6 py-3 text-base" onClick={confirm} disabled={!canConfirm}>
          {saving ? <LoaderCircle size={20} className="animate-spin" /> : 'Confirmar venta'}
        </button>
      </div>
    </Modal>
  );
}

function PaymentLine({ line, rateE4, banks, issue, onChange, onRemove }) {
  const meta = METHODS[line.method];
  const isUsd = line.currency === 'USD';
  const needsRef = line.method === 'PAGO_MOVIL' && line.direction === 'IN';
  const id = `line-${line.key}`;

  return (
    <div className={`rounded-brand-md border-2 bg-white p-3 ${issue ? 'border-danger' : 'border-line'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${meta.cls}`}>
          <meta.icon size={14} aria-hidden="true" /> {meta.label}
        </span>
        <div className="relative ml-auto w-40">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-bold text-muted">
            {isUsd ? '$' : 'Bs'}
          </span>
          <input
            id={`${id}-amount`}
            inputMode="decimal"
            className={`input py-2 text-right font-display tabular-nums ${isUsd ? 'pl-7' : 'pl-9'}`}
            value={line.amount}
            onChange={(e) => onChange({ amount: e.target.value })}
            onFocus={(e) => e.target.select()}
            aria-label={`Monto ${meta.label}`}
          />
        </div>
        <button type="button" onClick={onRemove} className="grid h-9 w-9 place-items-center rounded-brand-sm text-muted hover:bg-danger-bg hover:text-danger cursor-pointer" aria-label="Quitar">
          <Trash2 size={16} />
        </button>
      </div>

      {isUsd && line.amount_cents > 0 && (
        <p className="mt-1 text-right text-xs text-muted tabular-nums">= {fmtBs(usdToBs(line.amount_cents, rateE4))}</p>
      )}

      {line.method === 'PAGO_MOVIL' && (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <input
            inputMode="numeric"
            className="input py-2 tabular-nums"
            placeholder={needsRef ? 'N° de referencia *' : 'Referencia (opcional)'}
            value={line.reference}
            onChange={(e) => onChange({ reference: e.target.value.replace(/\D/g, '') })}
            aria-label="Número de referencia"
            maxLength={20}
          />
          <select
            className={`input py-2 ${line.bank ? '' : 'text-muted'}`}
            value={line.bank}
            onChange={(e) => onChange({ bank: e.target.value })}
            aria-label={needsRef ? 'Banco' : 'Banco (opcional)'}
          >
            <option value="">{needsRef ? 'Banco *' : 'Banco (opcional)'}</option>
            {banks.map((b) => (
              <option key={b.code} value={b.code}>{b.code} · {b.name}</option>
            ))}
          </select>
        </div>
      )}

      {issue && <p className="mt-1.5 text-sm font-semibold text-danger">{issue}</p>}
    </div>
  );
}
