// Turns the single-file build into the page body claude.ai artifacts expect
// (they add their own <html>/<head>/<body> skeleton when publishing).
import fs from 'node:fs'

const file = new URL('../dist-preview/index.html', import.meta.url)
const html = fs.readFileSync(file, 'utf8')
const head = html.match(/<head>([\s\S]*?)<\/head>/)[1]
const body = html.match(/<body>([\s\S]*?)<\/body>/)[1]
const keep = head
  .replace(/<meta charset[^>]*>/i, '')
  .replace(/<meta name="viewport"[^>]*>/i, '')
  .replace(/<link rel="icon"[^>]*>/i, '')
  .replace(/<title>[^<]*<\/title>/, '<title>myphoto preview</title>')
  .replace(/<script type="module"/, '<script type="module" defer')
const page = `${keep.trim()}\n<meta name="claude:viewport-fit-sides" content="cover">\n${body.trim()}\n`
fs.writeFileSync(new URL('../dist-preview/myphoto-preview.html', import.meta.url), page)
console.log(`dist-preview/myphoto-preview.html (${(page.length / 1024).toFixed(0)} KB)`)
