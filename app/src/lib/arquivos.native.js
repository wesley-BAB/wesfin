import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

// Celular: o seletor copia o arquivo para o cache do app; depois de ler em base64
// a cópia é apagada (descartarArquivo), para não sobrar extrato nem foto no aparelho.
export const TAMANHO_MAXIMO = 4 * 1024 * 1024;

export async function escolherArquivo(tipos) {
  const r = await DocumentPicker.getDocumentAsync({ type: tipos, copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0];
  const arquivo = new File(a.uri);
  try {
    if ((a.size ?? arquivo.size ?? 0) > TAMANHO_MAXIMO) throw new Error('Arquivo muito grande (máximo 4 MB). Exporte um período menor.');
    return { nome: a.name, tamanho: a.size ?? arquivo.size, tipo: a.mimeType ?? '', base64: await arquivo.base64(), uri: a.uri };
  } finally {
    descartarArquivo(a.uri);
  }
}

export function descartarArquivo(uri) {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch { /* já não existe */ }
}

export const lerArquivo = () => { throw new Error('Disponível só na versão web.'); };
