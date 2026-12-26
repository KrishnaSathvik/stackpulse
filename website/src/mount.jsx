import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';

// Built pages already hold their HTML (see prerender in vite.config.js), so React takes that over.
// `vite dev` serves an empty root, so React draws the page there.
export function mount(page) {
  const root = document.getElementById('root');
  const app = <StrictMode>{page}</StrictMode>;
  if (root.hasChildNodes()) hydrateRoot(root, app);
  else createRoot(root).render(app);
}
