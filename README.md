# Folio

Uma biblioteca pessoal no navegador: seus PDFs, EPUBs e textos viram livros numa estante 3D, para abrir, folhear, riscar e anotar. Funciona sem internet, e os livros ficam no seu aparelho.

*A personal library in the browser: a 3D bookshelf and reader for PDF, EPUB and plain text, with ink, notes, sync through your own Google Drive and an optional AI. Plain JavaScript, no build step. This is a changed version of [proclus381/folio](https://github.com/proclus381/folio).*

![A estante, com um livro de capa verde em destaque](docs/fotos/estante.webp)
![Um livro aberto sobre a mesa, com a sombra da janela](docs/fotos/livro.webp)

## O que faz

- **Ler:** PDFs como são; EPUB, texto e Markdown compostos em páginas de livro.
- **Marcar:** marca-texto, caneta, lápis, texto digitado, marcadores e notas presas a um trecho.
- **Procurar:** a lupa procura no texto de todos os livros da estante e abre na página achada.
- **Consultar:** dicionário e Wikipédia num segundo livro, ao lado do que você lê.
- **Ouvir:** leitura em voz alta feita no próprio navegador.
- **Perguntar (opcional):** conversa sobre o livro e mapa dos episódios pelo Gemini, com uma chave sua.
- **Levar para outro aparelho:** sincronização pelo seu Google Drive, ou tudo num arquivo só (abaixo).

## O que é de quem

| Parte | Autoria |
|---|---|
| A estante, os livros em 3D, a leitura, as canetas e a composição de EPUB e texto | [proclus381/folio](https://github.com/proclus381/folio) |
| A interface em português, a voz, o dicionário e a Wikipédia, as notas, a IA e o servidor local | [JulioNectar/folio](https://github.com/JulioNectar/folio) |
| O que está na lista a seguir | esta versão |

- Sincronização pelo Google Drive: livros, posição, marcações, notas, capas e estantes.
- Site privado na Cloudflare: o dicionário, a Wikipédia e a IA rodam num Worker, com os dados num Durable Object (SQLite).
- Busca no texto de todos os livros.
- IA pelo Gemini. O mapa de um livro continua de onde parou depois de uma falha, sem pagar de novo pelo que já foi lido.
- Primeira abertura com menos travadas, PDFs grandes lidos aos pedaços e reabertura a partir da cópia guardada.
- Uma política de segurança (CSP) que barra scripts de fora e envio de dados a endereços desconhecidos.
- Texto digitado na página e botões de zoom.
- App Android (Capacitor). A virada de página no tablet testado passou de cerca de 25 para 55 quadros por segundo ([medição](docs/medicao-virada.md)).

## Rodar no computador

Precisa do [Node](https://nodejs.org) 24. Não há nada para instalar nem compilar:

```sh
node servidor.mjs
```

Abra http://localhost:8795. No Windows, `iniciar.cmd` faz os dois passos. Os livros ficam na pasta `dados/`, que o git ignora. A chave da IA, o uso no celular e o que sai do computador estão em [SERVER.md](SERVER.md).

## Testes

```sh
npm test
```

Rodam em poucos segundos, só com o Node, e o GitHub os repete a cada envio ([tests.yml](.github/workflows/tests.yml)).

## Cópia de segurança

Em Ajustes, "Salvar tudo em um arquivo" gera um ZIP com os PDFs, os textos de origem, as capas, as marcações, as notas, os mapas da IA, as estantes e os ajustes. Os PDFs abrem sem o Folio.

- Restaurar nunca apaga nada: o que falta é acrescentado, e o que já existe fica como está. A posição de leitura é a mais recente das duas.
- Se o arquivo de um livro não estiver ao alcance na hora, o livro fica de fora e o Folio avisa qual é.
- As conversas com a IA ficam no servidor e não entram no ZIP. No servidor local, copiar a pasta `dados/` com ele parado guarda também as conversas.

## Publicar o site

```sh
npm run site
```

Copia os arquivos para `www/` e publica com o Wrangler, na sua conta da Cloudflare ([wrangler.jsonc](wrangler.jsonc)). Antes de usar:

- Ponha o site atrás do Cloudflare Access. **Sem isso, quem abrir o endereço usa a sua chave da IA.**
- Para sincronizar pelo Drive, crie um cliente OAuth no Google e guarde os dois valores com `npx wrangler secret put GOOGLE_CLIENT_ID` e `npx wrangler secret put GOOGLE_CLIENT_SECRET`.

## Onde está cada coisa

| Pasta | O que tem |
|---|---|
| `js/` | o aplicativo, em módulos do navegador (`js/type/` compõe os textos, `js/dict/` lê dicionários) |
| `servidor.mjs`, `servidor/` | o servidor local, com SQLite |
| `worker/` | o servidor do site, na Cloudflare |
| `test/` | os testes |
| `scripts/` | a cópia para `www/` e o APK |
| `vendor/` | three.js, PDF.js e pdf-lib |
| `voz/` | as vozes |
| `android/`, `desktop/` | os aplicativos para Android e computador |

## Licença

[GPL 3](LICENSE). Os autores e as licenças das partes de terceiros estão em [COPYRIGHT](COPYRIGHT).
