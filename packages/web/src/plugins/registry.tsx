import type { Box } from '@p32/core';
import type { ComponentType } from 'react';
import { ErrorBoundary } from '../design/ErrorBoundary.tsx';
import type { Action, Feature, Marks, SlotName, SlotProps, Tool } from './types.ts';

const features: Feature[] = [];

/** Call once, before the first render. Hooks rely on a fixed list. */
export function registerFeatures(list: Feature[]): void {
  features.splice(0, features.length, ...list);
}

export const allTools = (): Tool[] =>
  features.flatMap((feature) => feature.tools ?? []).toSorted((a, b) => a.order - b.order);

export const useAllActions = (): Action[] =>
  features.flatMap((feature) => feature.useActions?.() ?? []);

export const useAllMarks = (boxes: Box[]): Marks[] =>
  features.flatMap((feature) => feature.useMarks?.(boxes) ?? []);

/** Whether a feature draws something there. */
export const isFilled = (name: SlotName): boolean =>
  features.some((feature) => feature.parts?.some((part) => part.slot === name));

/** Draws every part registered for a place in the page. */
export function Slot<S extends SlotName>({ name, props }: { name: S; props: SlotProps[S] }) {
  return features
    .flatMap((feature) => feature.parts ?? [])
    .filter((part) => part.slot === name)
    .toSorted((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((part) => {
      // The filter above makes the props match. The compiler cannot follow it.
      const Component = part.Component as ComponentType<SlotProps[S]>;
      return (
        <ErrorBoundary key={part.id}>
          <Component {...props} />
        </ErrorBoundary>
      );
    });
}
