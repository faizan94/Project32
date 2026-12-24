import { create } from 'zustand';

/** How much of one version of a changed file was on screen. */
export interface Drawn {
  fingerprint: string;
  /** How many changed parts it has. */
  total: number;
  /** The numbers of the parts that were in view. */
  seen: ReadonlySet<number>;
  /** Another program keeps the file locked, so there is nothing to see. */
  locked: boolean;
}

/** What was on screen last for each changed file, by drawnKey. */
export const useDrawn = create<Record<string, Drawn>>(() => ({}));

export const drawnKey = (reviewId: string, path: string): string => `${reviewId}|${path}`;

/** Call when a change is on the page. Parts seen before still count when the code is the same. */
export function markDrawn(
  key: string,
  { fingerprint, total, locked }: Pick<Drawn, 'fingerprint' | 'total' | 'locked'>,
): void {
  const before = useDrawn.getState()[key];
  const seen = before?.fingerprint === fingerprint ? before.seen : new Set<number>();
  useDrawn.setState({ [key]: { fingerprint, total, locked, seen } });
}

/** Call when parts of the change came into view. */
export function markParts(key: string, fingerprint: string, parts: number[]): void {
  const drawn = useDrawn.getState()[key];
  if (drawn?.fingerprint !== fingerprint || parts.every((part) => drawn.seen.has(part))) return;
  useDrawn.setState({ [key]: { ...drawn, seen: new Set([...drawn.seen, ...parts]) } });
}

export const isAllSeen = ({ total, seen, locked }: Drawn): boolean => !locked && seen.size >= total;

/** The change that is asked to scroll to its next unseen part, by drawnKey. */
export const useJump = create<{ key: string | null }>(() => ({ key: null }));
export const jumpToUnseen = (key: string | null): void => useJump.setState({ key });
