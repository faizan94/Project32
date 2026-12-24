import { useQuery } from '@tanstack/react-query';
import { type CodeToken, highlight } from './highlighter.ts';

/** Colors by line, or undefined while loading and when there are none. */
export function useHighlight(
  text: string,
  path: string,
  language: string,
): CodeToken[][] | undefined {
  const { data } = useQuery({
    queryKey: ['highlight', path, text],
    queryFn: () => highlight(text, path, language),
    staleTime: Infinity,
    structuralSharing: false,
  });
  return data ?? undefined;
}
