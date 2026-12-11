import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import Modal from '../Modal.jsx';
import Notice from '../Notice.jsx';
import { standsApi } from '../../api/endpoints.js';
import { NetworkError } from '../../api/client.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// mode 'create': stand nuevo con la cuenta del emprendedor (POST /stands)
// mode 'edit':   nombre y descripción (PATCH /stands/:id)
// mode 'owner':  agrega una cuenta de emprendedor a un stand existente (POST /stands/:id/entrepreneurs)
// Se monta de nuevo cada vez que se abre (key en el padre).
const TITLES = { create: 'Nuevo stand', edit: 'Editar stand', owner: 'Agregar emprendedor' };
const SUBMIT = { create: 'Crear stand', edit: 'Guardar cambios', owner: 'Crear cuenta' };

export default function StandFormModal({ mode = 'create', stand, onClose, onSaved }) {
  const withOwner = mode !== 'edit';
  const withStand = mode !== 'owner';
  const [name, setName] = useState(stand?.name ?? '');
  const [description, setDescription] = useState(stand?.description ?? '');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const emailOk = EMAIL_RE.test(email.trim());
  const ownerOk = !withOwner || (ownerName.trim().length >= 2 && emailOk && password.length >= 6);
  const valid = (!withStand || name.trim().length >= 2) && ownerOk;

  async function onSubmit(e) {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    setError('');
    const data = { name: name.trim(), description: description.trim() || null };
    const entrepreneur = { name: ownerName.trim(), email: email.trim().toLowerCase(), password };
    try {
      if (mode === 'edit') {
        const { stand: saved } = await standsApi.update(stand.id, data);
        onSaved(saved, null);
      } else if (mode === 'owner') {
        const { stand: saved } = await standsApi.addEntrepreneur(stand.id, entrepreneur);
        onSaved(saved, entrepreneur);
      } else {
        const { stand: saved } = await standsApi.create({ ...data, entrepreneur });
        onSaved(saved, entrepreneur);
      }
    } catch (err) {
      setError(err instanceof NetworkError ? 'Sin conexión: el stand no se guardó.' : err.message);
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={TITLES[mode]}>
      <form onSubmit={onSubmit} className="grid gap-4">
        {mode === 'owner' && (
          <p className="text-sm">
            Stand <strong>{stand.name}</strong>: el emprendedor podrá entrar a su caja con este correo y clave.
          </p>
        )}
        {withStand && (
          <>
            <div>
              <label className="label" htmlFor="s-name">Nombre del stand</label>
              <input
                id="s-name"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Dulces de la Abuela"
                maxLength={80}
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="s-desc">
                Descripción <span className="font-normal text-muted">(opcional, sale en el catálogo QR)</span>
              </label>
              <input
                id="s-desc"
                className="input"
                value={description ?? ''}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Postres caseros tachirenses"
                maxLength={500}
              />
            </div>
          </>
        )}

        {withOwner && (
          <fieldset className="grid gap-4 rounded-brand-md border-2 border-line p-4">
            <legend className="px-1 text-sm font-bold">Cuenta del emprendedor</legend>
            <div>
              <label className="label" htmlFor="s-owner">Nombre</label>
              <input id="s-owner" className="input" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Ej. Ana Contreras" maxLength={80} />
            </div>
            <div>
              <label className="label" htmlFor="s-email">Correo (para entrar)</label>
              <input
                id="s-email"
                type="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="dulces@feria.com"
                aria-invalid={email !== '' && !emailOk}
                autoComplete="off"
              />
            </div>
            <div>
              <label className="label" htmlFor="s-pass">Clave</label>
              <input
                id="s-pass"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                aria-invalid={password !== '' && password.length < 6}
                autoComplete="new-password"
              />
              <p className="mt-1 text-xs text-muted">Entrégasela al emprendedor; podrá entrar a la caja de su stand.</p>
            </div>
          </fieldset>
        )}

        {error && <Notice type="danger">{error}</Notice>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={!valid || saving}>
            {saving ? <LoaderCircle size={18} className="animate-spin" /> : SUBMIT[mode]}
          </button>
        </div>
      </form>
    </Modal>
  );
}
