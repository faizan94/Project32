import { Slot } from '../plugins/registry.tsx';

export function TopBar() {
  return (
    <header className="z-20 grid h-(--bar-height) shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-edge bg-surface px-3">
      <div className="flex min-w-0 items-center gap-3">
        <Slot name="top-left" props={{}} />
      </div>
      <Slot name="top-center" props={{}} />
      <div className="flex items-center justify-end gap-1.5">
        <Slot name="top-right" props={{}} />
      </div>
    </header>
  );
}
