import { test } from 'node:test';
import assert from 'node:assert/strict';
import { File } from 'node:buffer';

// (as in Chrome: in Safari every file is read whole)
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Chrome/143', language: 'en' }, configurable: true });
const { openPdf } = await import('../js/pdfdoc.js');

/** A PDF of one page, with a big picture that nothing asks for. index: is it known where things are? */
function pdf(size, index = true) {
  const head = '%PDF-1.4\n1 0 obj\n<</Type/Catalog/Pages 2 0 R>>\nendobj\n2 0 obj\n<</Type/Pages/Kids[3 0 R]/Count 1>>\nendobj\n3 0 obj\n<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]>>\nendobj\n';
  const big = [`4 0 obj\n<</Length ${size}>>\nstream\n`, new Uint8Array(size).fill(65), '\nendstream\nendobj\n'];
  const at = head.length + big[0].length + size + big[2].length;
  const off = [1, 2, 3].map((n) => head.indexOf(`${n} 0 obj`)).concat(head.length);
  const xref = `xref\n0 5\n0000000000 65535 f \n${off.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')}`;
  return new File([head, ...big, ...(index ? [xref] : []), 'trailer\n<</Size 5/Root 1 0 R>>\n', ...(index ? [`startxref\n${at}\n%%EOF\n`] : [])], 'a.pdf');
}
/** Opens it → [pages, how much of it was read]. */
async function opened(file) {
  let read = 0;
  const { slice, arrayBuffer } = file;
  file.arrayBuffer = () => ((read += file.size), arrayBuffer.call(file));
  file.slice = (...a) => {
    const piece = slice.apply(file, a);
    read += piece.size;
    return piece;
  };
  const doc = await openPdf(file);
  const { width } = (await doc.getPage(1)).getViewport({ scale: 1 });
  await doc.destroy();
  return [doc.numPages, width, read];
}

test('of a big file only what is needed is read', async () => {
  const [pages, width, read] = await opened(pdf(21e6));
  assert.deepEqual([pages, width], [1, 300]);
  assert.ok(read < 1e6, `${read} bytes read`);
});

test('a small file, and a damaged one, are read whole', async () => {
  for (const file of [pdf(1e5), pdf(21e6, false)]) {
    const [pages, width, read] = await opened(file);
    assert.deepEqual([pages, width], [1, 300]);
    assert.ok(read >= file.size);
  }
});

test('a file that cannot be read says so', async () => {
  const file = pdf(21e6);
  const { slice } = file;
  file.slice = (a, b) => (b === undefined ? slice.call(file, a) : { arrayBuffer: async () => { throw new Error('gone'); } });
  await assert.rejects(openPdf(file), /gone/);
});
