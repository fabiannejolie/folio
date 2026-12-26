// Monta o programa a partir do Electron já baixado, sem instalar pacotes:
//   node desktop/montar.mjs <electron-vX-win32-x64.zip | electron-vX-darwin-arm64.zip> <pasta de saída>
// No Windows sai uma pasta Folio com o Folio.exe. No Mac (rodar lá: é preciso o codesign), o Folio.app.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const [zip, saida] = process.argv.slice(2).map((p) => resolve(p));
if (!zip || !saida) throw new Error('uso: node desktop/montar.mjs <electron.zip> <saída>');
const mac = /darwin/.test(basename(zip));
const VERSAO = JSON.parse(readFileSync(join(RAIZ, 'desktop', 'versao.json'), 'utf8')).versao;
const VAI = ['index.html', 'manifest.webmanifest', 'sw.js', 'servidor.mjs', 'css', 'js', 'fonts', 'icons', 'assets', 'vendor', 'voz', 'servidor', 'SERVER.md', 'LICENSE', 'COPYRIGHT'];

const base = join(saida, mac ? 'mac' : 'Folio');
if (existsSync(base)) throw new Error(`${base} já existe: apague ou escolha outra saída`);
mkdirSync(base, { recursive: true });
if (mac) execFileSync('ditto', ['-x', '-k', zip, base]);
else execFileSync('C:/Windows/System32/tar.exe', ['-xf', zip, '-C', base]);

const recursos = mac ? join(base, 'Electron.app', 'Contents', 'Resources') : join(base, 'resources');
rmSync(join(recursos, 'default_app.asar'), { force: true });
const dentro = join(recursos, 'app');
mkdirSync(join(dentro, 'desktop'), { recursive: true });
for (const f of VAI) cpSync(join(RAIZ, f), join(dentro, f), { recursive: true, preserveTimestamps: true });
cpSync(join(RAIZ, 'desktop', 'main.mjs'), join(dentro, 'desktop', 'main.mjs'));
writeFileSync(join(dentro, 'package.json'), JSON.stringify({ name: 'folio', productName: 'Folio', version: VERSAO, main: 'desktop/main.mjs' }, null, 2));

if (!mac) {
  const exe = join(base, 'Folio.exe');
  renameSync(join(base, 'electron.exe'), exe);
  // o ícone e o nome no arquivo, com o rcedit (RCEDIT=caminho)
  if (process.env.RCEDIT)
    execFileSync(process.env.RCEDIT, [exe, '--set-icon', join(RAIZ, 'desktop', 'folio.ico'), '--set-version-string', 'ProductName', 'Folio', '--set-version-string', 'FileDescription', 'Folio', '--set-version-string', 'CompanyName', '', '--set-version-string', 'InternalName', 'Folio', '--set-version-string', 'OriginalFilename', 'Folio.exe', '--set-file-version', VERSAO, '--set-product-version', VERSAO]);
  // o instalador, com o NSIS (MAKENSIS=caminho)
  if (process.env.MAKENSIS) execFileSync(process.env.MAKENSIS, ['/V2', '/INPUTCHARSET', 'UTF8', `/DVERSAO=${VERSAO}`, `/DORIGEM=${base}`, `/DDESTINO=${join(saida, `Folio-${VERSAO}-windows.exe`)}`, join(RAIZ, 'desktop', 'instalador.nsi')], { stdio: 'inherit' });
  console.log(join(base, 'Folio.exe'));
} else {
  const app = join(base, 'Folio.app');
  renameSync(join(base, 'Electron.app'), app);
  const plist = join(app, 'Contents', 'Info.plist');
  const poe = (k, v) => execFileSync('/usr/bin/plutil', ['-replace', k, '-string', v, plist]);
  poe('CFBundleName', 'Folio');
  poe('CFBundleDisplayName', 'Folio');
  poe('CFBundleIdentifier', 'app.folio.desktop');
  poe('CFBundleShortVersionString', VERSAO);
  poe('CFBundleVersion', VERSAO);
  // o ícone, dos tamanhos que o Mac pede
  const set = join(base, 'folio.iconset');
  mkdirSync(set);
  for (const n of [16, 32, 128, 256, 512]) for (const k of [1, 2]) if (n * k <= 512) execFileSync('/usr/bin/sips', ['-z', String(n * k), String(n * k), join(RAIZ, 'icons', 'icon-512.png'), '--out', join(set, `icon_${n}x${n}${k > 1 ? '@2x' : ''}.png`)], { stdio: 'ignore' });
  execFileSync('/usr/bin/iconutil', ['-c', 'icns', set, '-o', join(app, 'Contents', 'Resources', 'electron.icns')]);
  rmSync(set, { recursive: true });
  // (mexido o conteúdo, a assinatura tem de ser refeita; esta vale neste Mac, não é a da Apple)
  execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', app]);
  console.log(app);
}
