import * as DocumentPicker from 'expo-document-picker';

// Web: escolher um arquivo e ler em base64 (vai para a API, que não guarda o arquivo).
// No celular, ver arquivos.native.js.
export const TAMANHO_MAXIMO = 4 * 1024 * 1024;

const paraBase64 = (blob) => new Promise((resolver, rejeitar) => {
  const leitor = new FileReader();
  leitor.onload = () => resolver(String(leitor.result).split(',')[1] ?? '');
  leitor.onerror = () => rejeitar(new Error('Não consegui ler o arquivo.'));
  leitor.readAsDataURL(blob);
});

// Lê um File/Blob (do seletor ou do compartilhar) como { nome, tamanho, tipo, base64 }.
export async function lerArquivo(arquivo, nome = arquivo.name ?? 'arquivo') {
  if (arquivo.size > TAMANHO_MAXIMO) throw new Error('Arquivo muito grande (máximo 4 MB). Exporte um período menor.');
  return { nome, tamanho: arquivo.size, tipo: arquivo.type ?? '', base64: await paraBase64(arquivo), arquivo };
}

// `tipos`: lista de MIME/extensões. Devolve null se a pessoa cancelar.
export async function escolherArquivo(tipos) {
  const r = await DocumentPicker.getDocumentAsync({ type: tipos, copyToCacheDirectory: false, multiple: false });
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0];
  return lerArquivo(a.file ?? (await (await fetch(a.uri)).blob()), a.name);
}

// Nada a apagar na web: o arquivo só existiu na memória da página.
export const descartarArquivo = () => {};
