import { useReactFlow } from '@xyflow/react';
import { type RefObject, useEffect, useRef } from 'react';
import { softMotion } from '../../design/motion.ts';
import { useSize } from '../../design/useSize.ts';
import { useCoveredWidth } from '../../state/narrow.ts';
import { usePlace } from '../../state/place.ts';
import { isBox, type LineEdge, type MapNode, rectOf } from './flow.ts';
import { fitView, uncovered } from './fit.ts';
import { type Rect, viewShowing, zoomed } from './geometry.ts';
import { useLegendOpen } from './Legend.tsx';
import { useViewRequest } from './requests.ts';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 2;
const ZOOM_STEP = 1.4;
/** A small map is not blown up. */
const LARGEST_FIT = 1.1;
/** What lies on top of the map. Other parts are found by the attribute data-over-map. */
const OVER_MAP = '[data-over-map], .react-flow__minimap, .react-flow__controls';
/** A new view is never shown smaller than this, so the names stay readable. */
const READABLE_ZOOM = 0.4;
/** Longer than a double click, so the map does not move between the two clicks. */
const DELAY = 350;

/** Where the parts on top of the map are, counted from the corner of the map. */
function readCovers(map: HTMLElement | null): Rect[] {
  if (!map) return [];
  const corner = map.getBoundingClientRect();
  return [...(map.parentElement ?? map).querySelectorAll(OVER_MAP)]
    .map((part) => part.getBoundingClientRect())
    .filter(({ width, height }) => width > 0 && height > 0)
    .map(({ x, y, width, height }) => ({ x: x - corner.x, y: y - corner.y, width, height }));
}

interface Input {
  nodes: MapNode[];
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
  const isLegendOpen = useLegendOpen();
  const selection = usePlace((place) => place.selection);
  const last = useRef({ fitKey: '', requests, room: '', moved: false });
  const latest = useRef({ nodes, edges });
  useEffect(() => {
    latest.current = { nodes, edges };
  });
  // Grows when boxes get a description. Dragging a box does not change it.
  const amount = nodes.reduce((sum, node) => sum + (node.height ?? 0), 0);
  const ready = viewportInitialized && nodes.length > 0 && width > 0 && height > 0;

  useEffect(() => {
    if (!ready) return;
    const before = last.current;
    const wasAsked = before.requests !== requests;
    const isAsked = wasAsked && kind === 'fit';
    const isNew = before.fitKey !== fitKey;
    const room = `${width} ${height} ${covered} ${amount} ${isLegendOpen}`;
    if (wasAsked && kind !== 'fit') {
      Object.assign(before, { requests, moved: true });
      const factor = kind === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP;
      const view = zoomed(getViewport(), factor, { width: width - covered, height }, [
        MIN_ZOOM,
        MAX_ZOOM,
      ]);
      void setViewport(view, { duration: softMotion() });
      return;
    }
    const update = () => {
      const { nodes: boxes, edges: lines } = latest.current;
      const covers = readCovers(wrapper.current);
      const free = { width: width - covered, height };
      let view = getViewport();
      if (isNew || isAsked || (before.room !== room && !before.moved)) {
        const minZoom = isAsked ? MIN_ZOOM : READABLE_ZOOM;
        const all = boxes.map(({ position, width: w = 0, height: h = 0 }) => ({
          ...position,
          width: w,
          height: h,
        }));
        const corners = lines.flatMap(({ data }) => data?.route?.points ?? []);
        view = fitView(all, free, covers, [minZoom, LARGEST_FIT], corners);
        before.moved = false;
      }
      const rects = new Map(boxes.filter(isBox).map((node) => [node.id, rectOf(node)]));
      const line = lines.find((edge) => edge.id === selection?.id);
      const from = rects.get(line?.source ?? selection?.id ?? '');
      const to = rects.get(line?.target ?? selection?.id ?? '');
      if (from && to) {
        // The middle of a line. For a box, both ends are the box itself.
        const target = { ...from, x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
        view = uncovered(target, viewShowing(target, view, free) ?? view, free, covers);
      }
      Object.assign(before, { fitKey, requests, room });
      // A new view is there at once. Only a move within a view is animated.
      void setViewport(view, { duration: isNew ? 0 : softMotion() });
    };
    if (isNew || isAsked) return update();
    const timer = setTimeout(update, DELAY);
    return () => clearTimeout(timer);
  }, [
    ready,
    fitKey,
    requests,
    kind,
    width,
    height,
    covered,
    amount,
    isLegendOpen,
    selection,
    wrapper,
    getViewport,
    setViewport,
  ]);

  return {
    setMoved: (moved) => {
      last.current.moved = moved;
    },
  };
}
