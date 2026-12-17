// Leitura local do Pix copia e cola (BR Code, padrão EMV do Banco Central), sem API:
// valor, recebedor, cidade, chave, identificador (txid) e descrição. O CRC16 do fim do
// código é conferido: código cortado ou alterado é recusado.
// O WESFIN só lê para registrar; não paga nem abre o banco.

// CRC16-CCITT (polinômio 0x1021, início 0xFFFF), em 4 dígitos hexadecimais.
export function crc16(texto) {
  let crc = 0xffff;
  for (const byte of Buffer.from(texto, 'utf8')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

// "0002010102..." -> [['00', '01'], ['01', '02'], ...]. Lança erro se o tamanho não fechar.
export function lerTlv(texto) {
  const campos = [];
  let i = 0;
  while (i < texto.length) {
    const id = texto.slice(i, i + 2);
    const tamanho = Number(texto.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(id) || !Number.isInteger(tamanho) || i + 4 + tamanho > texto.length) throw new Error('Código Pix incompleto ou com formato inválido.');
    campos.push([id, texto.slice(i + 4, i + 4 + tamanho)]);
    i += 4 + tamanho;
  }
  return campos;
}

export const parecePix = (texto) => /^000201/.test(String(texto).trim()) && /br\.gov\.bcb\.pix/i.test(String(texto));

function tipoDaChave(chave) {
  if (!chave) return null;
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(chave)) return 'e-mail';
  if (/^\+55\d{10,11}$/.test(chave)) return 'celular';
  if (/^\d{11}$/.test(chave)) return 'CPF';
  if (/^\d{14}$/.test(chave)) return 'CNPJ';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(chave)) return 'aleatória';
  return 'outra';
}

// Devolve { valor, recebedor, cidade, chave, tipo_chave, url, txid, descricao, dinamico }.
export function lerPix(entrada) {
  const codigo = String(entrada ?? '').replace(/[\r\n]+/g, '').trim();
  if (!parecePix(codigo)) throw new Error('Isto não parece um Pix copia e cola (deve começar com 000201 e ter br.gov.bcb.pix).');
  const m = /6304([0-9A-Fa-f]{4})$/.exec(codigo);
  if (!m) throw new Error('Código Pix sem o dígito verificador no fim. Ele pode ter sido copiado pela metade.');
  if (crc16(codigo.slice(0, -4)) !== m[1].toUpperCase()) throw new Error('O dígito verificador do Pix não confere. Copie o código de novo, inteiro.');

  const campos = Object.fromEntries(lerTlv(codigo));
  const conta = Object.entries(campos)
    .filter(([id]) => Number(id) >= 26 && Number(id) <= 51)
    .map(([, valor]) => Object.fromEntries(lerTlv(valor)))
    .find((c) => /^br\.gov\.bcb\.pix$/i.test(c['00'] ?? ''));
  if (!conta) throw new Error('Código Pix sem os dados do recebedor.');
  if (campos['53'] && campos['53'] !== '986') throw new Error('Este Pix não está em reais.');
  const adicionais = campos['62'] ? Object.fromEntries(lerTlv(campos['62'])) : {};
  const valor = campos['54'] ? Number(campos['54']) : null;
  const txid = adicionais['05'] && adicionais['05'] !== '***' ? adicionais['05'] : null;
  return {
    valor: Number.isFinite(valor) && valor > 0 ? Math.round(valor * 100) / 100 : null,
    recebedor: campos['59']?.trim() || null,
    cidade: campos['60']?.trim() || null,
    chave: conta['01'] ?? null,
    tipo_chave: tipoDaChave(conta['01']),
    url: conta['25'] ?? null,
    txid,
    descricao: conta['02']?.trim() || null,
    dinamico: Boolean(conta['25']) || campos['01'] === '12',
  };
}
