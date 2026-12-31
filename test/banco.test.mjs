// The library on disk (servidor/banco.mjs): several devices write to it, and nothing they wrote may get lost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { Banco } from '../servidor/banco.mjs';

function open(t) {
  const dir = mkdtempSync(join(tmpdir(), 'folio-banco-'));
  const bank = new Banco(join(dir, 'dados'));
  t.after(() => {
    if (bank.db.isOpen) bank.db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { bank, dir };
}
const book = (id, title, em) => ({ tipo: 'livro', chave: id, livro: id, em, dados: { id, title } });
const titles = (r) => r.itens.map((x) => x.dados?.title ?? null);

test('a device is told what the others changed since it last asked, and not its own', (t) => {
  const { bank } = open(t);
  const { seq } = bank.receber([book('a', 'A', 10), book('b', 'B', 10)], { aparelho: 'phone' });
  assert.deepEqual(titles(bank.mudancas(0, 'desk')), ['A', 'B']);
  assert.deepEqual(titles(bank.mudancas(0, 'phone')), []);
  bank.receber([book('a', 'A2', 20)], { aparelho: 'phone', visto: seq });
  assert.deepEqual(titles(bank.mudancas(seq, 'desk')), ['A2']);
});

test('many changes come in parts, none twice and none left out', (t) => {
  const { bank } = open(t);
  bank.receber(Array.from({ length: 2500 }, (_, i) => book(`b${i}`, `${i}`, 10)), { aparelho: 'phone' });
  const one = bank.mudancas(0, 'desk');
  const two = bank.mudancas(one.seq, 'desk');
  assert.deepEqual([one.mais, two.mais, two.seq], [true, false, bank.seq]);
  assert.deepEqual([...titles(one), ...titles(two)], Array.from({ length: 2500 }, (_, i) => `${i}`));
});

test('of two versions the newer stays; whoever had seen the one here may replace it, even with a slow clock', (t) => {
  const { bank } = open(t);
  bank.receber([book('a', 'new', 100)], { aparelho: 'phone' });
  const { recusados } = bank.receber([book('a', 'old', 50)], { aparelho: 'desk' });
  assert.deepEqual([recusados[0].dados.title, bank.ler('livro', 'a').title], ['new', 'new']);
  assert.deepEqual(bank.receber([book('a', 'seen', 50)], { aparelho: 'desk', visto: bank.seq }).recusados, []);
  assert.equal(bank.ler('livro', 'a').title, 'seen');
});

test('what is no record is passed over, and a failure halfway leaves nothing behind', (t) => {
  const { bank } = open(t);
  bank.receber([{ tipo: 'other', chave: 'x', dados: {} }, { tipo: 'nota', chave: 7, dados: {} }, { tipo: 'nota', chave: 'k'.repeat(301), dados: {} }], { aparelho: 'phone' });
  assert.equal(bank.seq, 0);
  const round = {};
  round.self = round;
  assert.throws(() => bank.receber([book('a', 'A', 1), { ...book('b', 'B', 1), dados: round }], { aparelho: 'phone' }), /circular/i);
  assert.deepEqual([bank.ler('livro', 'a'), bank.seq], [null, 0]);
});

test('a deleted book takes its marks, notes and conversations along; its files wait in the bin', async (t) => {
  const { bank } = open(t);
  bank.receber([book('a', 'A', 1), book('b', 'B', 1), ...['a', 'b'].map((id) => ({ tipo: 'nota', chave: `n-${id}`, livro: id, em: 1, dados: { page: 1, texto: id } }))], { aparelho: 'phone' });
  await bank.guardar('a', 'pdf', Readable.from(['pdf of a']));
  bank.abrirConversa({ id: 'c', livro: 'a', titulo: 'T' });
  bank.dizer('c', 'eu', 'hello');
  bank.receber([{ ...book('a', '', 2), apagado: true }], { aparelho: 'phone', visto: bank.seq });
  assert.deepEqual([bank.ler('livro', 'a'), bank.ler('nota', 'n-a'), bank.conversa('c'), bank.tamanho('a', 'pdf')], [null, null, undefined, null]);
  assert.equal(bank.db.prepare('SELECT count(*) AS n FROM mensagens').get().n, 0);
  assert.equal(bank.ler('nota', 'n-b').texto, 'b');
  const [bin] = readdirSync(bank.lixeira);
  assert.equal(readFileSync(join(bank.lixeira, bin), 'utf8'), 'pdf of a');
  assert.deepEqual(bank.mudancas(0, 'desk').itens.filter((x) => x.apagado).map((x) => x.chave).sort(), ['a', 'n-a']); // (the other devices hear of it)
});

test('a file is written whole or not at all, and only where it belongs', async (t) => {
  const { bank, dir } = open(t);
  await bank.guardar('a', 'pdf', Readable.from(['first']));
  await assert.rejects(bank.guardar('a', 'pdf', Readable.from((async function* () { yield 'half'; throw new Error('cut off'); })())), /cut off/);
  assert.equal(readFileSync(bank.caminho('a', 'pdf'), 'utf8'), 'first');
  assert.equal(readdirSync(bank.arquivos).length, 1);
  for (const id of ['../a', 'a/b', 'a\\b', '', 'x'.repeat(121)]) assert.throws(() => bank.caminho(id, 'pdf'), { status: 400 });
  assert.throws(() => bank.caminho('a', 'exe'), { status: 400 });
  assert.ok(bank.caminho('..', 'pdf').startsWith(join(dir, 'dados', 'arquivos')));
});

test('a copy of the folder, made with the server stopped, is a whole backup', async (t) => {
  const { bank, dir } = open(t);
  bank.receber([book('a', 'A', 1), { tipo: 'nota', chave: 'n', livro: 'a', em: 1, dados: { page: 3, trecho: 'the sea', texto: 'yes' } }], { aparelho: 'phone' });
  await bank.guardar('a', 'pdf', Readable.from(['pdf of a']));
  bank.db.close();
  cpSync(join(dir, 'dados'), join(dir, 'copy'), { recursive: true });
  const copy = new Banco(join(dir, 'copy'));
  try {
    assert.deepEqual([copy.ler('livro', 'a').title, copy.seq, existsSync(copy.caminho('a', 'pdf'))], ['A', 2, true]);
    const { livro, pagina, nota } = copy.db.prepare('SELECT * FROM notas').get();
    assert.deepEqual([livro, pagina, nota], ['A', 3, 'yes']);
  } finally {
    copy.db.close();
  }
});
