// Folio como programa de computador (Windows e Mac): a mesma pasta de sempre, com o servidor do lado de dentro e uma janela
// só dele. O acervo fica na pasta de dados da pessoa. Sem internet funciona tudo o que não é consulta (SERVER.md).
import { app, BrowserWindow, Menu, dialog, session, shell, utilityProcess } from 'electron';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORTAS = [48795, 48796, 48797, 48798, 48799]; // (a primeira livre; quase sempre a mesma, e o navegador de dentro lembra-se dos ajustes)
const MAC = process.platform === 'darwin';
if (process.env.FOLIO_DADOS) app.setPath('userData', process.env.FOLIO_DADOS); // (para testar sem mexer no acervo)

let janela = null;
let servidor = null;
let casa = '';
let saindo = false;

const livre = (porta) =>
  new Promise((ok) => {
    const s = createServer().once('error', () => ok(false));
    s.listen(porta, '127.0.0.1', () => s.close(() => ok(true)));
  });

/** O servidor vive num processo ao lado: uma consulta demorada não prende a janela. */
async function ligar() {
  let queixa = '';
  for (const porta of PORTAS) {
    if (!(await livre(porta))) continue;
    casa = `http://localhost:${porta}`;
    queixa = '';
    const filho = utilityProcess.fork(join(RAIZ, 'servidor.mjs'), [], { env: { ...process.env, PORTA: String(porta), PASTA: join(app.getPath('userData'), 'dados') }, stdio: 'pipe', serviceName: 'Folio' });
    filho.stderr.on('data', (d) => (queixa = (queixa + d).slice(-1500)));
    filho.stdout.resume();
    let caiu = false;
    filho.once('exit', () => {
      caiu = true;
      if (saindo || filho !== servidor) return;
      dialog.showErrorBox('Folio', `The library stopped. Close Folio and open it again.\n\n${queixa}`);
      app.quit();
    });
    for (let i = 0; i < 150 && !caiu; i++) {
      // (a pasta tem de ser a nossa: outro Folio pode ter chegado antes a esta porta)
      const d = await fetch(`${casa}/api/estado`).then((r) => r.json(), () => null);
      if (d && d.pasta === join(app.getPath('userData'), 'dados')) return void (servidor = filho);
      await new Promise((ok) => setTimeout(ok, 100));
    }
    filho.kill();
  }
  throw new Error(queixa || `ports ${PORTAS[0]}–${PORTAS.at(-1)} are taken`);
}

// onde a janela estava
const LUGAR = () => join(app.getPath('userData'), 'janela.json');
function lugar() {
  try {
    const { x, y, width, height, cheia } = JSON.parse(readFileSync(LUGAR(), 'utf8'));
    if (width > 300 && height > 300) return { x, y, width, height, cheia };
  } catch {
    /* a primeira vez */
  }
  return { width: 1360, height: 860 };
}

/** Só sai para o navegador o que é endereço de verdade. */
const fora = (url) => /^(?:https?|mailto):/i.test(url) && shell.openExternal(url);
const daqui = (url) => {
  try {
    return new URL(url).origin === casa;
  } catch {
    return false;
  }
};

function abrir() {
  const { cheia, ...onde } = lugar();
  janela = new BrowserWindow({
    ...onde, minWidth: 380, minHeight: 480, show: false, title: 'Folio', backgroundColor: '#e6e3db', autoHideMenuBar: true,
    ...(!MAC && existsSync(join(RAIZ, 'icons', 'icon-512.png')) && { icon: join(RAIZ, 'icons', 'icon-512.png') }),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required', spellcheck: false },
  });
  if (cheia) janela.maximize();
  janela.once('ready-to-show', () => janela.show());
  janela.on('close', () => {
    try {
      writeFileSync(LUGAR(), JSON.stringify({ ...janela.getNormalBounds(), cheia: janela.isMaximized() }));
    } catch {
      /* fica o lugar de antes */
    }
  });
  janela.on('closed', () => (janela = null));
  const w = janela.webContents;
  w.setWindowOpenHandler(({ url }) => (daqui(url) || fora(url), { action: 'deny' }));
  w.on('will-navigate', (e, url) => daqui(url) || (e.preventDefault(), fora(url)));
  janela.loadURL(casa);
}

function menu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(MAC ? [{ role: 'appMenu' }] : []),
      { role: 'fileMenu' },
      { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'toggleDevTools' }] },
      { role: 'windowMenu' },
      { role: 'help', submenu: [{ label: 'Folder of the library', click: () => shell.openPath(join(app.getPath('userData'), 'dados')) }] },
    ]),
  );
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!janela) return casa && abrir();
    if (janela.isMinimized()) janela.restore();
    janela.focus();
  });
  app.on('window-all-closed', () => MAC || app.quit());
  app.on('activate', () => !janela && casa && abrir());
  app.on('before-quit', () => {
    saindo = true;
    if (servidor) servidor.kill();
  });
  app.whenReady().then(async () => {
    menu();
    const pode = new Set(['fullscreen', 'clipboard-sanitized-write', 'persistent-storage', 'screen-wake-lock']);
    session.defaultSession.setPermissionRequestHandler((w, qual, ok) => ok(pode.has(qual)));
    session.defaultSession.setPermissionCheckHandler((w, qual) => pode.has(qual));
    try {
      await ligar();
      abrir();
    } catch (e) {
      dialog.showErrorBox('Folio', `Folio could not start.\n\n${e.message}`);
      app.quit();
    }
  });
}
