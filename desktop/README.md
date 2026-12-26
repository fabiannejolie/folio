# Folio for the desktop

An [Electron](https://www.electronjs.org) window round the files the website serves. The app itself lives in the folders
above; nothing there is changed for the desktop.

| File | What it does |
| --- | --- |
| `main.cjs` | Serves the app under `app://folio`, opens files from the file manager, saves before closing, menus |
| `updates.cjs` | Looks for new versions among the releases on GitHub |
| `electron-builder.yml` | What goes into the installers |
| `build/installer.nsh` | "Open with" on Windows, without becoming the default for PDFs |
| `test/app.test.cjs` | Starts the real app and goes through all that |
| `test/start.test.cjs` | Only that it starts, for GitHub's Intel Macs, which can't draw the shelf |
| `test/update.test.cjs` | Builds two versions and lets the first update itself to the second |

## Working on it

Needs Node 22.12 or later.

```bash
npm ci
npm start        # the app, straight from the folders above
npm test
npm run test:update
npm run dist     # installers for this system, in dist/
```

## Making a release

Add the version's notes, `releases/1.2.0.md`, in a pull request. **Merging it releases that version:** GitHub builds and tries
the apps on Windows, macOS and Linux and, if all is well, publishes them with these notes and sets the tag. Nothing else holds
a version number. The downloads are written in where the notes say `<!-- download -->`, else at the end. A version like
`1.2.0-beta.1` becomes a pre-release.

If a test fails, nothing is published: once the repair is merged, it is tried again. The job **mac, tried out** needs a Mac
with Apple silicon, which GitHub doesn't always have free; if it gives up waiting, the release goes on without it.

To try the installers before anyone sees them: **Actions ▸ Desktop ▸ Run workflow** with a version makes a draft.

## Good to know

- **Not signed yet.** Windows shows a SmartScreen warning ("More info" ▸ "Run anyway"). macOS blocks the first start; it is
  allowed under System Settings ▸ Privacy & Security ▸ "Open Anyway".
- **Updates.** Folio looks among the published releases soon after it starts and once a day. The Windows app and the AppImage
  fetch a new version by themselves and put it in place when Folio is closed. On macOS (until the app is signed) and with the
  `.deb`, Folio says that there is one and opens the download. It can be switched off in the Help menu (Alt shows the menu on
  Windows and Linux). A release needs its `latest*.yml` files: the apps read them.
- **The library is the app's own**, apart from the website's. Books are moved with a backup from the one restored in the other.
- **Never change** the `app://folio` address (`main.cjs`), the `appId` or `productName`: libraries are found by them.
