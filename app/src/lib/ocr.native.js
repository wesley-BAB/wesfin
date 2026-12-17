// Celular (app Expo): OCR no aparelho precisa de módulo nativo (ex.: ML Kit) e de um
// development build. Por enquanto a leitura de foto fica no site/PWA.
export const ocrDisponivel = () => false;
export async function reconhecerTexto() {
  throw new Error('A leitura de foto está disponível no site (wesfin.com.br).');
}
