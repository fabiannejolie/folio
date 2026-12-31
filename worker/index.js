// The private site's sign-in to Google Drive. A page can only hold Google's access for an hour; what renews it is kept
// here in a cookie no script can read, and the key it takes stays with the Worker. Nothing is stored, and no book passes
// through: the page talks to Drive itself. (The files of the site are served without this: wrangler.jsonc.)
const PRIVACY = `<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Folio: privacidade</title>
<body style="font:17px/1.6 Georgia,serif;max-width:36em;margin:3em auto;padding:0 1em"><h1>Privacidade</h1>
<p>O Folio é um leitor de uso pessoal. Seus livros, anotações e lugar de leitura ficam no seu aparelho e, se você ligar a sincronização, na pasta "Folio" do seu próprio Google Drive.</p>
<p>O Folio só enxerga os arquivos que ele mesmo criou no Drive.</p>
<p>O servidor do site, na Cloudflare, guarda a chave da IA, as palavras e os artigos já consultados, as conversas e os mapas dos livros. Enquanto um mapa está sendo feito, guarda também o texto do livro, que é apagado quando o mapa fica pronto. Se o mapa falhar e não for pedido de novo, o texto é apagado quando o servidor reiniciar depois de 30 dias. O mapa e as conversas são apagados junto com o livro.</p>
<p>Se você usar a IA, o texto do livro, ou a parte dele que a pergunta pede, vai para o Google (Gemini). Com uma chave gratuita, o Google pode usar esse texto para treinar os modelos dele, e pessoas podem lê-lo. As palavras que você procura vão para o Wikcionário, o Dicionário Aberto e a Wikipédia. Os dicionários que você baixa vêm do GitHub.</p>
<p>Para retirar o acesso, desligue a sincronização nos ajustes ou remova o Folio em <a href="https://myaccount.google.com/connections">myaccount.google.com/connections</a>.</p>`;
const KEEP = '__Host-folio-drive';
const ASKED = '__Host-folio-asked';
const cookie = (name, value, age, site) => `${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=${site}`;
const read = (req, name) => (req.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
const KEPT = 400 * 86400; // (the longest a browser allows; counted anew at every use)

const google = (env, fields) =>
  fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...fields }),
  });

const home = (url, ...cookies) => {
  const headers = new Headers({ Location: `${url.origin}/`, 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
};

// the dictionary, the encyclopedia and the AI (folio.js)
export { Folio } from './folio.js';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const back = `${url.origin}/auth/callback`;
    const at = `${req.method} ${url.pathname}`;

    if (url.pathname.startsWith('/api/')) return env.FOLIO.get(env.FOLIO.idFromName('folio')).fetch(req);

    // (the address the Google consent screen gives)
    if (at === 'GET /auth/privacy') return new Response(PRIVACY, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

    if (at === 'GET /auth/start') {
      const state = crypto.randomUUID();
      const to = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      to.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: back, response_type: 'code', scope: 'https://www.googleapis.com/auth/drive.file', access_type: 'offline', prompt: 'consent', state });
      return new Response(null, { status: 302, headers: { Location: to.href, 'Set-Cookie': cookie(ASKED, state, 600, 'Lax'), 'Cache-Control': 'no-store' } });
    }

    if (at === 'GET /auth/callback') {
      const done = cookie(ASKED, '', 0, 'Lax');
      const state = url.searchParams.get('state');
      const code = url.searchParams.get('code');
      if (!code || !state || state !== read(req, ASKED)) return home(url, done); // (turned down, or not asked for from here)
      const res = await google(env, { grant_type: 'authorization_code', code, redirect_uri: back });
      const got = res.ok ? await res.json() : {};
      return got.refresh_token ? home(url, done, cookie(KEEP, got.refresh_token, KEPT, 'Strict')) : home(url, done);
    }

    if (req.method === 'POST' && req.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });

    if (at === 'POST /auth/token') {
      const kept = read(req, KEEP);
      if (!kept) return new Response(null, { status: 401 });
      const res = await google(env, { grant_type: 'refresh_token', refresh_token: kept });
      if (!res.ok) {
        const { error } = await res.json().catch(() => ({}));
        return error === 'invalid_grant' ? new Response(null, { status: 401, headers: { 'Set-Cookie': cookie(KEEP, '', 0, 'Strict') } }) : new Response(null, { status: 502 });
      }
      return Response.json({ token: (await res.json()).access_token }, { headers: { 'Cache-Control': 'no-store', 'Set-Cookie': cookie(KEEP, kept, KEPT, 'Strict') } });
    }

    if (at === 'POST /auth/out') return new Response(null, { status: 204, headers: { 'Set-Cookie': cookie(KEEP, '', 0, 'Strict') } });
    return new Response(null, { status: 404 });
  },
};
