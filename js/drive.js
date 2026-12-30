// The person's own Google Drive, as far as Folio needs it: the files Folio put there itself, and no others (that is all
// the permission it asks for covers, `drive.file`).
import { tr } from './i18n.js';
import { isApp } from './native.js';

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const JSON_TYPE = 'application/json; charset=UTF-8';

/** Nothing more can be done for now. signin: only the person can help (a tap in the settings). */
export class DriveError extends Error {
  constructor(message, { signin = false, offline = false, status = 0 } = {}) {
    super(message);
    Object.assign(this, { signin, offline, status });
  }
}

let token = null;

/** Ask Google for access; only ever after a tap. On the site this leaves the page, and comes back to it. */
export async function signIn() {
  token = null;
  if (isApp()) token = await fromAndroid({ ask: true });
  else {
    location.assign('auth/start');
    await new Promise(() => {}); // (the page is on its way out)
  }
}

export async function signOut() {
  token = null;
  if (!isApp()) await fetch('auth/out', { method: 'POST' }).catch(() => {}); // (the app keeps nothing of its own)
}

async function fromAndroid(how) {
  try {
    return (await window.Capacitor.Plugins.Drive.token(how)).token;
  } catch (err) {
    if (err.code === 'offline') throw new DriveError(tr('Offline'), { offline: true });
    throw new DriveError(err.message, { signin: err.code === 'signin' });
  }
}

/** A new token, without a word if Google allows it. stale: the one that no longer works. */
async function renew(stale) {
  if (isApp()) return fromAndroid({ stale });
  const res = await net('auth/token', { method: 'POST' });
  if (res.status === 401) throw new DriveError(tr('Sign in again'), { signin: true });
  if (!res.ok) throw new DriveError(tr('Signing in failed ({0})', res.status), { status: res.status });
  return (await res.json()).token;
}

const net = (url, opts) =>
  fetch(url, opts).catch(() => {
    throw new DriveError(tr('Offline'), { offline: true });
  });

async function call(url, opts = {}) {
  for (let again = false; ; again = true) {
    token ||= await renew(null);
    const res = await net(url, { ...opts, headers: { ...opts.headers, Authorization: `Bearer ${token}` } });
    if (res.ok) return res;
    if (res.status === 401 && !again) {
      token = await renew(token);
      continue;
    }
    const why = await res.json().then((j) => j.error, () => null);
    const full = why?.errors?.some((e) => e.reason === 'storageQuotaExceeded');
    throw new DriveError(full ? tr('Google Drive is full') : why?.message || `Google Drive: ${res.status}`, { status: res.status });
  }
}

/** Everything of Folio's that isn't in the bin, the oldest first: [{ id, name, props, md5, at }] */
export async function list() {
  const out = [];
  for (let page = ''; page != null; ) {
    const q = new URLSearchParams({ q: 'trashed=false', pageSize: 1000, fields: 'nextPageToken,files(id,name,properties,md5Checksum,createdTime)', ...(page && { pageToken: page }) });
    const got = await (await call(`${API}?${q}`)).json();
    out.push(...got.files);
    page = got.nextPageToken ?? null;
  }
  return out
    .filter((f) => f.properties?.folio)
    .map((f) => ({ id: f.id, name: f.name, props: f.properties, md5: f.md5Checksum, at: Date.parse(f.createdTime) }))
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}

export const download = async (id) => (await call(`${API}/${id}?alt=media`)).blob();

/** props: what Folio knows it by. (`properties`, not `appProperties`: those the site writes, the app could not read.) */
export async function create(name, props, blob, folder) {
  const start = await call(`${UPLOAD}?uploadType=resumable&fields=id,md5Checksum`, {
    method: 'POST',
    headers: { 'Content-Type': JSON_TYPE, 'X-Upload-Content-Type': blob.type || 'application/octet-stream' },
    body: JSON.stringify({ name, properties: props, parents: [folder] }),
  });
  const { id, md5Checksum } = await (await call(start.headers.get('Location'), { method: 'PUT', body: blob })).json();
  return { id, md5: md5Checksum };
}

export async function replace(id, blob) {
  return { id, md5: (await (await call(`${UPLOAD}/${id}?uploadType=media&fields=md5Checksum`, { method: 'PATCH', headers: { 'Content-Type': blob.type }, body: blob })).json()).md5Checksum };
}

export async function createFolder(name) {
  const res = await call(`${API}?fields=id`, { method: 'POST', headers: { 'Content-Type': JSON_TYPE }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', properties: { folio: 'folder' } }) });
  return (await res.json()).id;
}

/** Into Drive's bin, where it can be brought back from for 30 days. */
export const trash = (id) => call(`${API}/${id}`, { method: 'PATCH', headers: { 'Content-Type': JSON_TYPE }, body: '{"trashed":true}' });
