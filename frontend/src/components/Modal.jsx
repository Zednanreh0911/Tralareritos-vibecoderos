import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// Modal accesible: Escape y clic fuera cierran (si dismissable), foco inicial dentro,
// bloquea el scroll del fondo.
export default function Modal({ open, onClose, title, children, size = 'md', dismissable = true }) {
  const panelRef = useRef(null);
  // onClose en ref: así el efecto no se repite (ni roba el foco) en cada render del padre
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape' && dismissable) onCloseRef.current?.();
    };
    window.addEventListener('keydown', onKey);
    // Foco en el primer campo, o en el panel
    const t = setTimeout(() => {
      const el = panelRef.current?.querySelector('[data-autofocus], input, select, textarea, button');
      (el ?? panelRef.current)?.focus();
    }, 0);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
      clearTimeout(t);
    };
  }, [open, dismissable]);

  if (!open) return null;

  const width = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' }[size];

  return createPortal(
    <div
      className="modal-backdrop fixed inset-0 z-50 flex items-end justify-center bg-navy-950/70 p-0 sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && dismissable) onClose?.();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`card modal-panel flex max-h-[95dvh] w-full ${width} flex-col rounded-b-none outline-none sm:rounded-b-brand-md`}
      >
        <div className="flex items-center justify-between gap-4 border-b-2 border-ink px-5 py-4">
          <h2 className="text-xl">{title}</h2>
          {dismissable && (
            <button
              type="button"
              onClick={onClose}
              className="grid h-9 w-9 place-items-center rounded-brand-sm text-muted hover:bg-paper hover:text-ink cursor-pointer"
              aria-label="Cerrar"
            >
              <X size={20} />
            </button>
          )}
        </div>
        <div className="overflow-y-auto px-5 py-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
