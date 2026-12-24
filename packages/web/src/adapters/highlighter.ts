import type { BundledLanguage, Highlighter } from 'shiki';

/** Our interface to the syntax highlighter. Only this file knows shiki. */
export interface CodeToken {
  text: string;
  dark: string | undefined;
  light: string | undefined;
}

const DARK = 'github-dark-default';
const LIGHT = 'github-light-default';
/** Bigger files are shown without colors, so the page stays fast. */
const MAX_LENGTH = 200_000;

let highlighter: Promise<Highlighter> | undefined;

async function load(): Promise<Highlighter> {
  const { createHighlighter, createJavaScriptRegexEngine } = await import('shiki');
  return createHighlighter({
    themes: [DARK, LIGHT],
    langs: [],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  });
}

/** Colors by line. null when the language is unknown or the file is too big. */
export async function highlight(
  text: string,
  path: string,
  language: string,
): Promise<CodeToken[][] | null> {
  if (text.length > MAX_LENGTH) return null;
  const { bundledLanguages, bundledLanguagesAlias } = await import('shiki');
  const known = (name: string): name is BundledLanguage =>
    name in bundledLanguages || name in bundledLanguagesAlias;
  // The file ending is more exact than the language name: tsx against typescript.
  const ending = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  const lang = [ending, language.toLowerCase()].find(known);
  if (!lang) return null;
  highlighter ??= load();
  const shiki = await highlighter;
  await shiki.loadLanguage(lang);
  return shiki
    .codeToTokensWithThemes(text, { lang, themes: { dark: DARK, light: LIGHT } })
    .map((line) =>
      line.map((token) => ({
        text: token.content,
        dark: token.variants['dark']?.color,
        light: token.variants['light']?.color,
      })),
    );
}
