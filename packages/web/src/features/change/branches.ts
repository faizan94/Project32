import type { RefList } from '@p32/core';
import { create } from 'zustand';
import { api, errorText } from '../../api/client.ts';
import { keys, queryClient } from '../../api/queries.ts';

interface Update {
  running: boolean;
  /** Why some or all branches could not be updated. */
  problem: string;
}

export const useBranchUpdate = create<Update>(() => ({ running: false, problem: '' }));

/**
 * Asks the remote for new branches. Only when the person asks for it, because it uses the network.
 * Gives what went wrong, or ''.
 */
export async function updateBranches(): Promise<string> {
  if (useBranchUpdate.getState().running) return '';
  useBranchUpdate.setState({ running: true, problem: '' });
  let problem = '';
  try {
    const { problem: partly = '', ...refs } = await api.fetchRefs();
    problem = partly && `Not every branch was updated. ${partly}`;
    // A read that started before would bring the old list back.
    await queryClient.cancelQueries({ queryKey: keys.refs });
    queryClient.setQueryData<RefList>(keys.refs, refs);
    // The branch a review compares with can have moved.
    void queryClient.invalidateQueries({ queryKey: keys.review('').slice(0, 1) });
  } catch (error) {
    problem = `The branches were not updated. ${errorText(error)}`;
  }
  useBranchUpdate.setState({ running: false, problem });
  return problem;
}

type Branch = RefList['branches'][number];

/** 'origin/feature/x' is the branch 'feature/x' on 'origin'. */
function onRemote({ name }: Branch): { remote: string; branch: string } {
  const at = name.indexOf('/');
  return { remote: name.slice(0, at), branch: name.slice(at + 1) };
}

interface RefChoice {
  value: string;
  label: string;
  group: string;
}

/** Everything a review can start from, named so that people know where it is. */
export function refChoices({ branches, commits }: RefList): RefChoice[] {
  const local = branches.filter((branch) => !branch.remote);
  const here = new Set(local.map(({ name }) => name));
  return [
    ...local
      .toSorted((a, b) => Number(b.current) - Number(a.current))
      .map(({ name, current }) => ({
        value: name,
        label: current ? `${name} (current branch)` : name,
        group: 'Branches on this computer',
      })),
    ...branches
      .filter((branch) => branch.remote)
      .map((found) => {
        const { remote, branch } = onRemote(found);
        return {
          value: found.name,
          label: `${branch} (${here.has(branch) ? 'on' : 'only on'} ${remote})`,
          group: `Branches on ${remote}`,
        };
      }),
    ...commits.map(({ sha, subject }) => ({
      value: sha,
      label: `${sha.slice(0, 8)} ${subject}`,
      group: 'Commits',
    })),
  ];
}

/** Every word has to be in the name or the group. */
export function filterChoices(choices: RefChoice[], text: string): RefChoice[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return choices.filter(({ value, label }) => {
    const all = `${value} ${label}`.toLowerCase();
    return words.every((word) => all.includes(word));
  });
}

const MAIN = ['origin/main', 'main', 'origin/master', 'master'];

/** What most people want: their branch against the main one, or their files when they are on it. */
export function defaultRange(refs: RefList, filesOnDisk: string): { base: string; head: string } {
  const current = refs.branches.find((branch) => branch.current)?.name;
  const plainName = (ref: string): string => {
    const known = refs.branches.find((branch) => branch.name === ref);
    return known?.remote ? onRemote(known).branch : ref;
  };
  const guess = refs.defaultBase || (refs.commits[0]?.sha ?? '');
  // The branch the remote starts on can be the one the person works on. Then it is no base.
  const other =
    current !== undefined && plainName(guess) === current && !MAIN.includes(current)
      ? MAIN.find((name) => refs.branches.some((branch) => branch.name === name))
      : undefined;
  const base = other ?? guess;
  return { base, head: current && current !== plainName(base) ? current : filesOnDisk };
}

/** Says that the files on disk are the same as the base, or ''. isClean: as git told it last. */
export function nothingOnDisk(base: string, { branches }: RefList, isClean: boolean): string {
  const current = branches.find((branch) => branch.current);
  const from = branches.find(({ name }) => name === base);
  if (!isClean || !from || from.sha !== current?.sha) return '';
  return `Your files on disk are the same as ${base}, so nothing changed. Pick something else to compare with.`;
}

const OTHERWISE = 'Press "Change" to pick something else, or everything in the project.';

/** Why these two cannot be compared, or ''. */
export function sameSides(base: string, head: string, { branches, commits }: RefList): string {
  const nameOf = (ref: string) => (commits.some(({ sha }) => sha === ref) ? ref.slice(0, 8) : ref);
  if (base === head)
    return `Both sides are ${nameOf(base)}, so there is nothing to compare. ${OTHERWISE}`;
  const shaOf = (ref: string) =>
    branches.find(({ name }) => name === ref)?.sha ?? commits.find(({ sha }) => sha === ref)?.sha;
  const sha = shaOf(base);
  if (sha === undefined || sha !== shaOf(head)) return '';
  return `${nameOf(base)} and ${nameOf(head)} hold the same code, so there is nothing to compare. ${OTHERWISE}`;
}
