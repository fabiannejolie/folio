# The optional server

Folio still runs as plain files. With `servidor.mjs` it also gets a library kept on disk, the dictionary, the encyclopedia and the AI.

- `node servidor.mjs` (or `iniciar.cmd` on Windows), then open http://localhost:8795. It needs Node 22 or newer; there is nothing to install. `PORTA` and `PASTA` choose another port and folder.
- It answers this computer only. Your books, notes, covers and settings are in `dados/` (SQLite and files), which git ignores.
- To read on your phone, publish the port on your own Tailscale network: `tailscale serve --bg --https=8795 http://127.0.0.1:8795` (`tailscale serve --https=8795 off` undoes it).
- The AI needs a Gemini key of your own (aistudio.google.com), set in Settings and kept in `dados/config.json`. To use another model, add `"modelo"` to that file.
- For a backup, stop the server and copy the `dados` folder.
- On the Cloudflare site (`npm run site`), the dictionary, the encyclopedia and the AI run in the Worker (`worker/folio.js`). It keeps the key, the maps and the conversations; the books stay on your devices and Google Drive. Keep the site behind Cloudflare Access: whoever opens it uses your key.

## What leaves the computer
- Reading aloud: nothing, the voice runs in the browser.
- Dictionary: the word, to Portuguese Wiktionary and Dicionário Aberto.
- Encyclopedia: the word, to Wikipedia.
- AI: the book's text, to Google (Gemini), only when it is used. On a free key, Google may use it to train its models, and people may read it.

## Credits
- Voice: tiny-voca-ptbr by SemFence / Gustavo Toledo, weights CC BY 4.0, code Apache 2.0 (`voz/NOTICE`).
- English voice: tiny-voca and its phonemizer dizione by Muhammed Nazeem, Apache 2.0; dictionary from CMUdict (`voz/en`).
- Dictionary: Wiktionary, CC BY-SA 4.0; Dicionário Aberto (Cândido de Figueiredo, 1913).
- Encyclopedia: Wikipedia, CC BY-SA 4.0.
