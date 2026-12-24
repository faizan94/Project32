import { getNodesBounds, getViewportForBounds, useReactFlow } from '@xyflow/react';
import { type RefObject, useEffect, useRef } from 'react';
import { useSize } from '../../design/useSize.ts';
import { useCoveredWidth } from '../../state/narrow.ts';
import { usePlace } from '../../state/place.ts';
import { type BoxNode, type LineEdge, rectOf } from './flow.ts';
import { viewShowing, zoomed } from './geometry.ts';
import { useViewRequest } from './requests.ts';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 2;
const ZOOM_STEP = 1.4;
export const FIT = { padding: '7%', maxZoom: 1.1, duration: 220 } as const;
/** A new view is never shown smaller than this, so the names stay readable. */
const READABLE_ZOOM = 0.5;
/** Longer than a double click, so the map does not move between the two clicks. */
const DELAY = 350;

interface Input {
  nodes: BoxNode[];
  edges: LineEdge[];
  /** The map is fitted when this changes. */
  fitKey: string;
  wrapper: RefObject<HTMLDivElement | null>;
}

/**
 * Decides what part of the map is on screen. A new view is fitted. When the room changes the map
 * is fitted again, unless the person moved it. The selected box or line is kept in sight.
 */
export function useViewport({ nodes, edges, fitKey, wrapper }: Input): {
  setMoved: (moved: boolean) => void;
} {
  const { getViewport, setViewport, viewportInitialized } = useReactFlow();
  const { width, height } = useSize(wrapper);
  const covered = useCoveredWidth();
  const { count: requests, kind } = useViewRequest();
  const selection = usePlace((place) => place.selection);
  const last = useRef({ fitKey: '', requests, room: '', moved: false });
  const latest = useRef({ nodes, edges });
  useEffect(() => {
    latest.current = { nodes, edges };
  });
  const ready = viewportInitialized && nodes.length > 0 && width > 0 && height > 0;

  useEffect(() => {
    if (!ready) return;
    const before = last.current;
    const wasAsked = before.requests !== requests;
    const isAsked = wasAsked && kind === 'fit';
    const isNew = before.fitKey !== fitKey;
    const room = `${width} ${height} ${covered}`;
    if (wasAsked && kind !== 'fit') {
      Object.assign(before, { requests, moved: true });
      const factor = kind === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP;
      const view = zoomed(getViewport(), factor, { width: width - covered, height }, [
        MIN_ZOOM,
        MAX_ZOOM,
      ]);
      void setViewport(view, { duration: FIT.duration });
      return;
    }
    const update = () => {
      const { nodes: boxes, edges: lines } = latest.current;
      let view = getViewport();
      if (isNew || isAsked || (before.room !== room && !before.moved)) {
        const minZoom = isAsked ? MIN_ZOOM : READABLE_ZOOM;
        const bounds = getNodesBounds(boxes);
        view = getViewportForBounds(bounds, width, height, minZoom, FIT.maxZoom, FIT.padding);
        before.moved = false;
      }
      const rects = new Map(boxes.map((node) => [node.id, rectOf(node)]));
      const line = lines.find((edge) => edge.id === selection?.id);
      const from = rects.get(line?.source ?? selection?.id ?? '');
      const to = rects.get(line?.target ?? selection?.id ?? '');
      if (from && to) {
        // The middle of a line. For a box, both ends are the box itself.
        const target = { ...from, x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
        view = viewShowing(target, view, { width: width - covered, height }) ?? view;
      }
      Object.assign(before, { fitKey, requests, room });
      // A new view is there at once. Only a move within a view is animated.
      void setViewport(view, { duration: isNew ? 0 : FIT.duration });
    };
    if (isNew || isAsked) return update();
    const timer = setTimeout(update, DELAY);
    return () => clearTimeout(timer);
  }, [ready, fitKey, requests, kind, width, height, covered, selection, getViewport, setViewport]);

  return {
    setMoved: (moved) => {
      last.current.moved = moved;
    },
  };
}
