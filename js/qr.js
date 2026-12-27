// QR codes nas páginas. O navegador lê sozinho onde sabe (Chrome no Mac e no Android); nos outros, qr-leitor.js.
const LADO = 1500; // px: basta para um código pequeno numa página
let nativo = null;

async function detector() {
  if (nativo !== null) return nativo;
  nativo = false;
  try {
    if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats()).includes('qr_code')) nativo = new window.BarcodeDetector({ formats: ['qr_code'] });
  } catch {
    /* então o nosso */
  }
  return nativo;
}

let worker = null;
const pedidos = new Map();
function nosso(img) {
  worker ||= Object.assign(new Worker(new URL('./qr-leitor.js', import.meta.url), { type: 'module' }), {
    onmessage: ({ data }) => {
      pedidos.get(data.id)?.(data.achados);
      pedidos.delete(data.id);
    },
  });
  return new Promise((ok) => {
    const id = Math.random();
    pedidos.set(id, ok);
    worker.postMessage({ id, w: img.width, h: img.height, px: img.data.buffer }, [img.data.buffer]);
  });
}

/** Os QR codes da imagem de uma página: [{ texto, x0, y0, x1, y1 }] (0 … 1). A imagem é copiada já; depois pode sumir. */
export async function lerQRs(canvas) {
  // (o pintor manda só os pontos, sem canvas: painter.js)
  if (canvas.data) canvas = await createImageBitmap(new ImageData(canvas.data, canvas.width, canvas.height));
  const k = Math.min(1, LADO / Math.max(canvas.width, canvas.height));
  const c = document.createElement('canvas');
  c.width = Math.round(canvas.width * k);
  c.height = Math.round(canvas.height * k);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(canvas, 0, 0, c.width, c.height);
  if (canvas.close) canvas.close();
  const d = await detector();
  const achados = d ? (await d.detect(c)).map((q) => ({ texto: q.rawValue, pontos: q.cornerPoints.map((p) => [p.x, p.y]) })) : await nosso(x.getImageData(0, 0, c.width, c.height));
  return achados.filter((q) => q.texto).map(({ texto, pontos }) => {
    const xs = pontos.map((p) => p[0] / c.width);
    const ys = pontos.map((p) => p[1] / c.height);
    return { texto, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
}
