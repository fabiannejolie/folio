# Folio Android (etapa 1: o app) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. A otimização (etapa 2) ganha plano próprio depois da medição no tablet.

**Goal:** APK do Folio para o Galaxy Tab S10 Lite, em tela cheia, offline, com importar, exportar e backup.

**Architecture:** Capacitor 9 embrulha os arquivos atuais (copiados para `www/`, sem bundler). Todo o JS específico do app fica em `js/native.js`, que usa `window.Capacitor` e não faz nada no navegador. O que o Android exige em Java fica em `MainActivity` e num único plugin, `Incoming`.

**Tech Stack:** Capacitor 9.2.1, `@capacitor/filesystem`, `@capacitor/share`, JDK 21, Android SDK 37 (minSdk 26), Node 24 `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-23-folio-android-design.md`

## Global Constraints

- O JavaScript continua sem build. No navegador, o comportamento não muda.
- Sem limite próprio de armazenamento.
- Chave de assinatura fora do repositório: `D:\Android\keys\folio.keystore`; senha em `~/.gradle/gradle.properties`.
- Ferramentas em `D:\Android` (C: tem pouco espaço). `appId` `local.folio.reader`, nome `Folio`.
- Commits sem atribuição ao Claude. Branch `android-app`.

## Review Focus

1. Backup de centenas de MB: vai para o disco em pedaços, sem base64 do arquivo inteiro (Task 3, teste).
2. Compartilhamento cancelado: nenhum erro, nenhuma mensagem de sucesso (Task 3, teste).
3. Disco cheio ao importar: aviso "No room left", não "can't read" (Task 4).
4. PDF recebido com o app fechado ou aberto: entra uma vez só (Task 5, verificação no tablet).
5. Voltar com livro, painel ou menu aberto: fecha um nível, não sai do app (Task 2, teste).

---

### Task 1: Ferramentas, projeto Android e APK que abre em tela cheia
**Files:** `package.json`, `capacitor.config.json`, `scripts/web.mjs`, `.gitignore`, `android/**`, `android/app/src/main/java/local/folio/reader/MainActivity.java`, `js/main.js` (registro do service worker)
- [ ] JDK 21 e Android cmdline-tools em `D:\Android`; `platform-tools`, `platforms;android-37*`, build-tools.
- [ ] `scripts/web.mjs` copia `index.html manifest.webmanifest css js fonts icons assets vendor` para `www/`.
- [ ] `npm run apk` = web + `cap sync android` + `gradlew assembleDebug`, assinado com a chave própria.
- [ ] `MainActivity`: modo imersivo (barras somem, voltam por gesto; reaplicado ao recuperar o foco); ícone do Folio.
- [ ] Service worker não registra quando `window.Capacitor?.isNativePlatform()`.
- [ ] Verificar: build SUCCESSFUL, `apksigner verify` ok, `aapt2 dump badging` mostra `local.folio.reader`. Commit.

### Task 2: Voltar
**Files:** Create `js/native.js`, `test/native.test.mjs`; Modify `js/main.js`, `MainActivity.java`
**Produces:** `isApp(): boolean`; `back(app): boolean` (true se fechou algo); `window.folio.back()`.
- [ ] Teste: sem nada aberto → `false`; com `reader.isOpen`, `ui.popped`, `ui.panelMode` ou `peek` → `true` e um `keydown` `Escape`.
- [ ] Implementar reaproveitando o Escape de `onKey`. `MainActivity` chama `folio.back()`; se `false`, `moveTaskToBack(true)`.
- [ ] `node --test` passa. Commit.

### Task 3: Exportar e backup pelo Android
**Files:** Modify `js/native.js`, `js/main.js` (`giveFile`), `test/native.test.mjs`
**Produces:** `shareFile(file: File, title: string): Promise<boolean>`.
- [ ] Testes: 7 MB geram `writeFile` + 2 `appendFile` de no máximo 3 MiB cujos bytes remontam o original; `Share.share` recebe a URI; rejeição `Share canceled` → `false`; outro erro propaga.
- [ ] Implementar no cache do app (`directory: 'CACHE'`, pasta `out/`, apagada antes de cada envio). `giveFile` delega quando `isApp()`.
- [ ] `node --test` passa. Commit.

### Task 4: Armazenamento
**Files:** Modify `js/library.js`, `js/pagestore.js`, `js/ui-panel.js`, `test/native.test.mjs`
**Produces:** `pagestore.clear(): Promise<void>`; `withRoom(save: () => Promise, free: () => Promise): Promise` em `library.js`.
- [ ] Teste: `withRoom` chama `free` e tenta de novo uma vez em `QuotaExceededError`; na segunda falha lança `Error('No room left on this device')`; outros erros passam direto.
- [ ] `importFiles` salva com `withRoom(…, pagestore.clear)` e deixa o erro de espaço subir (o `queueImport` mostra).
- [ ] No app, esconder o aviso "Add Folio to the Home Screen". O medidor de espaço já existe.
- [ ] `node --test` passa. Commit.

### Task 5: Abrir com, compartilhar para o Folio e pastas
**Files:** Create `android/app/src/main/java/local/folio/reader/Incoming.java`; Modify `AndroidManifest.xml`, `MainActivity.java`, `js/native.js`, `js/main.js`, `js/ui-shelf.js` se preciso, `test/native.test.mjs`
**Produces:** plugin `Incoming`: `take()` e `pickFolder()` → `{files: [{path, name, rel}]}`; evento `incoming`. JS: `toFiles(list): Promise<{file: File, rel: string}[]>`, `receive(app)`, `pickFolder(app)`.
- [ ] Teste: `toFiles` mantém nome e caminho relativo; um item ilegível é pulado sem perder os outros.
- [ ] Intent filters `VIEW`, `SEND`, `SEND_MULTIPLE` para `application/pdf`; cópias em `cache/incoming/`, apagadas depois de importadas.
- [ ] Pasta: `ACTION_OPEN_DOCUMENT_TREE`, subpastas viram seções via `app.addFolder(files, pathOf)`.
- [ ] `node --test` passa, build ok. Commit.

### Task 6: Instalar no tablet e conferir
- [ ] `adb install -r`. Conferir: tela cheia, modo avião, importar, abrir com, pasta, voltar, exportar, backup e restauração, reinstalar sem perder livros.
