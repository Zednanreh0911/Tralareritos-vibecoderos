import Logo from './Logo.jsx';
import PageHeader from './PageHeader.jsx';

// Marcador para pantallas que se construyen en los siguientes pasos del plan.
export default function ComingSoon({ title, subtitle, step }) {
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center">
        <Logo variant="mascot" className="h-32 w-32" />
        <p className="font-display text-xl uppercase">En construcción</p>
        <p className="max-w-md text-muted">Esta pantalla llega en el paso {step} del plan.</p>
      </div>
    </>
  );
}
