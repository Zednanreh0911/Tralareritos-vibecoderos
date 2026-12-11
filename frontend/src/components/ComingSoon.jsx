import { Wrench } from 'lucide-react';
import PageHeader from './PageHeader.jsx';

// Marcador para pantallas que se construyen en los siguientes pasos del plan.
export default function ComingSoon({ title, subtitle, step }) {
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <div className="card flex flex-col items-center gap-3 px-6 py-16 text-center">
        <div className="grid h-14 w-14 place-items-center rounded-2xl border-2 border-ink bg-hazard shadow-hard-sm">
          <Wrench size={26} aria-hidden="true" />
        </div>
        <p className="font-display text-xl font-bold">En construcción</p>
        <p className="max-w-md text-ink-soft">Esta pantalla llega en el paso {step} del plan.</p>
      </div>
    </>
  );
}
