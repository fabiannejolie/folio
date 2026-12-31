// The app's files, copied as they are into www/ for Capacitor and the site (no build).
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';

rmSync('www', { recursive: true, force: true });
for (const f of ['_headers', 'index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'fonts', 'icons', 'assets', 'vendor', 'voz']) cpSync(f, `www/${f}`, { recursive: true });

// the site's cache is named after what is in it: any change reaches the browsers that have it
const hash = createHash('sha256');
for (const f of readdirSync('www', { recursive: true }).sort()) if (statSync(`www/${f}`).isFile()) hash.update(f).update(readFileSync(`www/${f}`));
const sw = readFileSync('www/sw.js', 'utf8');
const named = sw.replace(/^const VERSION = '.*?';/m, `const VERSION = '${hash.digest('hex').slice(0, 12)}';`);
if (named === sw) throw new Error('sw.js: no VERSION to set');
writeFileSync('www/sw.js', named);

// and it has to hold every part of the app, or it would not open offline
const files = JSON.parse(sw.match(/const FILES = (\[.*?\]);/s)[1]);
const missing = readdirSync('js', { recursive: true }).map((f) => `js/${f.replaceAll('\\', '/')}`).filter((f) => f.endsWith('.js') && !files.includes(f));
if (missing.length) throw new Error(`sw.js: not in FILES: ${missing.join(', ')}`);
