import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle, Pencil, Plus, Power, QrCode, RefreshCw, Store, UserPlus, UserRound } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import Notice from '../../components/Notice.jsx';
import StandFormModal from '../../components/stands/StandFormModal.jsx';
import StandQrModal from '../../components/qr/StandQrModal.jsx';
import { standsApi } from '../../api/endpoints.js';
import { NetworkError } from '../../api/client.js';

export default function StandsPage() {
  const [stands, setStands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(null); // null | { mode: 'create' | 'edit' | 'owner', stand? }
  const [formKey, setFormKey] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState(null); // { type, title, text }
  const [qrStand, setQrStand] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const { stands: list } = await standsApi.list();
      setStands(list);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const upsert = (stand) =>
    setStands((list) => {
      const i = list.findIndex((s) => s.id === stand.id);
      const next = i === -1 ? [...list, stand] : list.map((s) => (s.id === stand.id ? stand : s));
      return next.sort((a, b) => a.name.localeCompare(b.name));
    });

  function openForm(mode, stand = null) {
    setFormKey((k) => k + 1);
    setForm({ mode, stand });
    setNotice(null);
  }

  function onSaved(stand, entrepreneur) {
    const mode = form?.mode;
    upsert(stand);
    setForm(null);
    if (!entrepreneur) {
      setNotice({ type: 'ok', title: 'Stand actualizado', text: stand.name });
    } else if (stand.owners?.some((o) => o.email === entrepreneur.email)) {
      setNotice({
        type: 'ok',
        title: mode === 'owner' ? `Cuenta creada en "${stand.name}"` : `Stand "${stand.name}" creado`,
        text: `El emprendedor entra con ${entrepreneur.email} y la clave que le asignaste.`,
      });
    } else {
      // El backend aún no crea la cuenta desde POST /stands (contrato §5.4, por acordar)
      setNotice({
        type: 'warn',
        title: `Stand "${stand.name}" creado sin cuenta de emprendedor`,
        text: 'El servidor todavía no crea la cuenta del emprendedor junto con el stand. Nadie podrá vender en él hasta que se cree esa cuenta.',
      });
    }
  }

  async function toggleActive(stand) {
    setBusyId(stand.id);
    setNotice(null);
    try {
      const { stand: saved } = await standsApi.update(stand.id, { active: !stand.active });
      upsert(saved);
    } catch (err) {
      setNotice({
        type: 'danger',
        title: 'No se pudo cambiar el stand',
        text: err instanceof NetworkError ? 'Sin conexión con el servidor.' : err.message,
      });
    } finally {
      setBusyId(null);
    }
  }

  const activeCount = stands.filter((s) => s.active).length;

  return (
    <>
      <PageHeader
        title="Stands"
        subtitle={loading ? 'Emprendimientos de la feria' : `${activeCount} activos de ${stands.length}`}
      >
        <button type="button" className="btn btn-primary" onClick={() => openForm('create')}>
          <Plus size={18} /> Nuevo stand
        </button>
      </PageHeader>

      {notice && (
        <Notice type={notice.type} title={notice.title} className="mb-4">
          {notice.text}
        </Notice>
      )}

      {loading ? (
        <div className="card grid place-items-center py-16 text-muted">
          <LoaderCircle className="animate-spin" />
        </div>
      ) : error ? (
        <Notice
          type={error instanceof NetworkError ? 'offline' : 'danger'}
          title="No se pudieron cargar los stands"
          action={
            <button type="button" className="btn btn-ghost px-3 py-1 text-sm" onClick={load}>
              <RefreshCw size={14} /> Reintentar
            </button>
          }
        >
          {error.message}
        </Notice>
      ) : stands.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
          <Store size={36} className="text-mascot" aria-hidden="true" />
          <p className="font-display text-lg uppercase">Aún no hay stands</p>
          <button type="button" className="btn btn-primary" onClick={() => openForm('create')}>
            <Plus size={18} /> Crear el primero
          </button>
        </div>
      ) : (
        <ul className="stagger grid gap-4 md:grid-cols-2">
          {stands.map((s) => (
            <li key={s.id} className={`card flex flex-col gap-3 p-4 ${s.active ? '' : 'bg-paper/70'}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className={`font-display text-lg uppercase ${s.active ? '' : 'text-muted'}`}>{s.name}</p>
                  <p className="text-xs text-muted">/{s.slug}</p>
                  {s.description && <p className="mt-1 text-sm">{s.description}</p>}
                </div>
                <span
                  className={`shrink-0 rounded-brand-sm px-2 py-0.5 text-xs font-bold uppercase ${
                    s.active ? 'bg-ok-bg text-ok' : 'bg-line text-muted'
                  }`}
                >
                  {s.active ? 'Activo' : 'Inactivo'}
                </span>
              </div>

              <div className="text-sm">
                {s.owners?.length ? (
                  s.owners.map((o) => (
                    <p key={o.id} className="flex items-center gap-1.5">
                      <UserRound size={14} className="text-muted" aria-hidden="true" />
                      <span className="font-semibold">{o.name}</span>
                      <span className="truncate text-muted">· {o.email}</span>
                    </p>
                  ))
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-warn">Sin cuenta de emprendedor</p>
                    <button type="button" className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => openForm('owner', s)}>
                      <UserPlus size={14} /> Agregar emprendedor
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-auto flex flex-wrap justify-end gap-2 border-t border-line pt-3">
                {s.active && (
                  <button type="button" className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => setQrStand(s)}>
                    <QrCode size={14} /> QR
                  </button>
                )}
                <button type="button" className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => openForm('edit', s)}>
                  <Pencil size={14} /> Editar
                </button>
                <button
                  type="button"
                  className={`btn btn-ghost px-3 py-1.5 text-sm ${s.active ? 'text-danger' : ''}`}
                  onClick={() => toggleActive(s)}
                  disabled={busyId === s.id}
                >
                  {busyId === s.id ? <LoaderCircle size={14} className="animate-spin" /> : <Power size={14} />}
                  {s.active ? 'Desactivar' : 'Activar'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {qrStand && <StandQrModal stand={qrStand} onClose={() => setQrStand(null)} />}

      {form && (
        <StandFormModal
          key={formKey}
          mode={form.mode}
          stand={form.stand}
          onClose={() => setForm(null)}
          onSaved={onSaved}
        />
      )}
    </>
  );
}
