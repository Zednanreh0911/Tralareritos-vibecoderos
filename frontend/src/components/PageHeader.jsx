export default function PageHeader({ title, subtitle, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="anim-rise text-3xl sm:text-4xl">{title}</h1>
        {subtitle && <p className="anim-rise mt-1 text-muted" style={{ '--d': '80ms' }}>{subtitle}</p>}
      </div>
      {children && <div className="anim-rise flex flex-wrap gap-2" style={{ '--d': '140ms' }}>{children}</div>}
    </div>
  );
}
