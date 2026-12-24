import { Slot } from '../plugins/registry.tsx';

export function TopBar() {
  return (
    <header className="z-20 flex h-(--bar-height) shrink-0 items-center justify-between gap-4 border-b border-edge bg-surface px-3">
      <div className="flex min-w-0 items-center gap-3">
        <Slot name="top-left" props={{}} />
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Slot name="top-right" props={{}} />
      </div>
    </header>
  );
}
