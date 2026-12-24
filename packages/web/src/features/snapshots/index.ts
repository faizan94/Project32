import { Camera } from 'lucide-react';
import { api, errorText } from '../../api/client.ts';
import { keys, queryClient, useProject } from '../../api/queries.ts';
import { ask } from '../../design/ask.tsx';
import { toast } from '../../design/toast.tsx';
import type { Action, Feature } from '../../plugins/types.ts';

/** Only a plain folder needs these. In a git repository the commits do this job. */
function useSnapshotActions(): Action[] {
  const { data } = useProject();
  if (!data?.plainFolder) return [];
  return [
    {
      id: 'save-snapshot',
      title: 'Save snapshot',
      group: 'Review',
      keywords: 'keep copy version folder',
      icon: Camera,
      phrases: ['take a snapshot', 'save a snapshot'],
      run: () => void askSnapshot(),
    },
  ];
}

async function askSnapshot(): Promise<void> {
  const note = await ask({
    title: 'Save a snapshot?',
    body: 'A snapshot remembers how every file in this folder looks now. Later you can review what changed since then. Your files stay as they are.',
    confirm: 'Save snapshot',
    input: { label: 'Note (optional)', placeholder: 'Before the new pricing', maxLength: 200 },
  });
  if (note === null) return;
  try {
    queryClient.setQueryData(keys.refs, await api.saveSnapshot(note));
    toast('Snapshot saved', 'added');
  } catch (error) {
    toast(errorText(error), 'removed');
  }
}

export const snapshots: Feature = { id: 'snapshots', useActions: useSnapshotActions };
