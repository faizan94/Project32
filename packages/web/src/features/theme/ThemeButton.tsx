import { Moon, Sun } from 'lucide-react';
import { useLayoutEffect } from 'react';
import { IconButton } from '../../design/Button.tsx';
import { useSettings } from '../../state/settings.ts';

export function toggleTheme(): void {
  useSettings.setState(({ theme }) => ({ theme: theme === 'dark' ? 'light' : 'dark' }));
}

export function ThemeButton() {
  const theme = useSettings((settings) => settings.theme);
  useLayoutEffect(() => {
    document.documentElement.dataset['theme'] = theme;
  }, [theme]);
  return (
    <IconButton
      icon={theme === 'dark' ? Sun : Moon}
      label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
      onClick={toggleTheme}
    />
  );
}
