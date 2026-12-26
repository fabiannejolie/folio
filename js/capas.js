// Project Gutenberg gives most of its books a cover drawn by a computer: here those are told apart, so that the binding is
// stamped instead, as on any book without a picture.

/** Drawn by the computer? Two hundred by three hundred, a stripe of colour, then white with the title, then two flat colours. */
export function gerada(x, w, h) {
  if (w !== 200 || h !== 300) return false;
  const faixa = (x0, y0, x1, y1) => {
    const { data } = x.getImageData(x0, y0, x1 - x0, y1 - y0);
    let branco = 0;
    const s = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
      if (Math.min(data[i], data[i + 1], data[i + 2]) > 235) branco++;
      for (let c = 0; c < 3; c++) s[c] += data[i + c];
    }
    const n = data.length / 4;
    return { branco: branco / n, cor: s.map((v) => v / n) };
  };
  if (faixa(1, 10, 5, 92).branco < 0.95 || faixa(194, 10, 199, 92).branco < 0.95) return false;
  const { cor } = faixa(4, 0, 196, 3);
  return Math.min(...cor) < 240 && Math.max(...cor) - Math.min(...cor) > 20;
}

/** The same, for a cover of any size (an EPUB has it larger). */
export function telaGerada(c) {
  if (Math.abs(c.width / c.height - 2 / 3) > 0.012) return false;
  const s = document.createElement('canvas');
  s.width = 200;
  s.height = 300;
  const x = s.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(c, 0, 0, 200, 300);
  return gerada(x, 200, 300);
}
