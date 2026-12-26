import { build, defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const DIST = resolve(import.meta.dirname, 'dist')
const ROOT = '<div id="root"></div>'

// Put each page's HTML into the built file, so search engines and readers without scripts get the
// text. The build stops if a page would go out empty or point at an image that isn't there.
async function prerender() {
  const outDir = resolve(import.meta.dirname, 'node_modules/.prerender')
  await build({
    configFile: false,
    root: import.meta.dirname,
    publicDir: false,
    logLevel: 'warn',
    plugins: [react()],
    build: { ssr: 'src/prerender.jsx', outDir, emptyOutDir: true, rollupOptions: { output: { entryFileNames: 'prerender.mjs' } } },
  })
  const { pages } = await import(pathToFileURL(resolve(outDir, 'prerender.mjs')).href)
  for (const [file, render] of Object.entries(pages)) {
    const path = resolve(DIST, file)
    const shell = readFileSync(path, 'utf8')
    const html = render()
    if (!shell.includes(ROOT)) throw new Error(`prerender: no empty root in ${file}`)
    if (!html.includes('<h1')) throw new Error(`prerender: ${file} has no heading`)
    for (const [, url] of html.matchAll(/(?:src|srcSet)="(\/[^"]+)"/g)) {
      if (!existsSync(resolve(DIST, '.' + url))) throw new Error(`prerender: ${file} uses ${url}, which the build did not write`)
    }
    writeFileSync(path, shell.replace(ROOT, () => `<div id="root">${html}</div>`))
  }
  rmSync(outDir, { recursive: true, force: true })
}

// Static hosts that only look up docs/index.html miss the extensionless /docs URL
// and can fall through to the homepage. Emit docs.html and rewrite dev/preview.
function pages() {
  const rewrite = (req, _res, next) => {
    const path = req.url?.split('?')[0]
    if (path === '/docs') req.url = '/docs/'
    next()
  }
  return {
    name: 'pages',
    configureServer(server) { server.middlewares.use(rewrite) },
    configurePreviewServer(server) { server.middlewares.use(rewrite) },
    async closeBundle() {
      await prerender()
      copyFileSync(resolve(DIST, 'docs/index.html'), resolve(DIST, 'docs.html'))
    },
  }
}

export default defineConfig({
  plugins: [react(), pages()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        docs: resolve(import.meta.dirname, 'docs/index.html'),
      },
    },
  },
})
