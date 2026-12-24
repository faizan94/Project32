import { foldersAsParts, type PointEvidence, partsOfChange, REST_PART } from '@p32/core';
import { useMemo, useState } from 'react';
import { Button } from '../../design/Button.tsx';
import { isFilled, Slot } from '../../plugins/registry.tsx';
import { useIsNarrow } from '../../state/narrow.ts';
import { useWorkspace } from '../../state/workspace.ts';

/** Which parts of the product the open point touches. A narrow window only names them. */
export function MapStrip({ shown }: { shown: PointEvidence | undefined }) {
  const { map, overlay, review } = useWorkspace();
  const narrow = useIsNarrow();
  const [wanted, setWanted] = useState(false);
  const parts = useMemo(
    () => (overlay.parts.length > 0 ? overlay.parts : foldersAsParts(map)),
    [overlay.parts, map],
  );
  const partIds = useMemo(() => {
    const paths = new Set(shown?.point.files);
    return partsOfChange(review?.diff.files.filter((file) => paths.has(file.path)) ?? [], parts);
  }, [shown, review, parts]);
  const failed = shown?.examples.some(({ outcome }) => outcome.result === 'failed') ? partIds : [];
  const names = partIds.map(
    (id) =>
      parts.find((part) => part.id === id)?.title ?? (id === REST_PART ? 'Everything else' : id),
  );
  const hasMap = isFilled('parts-map');
  return (
    <section aria-label="Parts of the product" className="shrink-0 border-t border-edge">
      {(narrow || !hasMap) && (
        <div className="flex h-10 items-center gap-2 px-4">
          <p className="min-w-0 flex-1 truncate text-soft" title={names.join(', ')}>
            {names.length > 0 && `Touches: ${names.join(', ')}`}
          </p>
          {hasMap && (
            <Button variant="ghost" aria-expanded={wanted} onClick={() => setWanted(!wanted)}>
              {wanted ? 'Hide map' : 'Show map'}
            </Button>
          )}
        </div>
      )}
      {hasMap && (!narrow || wanted) && (
        <div className="relative h-65">
          <Slot name="parts-map" props={{ partIds, failed }} />
        </div>
      )}
    </section>
  );
}
