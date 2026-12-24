// The app's files, copied as they are into www/ for Capacitor and the site (no build).
import { cpSync, rmSync } from 'node:fs';

rmSync('www', { recursive: true, force: true });
for (const f of ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'fonts', 'icons', 'assets', 'vendor']) cpSync(f, `www/${f}`, { recursive: true });
