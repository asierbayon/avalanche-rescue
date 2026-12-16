import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'

// A second build for double-clicking a local file. Inline fonts and textures
// as well as the lazy 3D engine so it needs neither HTTP nor network access.
const result = await build({
  configFile: false,
  base: './',
  logLevel: 'error',
  plugins: [
    {
      name: 'standalone-head',
      transformIndexHtml: {
        order: 'pre',
        // Vite always emits separate files for <link> assets. Both images
        // are already inlined via the menu's CSS and wordmark.
        handler: (html) => html.replace(/<link rel="(?:preload|icon)"[^>]*>/g, ''),
      },
    },
  ],
  build: {
    target: 'es2022',
    write: false,
    assetsInlineLimit: 16 * 1024 ** 2,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})

const outputs = (Array.isArray(result) ? result : [result]).flatMap((item) => item.output)
const entry = outputs.find((asset) => asset.fileName === 'index.html')
const css = outputs.find((asset) => asset.fileName.endsWith('.css'))
const js = outputs.find((chunk) => chunk.type === 'chunk' && chunk.isEntry)
if (!entry || !css || !js || outputs.length !== 3) {
  throw new Error(
    'Expected one HTML, stylesheet and JS bundle. Found ' +
      outputs.map((asset) => asset.fileName).join(', '),
  )
}

const credits = await Promise.all(
  [
    'three',
    'lucide',
    '@fontsource-variable/inter',
    '@fontsource/barlow-condensed',
    '@fontsource/ibm-plex-mono',
    'vite',
  ].map(async (name) => {
    const file = name === 'vite' ? 'LICENSE.md' : 'LICENSE'
    const text = await readFile('node_modules/' + name + '/' + file, 'utf8')
    return name + '\n\n' + text.split('# Licenses of bundled dependencies')[0].trim()
  }),
)
const notices = credits.join('\n\n' + '='.repeat(60) + '\n\n') + '\n'
const inline = entry.source
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css.source + '</style>')
  .replace(
    /<script type="module"[^>]*><\/script>/,
    () => '<script type="module">' + js.code.replace(/<\/script/gi, '<\\/script') + '</script>',
  )
  .replace(
    '</body>',
    () => '<script id="third-party-notices" type="text/plain">\n' + notices + '</script>\n  </body>',
  )

await mkdir('dist', { recursive: true })
await writeFile('dist/THIRD_PARTY_NOTICES.txt', notices)
await writeFile('dist/avalanche-rescue.html', inline)
console.log('Built dist/avalanche-rescue.html (' + (Buffer.byteLength(inline) / 1e6).toFixed(2) + ' MB)')
