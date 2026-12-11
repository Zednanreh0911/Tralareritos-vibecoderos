export default function Logo({ size = 'md', onDark = false }) {
  const box = size === 'lg' ? 'h-14 w-14 text-2xl rounded-2xl' : 'h-10 w-10 text-base rounded-xl';
  return (
    <div className="flex items-center gap-3">
      <div
        className={`${box} grid shrink-0 place-items-center border-2 border-ink bg-hazard font-display font-extrabold text-ink ${
          onDark ? 'shadow-[3px_3px_0_0_var(--color-hazard-deep)]' : 'shadow-hard-sm'
        } -rotate-3`}
        aria-hidden="true"
      >
        IW
      </div>
      <div className="leading-none">
        <p className={`font-display font-extrabold ${size === 'lg' ? 'text-2xl' : 'text-lg'} ${onDark ? 'text-paper' : 'text-ink'}`}>
          Industrial Week
        </p>
        <p className={`mt-1 text-xs font-medium ${onDark ? 'text-paper/60' : 'text-ink-soft'}`}>
          Feria de emprendedores
        </p>
      </div>
    </div>
  );
}
