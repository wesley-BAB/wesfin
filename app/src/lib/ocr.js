// Web/PWA: lê o texto de uma foto no próprio aparelho (tesseract.js, gratuito e de código
// aberto, servido pelo site em /ocr; ver scripts/copiar-ocr.mjs). A foto não sai do
// aparelho: só o texto vai para a API, que tira valor, data e estabelecimento.
// O leitor só é baixado na primeira vez que alguém usa (cerca de 5 MB, fica em cache).

let carregando = null;

function carregarTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  carregando ??= new Promise((resolver, rejeitar) => {
    const script = document.createElement('script');
    script.src = '/ocr/tesseract.min.js';
    script.onload = () => resolver(window.Tesseract);
    script.onerror = () => {
      carregando = null;
      script.remove();
      rejeitar(new Error('Não consegui carregar o leitor de fotos. Confira a internet e tente de novo.'));
    };
    document.head.appendChild(script);
  });
  return carregando;
}

export const ocrDisponivel = () => typeof window !== 'undefined' && typeof WebAssembly === 'object' && typeof Worker !== 'undefined';

// Foto grande deixa o OCR lento sem ganhar precisão: reduz para no máximo 2000 px.
async function reduzir(imagem) {
  if (typeof createImageBitmap !== 'function') return imagem;
  const bitmap = await createImageBitmap(imagem);
  const escala = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  if (escala === 1) { bitmap.close?.(); return imagem; }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolver) => canvas.toBlob((b) => resolver(b ?? imagem), 'image/png'));
}

// `imagem`: File/Blob. `aoProgredir(0..1)`. Devolve o texto reconhecido.
export async function reconhecerTexto(imagem, aoProgredir) {
  const Tesseract = await carregarTesseract();
  const worker = await Tesseract.createWorker('por', 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/',
    langPath: '/ocr/',
    workerBlobURL: false,
    logger: (m) => { if (m.status === 'recognizing text') aoProgredir?.(m.progress); },
  });
  try {
    const { data } = await worker.recognize(await reduzir(imagem));
    return data.text ?? '';
  } finally {
    await worker.terminate();
  }
}
