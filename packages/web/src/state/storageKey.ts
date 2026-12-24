import { PRODUCT } from '@p32/core';

/** Names for what is kept in the browser. */
export const storageKey = (name: string): string => `${PRODUCT.id}-${name}`;
