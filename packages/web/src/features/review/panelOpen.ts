import { useIsNarrow } from '../../state/narrow.ts';
import { useSettings } from '../../state/settings.ts';
import { useTarget } from '../../state/workspace.ts';

/** The review panel folds by itself when the inspector needs the room. The person can override it. */
export function usePanelOpen(): [open: boolean, toggle: () => void] {
  const chosen = useSettings((settings) => settings.reviewPanelOpen);
  const narrow = useIsNarrow();
  const inspectorOpen = useTarget() !== null;
  const automatic = !(narrow && inspectorOpen);
  const open = chosen ?? automatic;
  const toggle = () => useSettings.setState({ reviewPanelOpen: open === automatic ? !open : null });
  return [open, toggle];
}
