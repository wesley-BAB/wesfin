// Antes do build/dev web: copia o leitor de fotos (tesseract.js, Apache-2.0) e o idioma
// português para app/public/ocr. Assim o OCR roda no aparelho, servido pelo próprio
// site (sem CDN de terceiros e sem abrir a CSP para scripts de fora).
// Só as variantes "lstm" do motor (as que o modo padrão usa); o navegador baixa uma.
import { copyFileSync, mkdirSync } from 'node:fs';

const de = (p) => new URL(`../node_modules/${p}`, import.meta.url);
const para = (nome) => new URL(`../public/ocr/${nome}`, import.meta.url);
mkdirSync(new URL('../public/ocr/', import.meta.url), { recursive: true });

const arquivos = [
  ['tesseract.js/dist/tesseract.min.js', 'tesseract.min.js'],
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz', 'por.traineddata.gz'],
];
for (const [origem, destino] of arquivos) copyFileSync(de(origem), para(destino));
console.log(`public/ocr: leitor de fotos copiado (${arquivos.length} arquivos)`);
