import { PRODUCT } from '@p32/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// First, because it sets the order of the CSS layers.
import './design/styles.css';
import { App } from './app/App.tsx';

document.title = PRODUCT.name;
const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
