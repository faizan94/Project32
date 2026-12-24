import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../api/queries.ts';
import { AskHost } from '../design/ask.tsx';
import { ToastHost } from '../design/toast.tsx';
import { registerFeatures } from '../plugins/registry.tsx';
import { useLoadWorkspace, WorkspaceContext } from '../state/workspace.ts';
import { features } from './features.ts';
import { Shell } from './Shell.tsx';

registerFeatures(features);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WithWorkspace />
    </QueryClientProvider>
  );
}

function WithWorkspace() {
  return (
    <WorkspaceContext value={useLoadWorkspace()}>
      <Shell />
      <AskHost />
      <ToastHost />
    </WorkspaceContext>
  );
}
