import { CircleCheck, Info, TriangleAlert, WifiOff } from 'lucide-react';

const STYLES = {
  ok: { cls: 'border-ok bg-ok-bg text-ok', icon: CircleCheck },
  warn: { cls: 'border-warn bg-warn-bg text-warn', icon: TriangleAlert },
  danger: { cls: 'border-danger bg-danger-bg text-danger', icon: TriangleAlert },
  info: { cls: 'border-mascot bg-white text-mascot-deep', icon: Info },
  offline: { cls: 'border-navy-800 bg-navy-900 text-white', icon: WifiOff },
};

// Aviso en línea (éxito, advertencia, error, información)
export default function Notice({ type = 'info', title, children, action, className = '' }) {
  const { cls, icon: Icon } = STYLES[type];
  return (
    <div
      role={type === 'danger' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-brand-md border-2 px-3.5 py-3 text-sm ${cls} ${className}`}
    >
      <Icon size={18} className="mt-px shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className={title ? 'mt-0.5 font-medium opacity-90' : 'font-semibold'}>{children}</div>}
      </div>
      {action}
    </div>
  );
}
