import { create } from 'zustand';

export type ViewRequest = 'fit' | 'in' | 'out';

/** What a command outside the map asked for. The number makes the same request count twice. */
export const useViewRequest = create<{ count: number; kind: ViewRequest }>(() => ({
  count: 0,
  kind: 'fit',
}));
export const requestView = (kind: ViewRequest): void =>
  useViewRequest.setState(({ count }) => ({ count: count + 1, kind }));
export const requestFit = (): void => requestView('fit');
