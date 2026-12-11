import { useState } from 'react';
import { LoaderCircle, Minus, Plus } from 'lucide-react';
import Modal from '../Modal.jsx';
import Notice from '../Notice.jsx';
import { productsApi } from '../../api/endpoints.js';
import { NetworkError } from '../../api/client.js';
import { useRate } from '../../context/RateContext.jsx';
import { centsToInput, parseAmountInput } from '../../utils/format.js';
import { fmtBs, usdToBs } from '../../utils/money.js';

// Crear o editar un producto. product = null → crear.
// Se monta de nuevo cada vez que se abre (key en el padre), así el estado inicial es el del producto.
export default function ProductFormModal({ product, onClose, onSaved }) {
  const { rateE4 } = useRate();
  const editing = Boolean(product);
  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [price, setPrice] = useState(product ? centsToInput(product.price_usd_cents) : '');
  const [stock, setStock] = useState(product ? String(product.stock) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const priceCents = parseAmountInput(price);
  const stockNum = /^\d+$/.test(stock.trim()) ? Number(stock.trim()) : null;
  const valid = name.trim().length >= 2 && priceCents !== null && stockNum !== null;

  const bumpStock = (delta) => setStock(String(Math.max(0, (stockNum ?? 0) + delta)));

  async function onSubmit(e) {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    setError('');
    const data = {
      name: name.trim(),
      description: description.trim() || null,
      price_usd_cents: priceCents,
      stock: stockNum,
    };
    try {
      const { product: saved } = editing
        ? await productsApi.update(product.id, data)
        : await productsApi.create(data);
      onSaved(saved);
    } catch (err) {
      setError(err instanceof NetworkError ? 'Sin conexión: el producto no se guardó.' : err.message);
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={editing ? 'Editar producto' : 'Nuevo producto'}>
      <form onSubmit={onSubmit} className="grid gap-4">
        <div>
          <label className="label" htmlFor="p-name">Nombre</label>
          <input
            id="p-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Dona glaseada"
            maxLength={80}
            required
          />
        </div>

        <div>
          <label className="label" htmlFor="p-desc">
            Descripción <span className="font-normal text-muted">(opcional)</span>
          </label>
          <input
            id="p-desc"
            className="input"
            value={description ?? ''}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ej. Glaseado de vainilla"
            maxLength={200}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="p-price">Precio en $</label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center font-bold text-muted">$</span>
              <input
                id="p-price"
                inputMode="decimal"
                className="input pl-8 font-display text-lg tabular-nums"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0,00"
                aria-invalid={price !== '' && priceCents === null}
                required
              />
            </div>
            <p className="mt-1.5 text-sm text-muted tabular-nums">
              {priceCents !== null && rateE4
                ? <>Equivale a <strong className="text-ink">{fmtBs(usdToBs(priceCents, rateE4))}</strong> hoy</>
                : price !== '' ? <span className="text-danger">Precio inválido (máx. 2 decimales)</span> : 'Se muestra también en Bs con la tasa del día'}
            </p>
          </div>

          <div>
            <label className="label" htmlFor="p-stock">{editing ? 'Stock' : 'Stock inicial'}</label>
            <div className="flex gap-2">
              <button type="button" className="btn btn-ghost px-3" onClick={() => bumpStock(-1)} aria-label="Restar 1">
                <Minus size={18} />
              </button>
              <input
                id="p-stock"
                inputMode="numeric"
                className="input text-center font-display text-lg tabular-nums"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                placeholder="0"
                aria-invalid={stock !== '' && stockNum === null}
                required
              />
              <button type="button" className="btn btn-ghost px-3" onClick={() => bumpStock(1)} aria-label="Sumar 1">
                <Plus size={18} />
              </button>
            </div>
            {editing && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[5, 10, 20].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => bumpStock(n)}
                    className="rounded-full border border-line bg-paper px-2.5 py-0.5 text-xs font-bold text-mascot-deep hover:border-mascot cursor-pointer"
                  >
                    Reponer +{n}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {error && <Notice type="danger">{error}</Notice>}

        <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={!valid || saving}>
            {saving ? <LoaderCircle size={18} className="animate-spin" /> : editing ? 'Guardar cambios' : 'Crear producto'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
