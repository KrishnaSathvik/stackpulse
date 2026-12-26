// Run at build time only (vite.config.js): each page as HTML, so it can be read without scripts.
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import App from './App.jsx';
import DocsPage from './DocsPage.jsx';

const html = page => renderToString(<StrictMode>{page}</StrictMode>);

export const pages = {
  'index.html': () => html(<App />),
  'docs/index.html': () => html(<DocsPage />),
};
