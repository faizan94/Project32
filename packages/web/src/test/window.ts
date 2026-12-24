import { vi } from 'vitest';

/** The parts of the browser that modules read while they load. Import the module after this. */
export function stubWindow(): void {
  const media = { matches: false, addEventListener: () => {}, removeEventListener: () => {} };
  vi.stubGlobal('window', {
    location: { search: '', pathname: '/' },
    addEventListener: () => undefined,
    matchMedia: () => media,
    history: { pushState: () => undefined, replaceState: () => undefined },
  });
}
