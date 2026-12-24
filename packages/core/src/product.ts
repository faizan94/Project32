/**
 * The product's name. It is temporary, so it lives here and nowhere else in the code.
 * `id` is the short form used for the data folder (.p32), temp files and the request header.
 * A rename also needs the package names and the command name in the package.json files.
 */
export const PRODUCT = { name: 'Project 32', id: 'p32' } as const;

/** The folder inside a project where reviews, notes and snapshots are kept. */
export const DATA_DIR = `.${PRODUCT.id}`;

/** Where a fetched pull request is kept in the person's repo. */
export const pullRequestRef = (number: number): string => `refs/${PRODUCT.id}/pr-${number}`;
