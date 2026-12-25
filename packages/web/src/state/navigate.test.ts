import { fileId, groupId, indexMap, ROOT_ID } from '@p32/core';
import type * as Navigate from './navigate.ts';
import type { Place } from './url.ts';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { box } from '../test/boxes.ts';

const index = indexMap({
  schema: 1,
  lines: [],
  boxes: [
    box(ROOT_ID, null),
    box(groupId('a'), ROOT_ID),
    box(groupId('b'), ROOT_ID),
    box(fileId('a/x.ts'), groupId('a')),
    box(fileId('b/y.ts'), groupId('b')),
  ],
});

describe('moving between floors', () => {
  let nav: typeof Navigate;
  // The place store reads the browser URL when it loads.
  beforeAll(async () => {
    vi.stubGlobal('window', { location: { search: '' }, addEventListener: () => undefined });
    nav = await import('./navigate.ts');
  });

  it('shows the floor that holds the open group', () => {
    const at = (floor: 'architecture' | 'code', viewId: string) =>
      nav.repairPlace(index, {
        floor,
        viewId,
        selection: null,
        tool: null,
        reviewId: null,
        pointId: null,
      });
    expect(at('architecture', groupId('a'))).toEqual({ floor: 'code', viewId: groupId('a') });
    expect(at('code', ROOT_ID)).toBeNull();
    expect(at('code', 'group:gone')).toEqual({ floor: 'code', viewId: ROOT_ID });
    expect(at('code', groupId('a'))).toBeNull();
  });
  it('opens the group of a box a link names, and changes nothing else', () => {
    const at = (viewId: string, id: string, floor: 'business' | 'code' = 'business') =>
      nav.placeOnLoad(index, {
        floor,
        viewId,
        selection: { kind: 'box', id },
        tool: null,
        reviewId: null,
        pointId: null,
      });
    expect(at(ROOT_ID, fileId('a/x.ts'))).toEqual({ floor: 'code', viewId: groupId('a') });
    expect(at(ROOT_ID, groupId('a'))).toEqual({ floor: 'architecture', viewId: ROOT_ID });
    expect(at(ROOT_ID, 'file:gone.ts')).toBeNull();
    expect(at(groupId('b'), fileId('a/x.ts'), 'code')).toBeNull();
  });
  it('stays on the architecture floor of a project without folders', () => {
    const flat = indexMap({
      schema: 1,
      lines: [],
      boxes: [box(ROOT_ID, null), box(fileId('x.ts'), ROOT_ID)],
    });
    const start: Place = {
      floor: 'architecture',
      viewId: ROOT_ID,
      selection: null,
      tool: null,
      reviewId: null,
      pointId: null,
    };
    expect(nav.placeForFloor(flat, 'architecture', { ...start, floor: 'code' })).toEqual({
      floor: 'architecture',
      viewId: ROOT_ID,
    });
    expect(nav.repairPlace(flat, start)).toBeNull();
  });
  it('opens a part at its folder, at its file, or around all of them', () => {
    const at = (...covers: string[]) =>
      nav.placeOfPart(
        {
          index,
          parts: [{ id: 'part:p', title: '', summary: '', covers, risky: false, by: 'ai' }],
        },
        'part:p',
      );
    expect(at('a')).toEqual({ floor: 'code', viewId: groupId('a'), selection: null });
    expect(at('b/y.ts')).toMatchObject({
      viewId: groupId('b'),
      selection: { kind: 'box', id: fileId('b/y.ts') },
    });
    const top = {
      floor: 'architecture',
      viewId: ROOT_ID,
      selection: { kind: 'box', id: 'part:p' },
    };
    expect(at('a', 'b/y.ts')).toEqual(top);
    expect(at('gone')).toEqual(top);
  });
  it('keeps the folder when the floor changes', () => {
    const at = (floor: 'architecture' | 'code', viewId: string, id?: string): Place => ({
      floor,
      viewId,
      selection: id ? { kind: 'box', id } : null,
      tool: null,
      reviewId: null,
      pointId: null,
    });
    expect(nav.placeForFloor(index, 'code', at('architecture', ROOT_ID))).toEqual({
      floor: 'code',
      viewId: ROOT_ID,
    });
    // A selected file shows as the folder that holds it.
    expect(nav.placeForFloor(index, 'architecture', at('code', ROOT_ID, fileId('b/y.ts')))).toEqual(
      {
        floor: 'architecture',
        viewId: ROOT_ID,
        selection: { kind: 'box', id: groupId('b') },
      },
    );
    // A folder without subfolders shows as a box in the folder around it.
    expect(nav.placeForFloor(index, 'architecture', at('code', groupId('a')))).toEqual({
      floor: 'architecture',
      viewId: ROOT_ID,
      selection: { kind: 'box', id: groupId('a') },
    });
  });
  it('opens the map at a box from Home, and Home closes it again', async () => {
    const pushState = vi.fn();
    vi.stubGlobal('window', { location: { pathname: '/' }, history: { pushState } });
    const { openMap, openReview, usePlace } = await import('./place.ts');
    expect(usePlace.getState().floor).toBeNull();
    nav.revealBox(index, fileId('a/x.ts'));
    expect(usePlace.getState()).toMatchObject({ floor: 'code', viewId: groupId('a') });
    openReview(null);
    expect(usePlace.getState()).toMatchObject({ floor: null, viewId: ROOT_ID, selection: null });
    openMap();
    expect(usePlace.getState().floor).toBe('business');
    // Each step is in the browser history, so Back leads from the map to Home.
    expect(pushState.mock.calls.map(([, , url]) => url as string)).toEqual([
      expect.stringContaining('floor=code'),
      '/',
      '?floor=business',
    ]);
  });
  it('goes up until groups show', () => {
    expect(nav.architectureView(index, groupId('a'))).toBe(ROOT_ID);
  });
  it('names the floor of a group by what is inside', () => {
    expect(nav.floorInside(index, ROOT_ID)).toBe('architecture');
    expect(nav.floorInside(index, groupId('a'))).toBe('code');
  });
});
