import 'react';

declare module 'react' {
  // Lets a component pass a value to a CSS variable.
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
