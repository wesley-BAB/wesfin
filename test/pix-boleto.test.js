import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc16, lerPix, lerTlv } from '../src/services/pix.js';
import { lerBoleto, modulo10, modulo11, pareceBoleto, vencimentoDoFator } from '../src/services/boleto.js';

// Códigos fictícios montados aqui, com dígitos calculados por uma implementação
// separada da do WESFIN (para o teste não "conferir a si mesmo").

const tlv = (id, valor) => `${id}${String(valor.length).padStart(2, '0')}${valor}`;
function crcTeste(s) {
  let c = 0xffff;
  for (const ch of Buffer.from(s, 'utf8')) {
    for (let b = 7; b >= 0; b--) {
      const bit = ((ch >> b) & 1) ^ ((c >> 15) & 1);
      c = ((c << 1) & 0xffff) ^ (bit ? 0x1021 : 0);
    }
  }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
function montarPix({ chave = 'loja@exemplo.com', descricao, valor = '49.90', nome = 'LOJA FICTICIA LTDA', cidade = 'SAO PAULO', txid = 'PEDIDO123', moeda = '986', url } = {}) {
  const conta = tlv('00', 'br.gov.bcb.pix') + (url ? tlv('25', url) : tlv('01', chave)) + (descricao ? tlv('02', descricao) : '');
  const corpo = tlv('00', '01') + (url ? tlv('01', '12') : '') + tlv('26', conta) + tlv('52', '0000') + tlv('53', moeda)
    + (valor ? tlv('54', valor) : '') + tlv('58', 'BR') + tlv('59', nome) + tlv('60', cidade) + tlv('62', tlv('05', txid)) + '6304';
  return corpo + crcTeste(corpo);
}

// ---------- Pix ----------

test('CRC16 do Pix: vetor oficial e TLV', () => {
  assert.equal(crc16('123456789'), '29B1');
  assert.equal(crcTeste('123456789'), '29B1');
  assert.deepEqual(lerTlv('000201010211'), [['00', '01'], ['01', '11']]);
  assert.throws(() => lerTlv('0005abc'), /incompleto/);
});

test('Pix estático: valor, recebedor, cidade, chave, txid e descrição', () => {
  const pix = lerPix(montarPix({ descricao: 'Pedido 42' }));
  assert.deepEqual(pix, {
    valor: 49.9, recebedor: 'LOJA FICTICIA LTDA', cidade: 'SAO PAULO', chave: 'loja@exemplo.com', tipo_chave: 'e-mail',
    url: null, txid: 'PEDIDO123', descricao: 'Pedido 42', dinamico: false,
  });
  assert.equal(lerPix(montarPix({ chave: '12345678901' })).tipo_chave, 'CPF');
  assert.equal(lerPix(montarPix({ chave: '+5511988887777' })).tipo_chave, 'celular');
});

test('Pix sem valor, txid "***" e Pix dinâmico (cobrança com URL)', () => {
  const aberto = lerPix(montarPix({ valor: null, txid: '***' }));
  assert.equal(aberto.valor, null);
  assert.equal(aberto.txid, null);
  const dinamico = lerPix(montarPix({ url: 'pix.exemplo.com/qr/v2/abc123', txid: '***' }));
  assert.equal(dinamico.dinamico, true);
  assert.equal(dinamico.url, 'pix.exemplo.com/qr/v2/abc123');
  // Quebras de linha de quem copiou são ignoradas.
  const codigo = montarPix();
  assert.equal(lerPix(`${codigo.slice(0, 30)}\n${codigo.slice(30)}`).valor, 49.9);
});

test('Pix inválido: CRC errado, cortado, moeda estrangeira ou não é Pix', () => {
  const bom = montarPix();
  const crcErrado = bom.slice(0, -4) + (bom.slice(-4) === '0000' ? '0001' : '0000');
  assert.throws(() => lerPix(crcErrado), /dígito verificador do Pix não confere/);
  assert.throws(() => lerPix(bom.slice(0, 60)), /copiado pela metade/);
  assert.throws(() => lerPix(bom.replace('LOJA', 'LOJX')), /não confere/);
  assert.throws(() => lerPix(montarPix({ moeda: '840' })), /não está em reais/);
  assert.throws(() => lerPix('oi, tudo bem?'), /não parece um Pix/);
});

// ---------- Boleto ----------

function mod10Teste(s) {
  let soma = 0;
  [...s].reverse().forEach((d, i) => { const p = Number(d) * (i % 2 === 0 ? 2 : 1); soma += Math.floor(p / 10) + (p % 10); });
  return (10 - (soma % 10)) % 10;
}
function mod11Teste(s, arrecadacao) {
  const soma = [...s].reverse().reduce((t, d, i) => t + Number(d) * ((i % 8) + 2), 0);
  const r = soma % 11;
  if (arrecadacao) return r === 0 || r === 1 ? 0 : 11 - r;
  const dv = 11 - r;
  return [0, 10, 11].includes(dv) ? 1 : dv;
}
const diasDesde1997 = (iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1997, 9, 7)) / 86_400_000);
function montarBoleto({ banco = '237', vencimento = '2026-12-20', valor = 1234.56, livre = '3381260000000000000004000' } = {}) {
  let fator = vencimento ? diasDesde1997(vencimento) : 0;
  if (fator > 9999) fator -= 9000;
  const resto = String(fator).padStart(4, '0') + String(Math.round(valor * 100)).padStart(10, '0') + livre;
  const sem = `${banco}9${resto}`;
  const barras = `${banco}9${mod11Teste(sem)}${resto}`;
  const c1 = barras.slice(0, 4) + livre.slice(0, 5);
  const c2 = livre.slice(5, 15);
  const c3 = livre.slice(15, 25);
  const linha = `${c1}${mod10Teste(c1)}${c2}${mod10Teste(c2)}${c3}${mod10Teste(c3)}${barras[4]}${barras.slice(5, 19)}`;
  return { barras, linha };
}
function montarConta({ segmento = '3', id = '6', valor = 187.45, resto = '00800000000000000000000000000' } = {}) {
  const campos = `8${segmento}${id}`;
  const corpo = String(Math.round(valor * 100)).padStart(11, '0') + resto;
  const dv = id === '8' || id === '9' ? mod11Teste(campos + corpo, true) : mod10Teste(campos + corpo);
  const barras = `${campos}${dv}${corpo}`;
  const linha = [0, 1, 2, 3].map((i) => {
    const b = barras.slice(i * 11, i * 11 + 11);
    return b + (id === '8' || id === '9' ? mod11Teste(b, true) : mod10Teste(b));
  }).join('');
  return { barras, linha };
}

test('módulos 10 e 11 batem com a implementação do teste', () => {
  for (const s of ['0019373700', '4791476540', '12345678901234567890', '8360000001874500800000']) {
    assert.equal(modulo10(s), mod10Teste(s));
    assert.equal(modulo11(s), mod11Teste(s, false));
    assert.equal(modulo11(s, { arrecadacao: true }), mod11Teste(s, true));
  }
});

test('fator de vencimento: antes e depois da virada de 22/02/2025', () => {
  assert.equal(vencimentoDoFator(1000, '2025-03-01'), '2025-02-22', 'fator 1000 depois da virada');
  assert.equal(vencimentoDoFator(9999, '2025-02-01'), '2025-02-21', 'último fator do ciclo antigo');
  assert.equal(vencimentoDoFator(diasDesde1997('2024-05-10'), '2026-12-15'), '2024-05-10', 'boleto antigo (vencido) continua no ciclo antigo');
  assert.equal(vencimentoDoFator(diasDesde1997('2026-12-20') - 9000, '2026-12-15'), '2026-12-20');
  assert.equal(vencimentoDoFator(0), null, 'fator 0000 = sem vencimento');
});

test('boleto bancário: linha digitável (47) e código de barras (44)', () => {
  const { linha, barras } = montarBoleto();
  const comPontos = `${linha.slice(0, 5)}.${linha.slice(5, 10)} ${linha.slice(10, 15)}.${linha.slice(15, 21)} ${linha.slice(21, 26)}.${linha.slice(26, 32)} ${linha[32]} ${linha.slice(33)}`;
  assert.ok(pareceBoleto(comPontos));
  const lido = lerBoleto(comPontos, { hoje: '2026-12-15' });
  assert.deepEqual(lido, { tipo: 'bancario', codigo_barras: barras, banco: 'Bradesco', valor: 1234.56, vencimento: '2026-12-20', segmento: null });
  assert.deepEqual(lerBoleto(barras, { hoje: '2026-12-15' }), lido, 'código de barras dá o mesmo resultado');
  const semValor = lerBoleto(montarBoleto({ banco: '341', valor: 0, vencimento: null }).linha, { hoje: '2026-12-15' });
  assert.equal(semValor.valor, null);
  assert.equal(semValor.vencimento, null);
  assert.equal(semValor.banco, 'Itaú');
});

test('conta de consumo (arrecadação, 48): módulo 10 e módulo 11', () => {
  const luz = montarConta();
  assert.deepEqual(lerBoleto(luz.linha), { tipo: 'arrecadacao', codigo_barras: luz.barras, banco: null, valor: 187.45, vencimento: null, segmento: 'Energia elétrica e gás' });
  assert.equal(lerBoleto(luz.barras).valor, 187.45);
  const agua = montarConta({ segmento: '2', id: '8', valor: 75.3 });
  assert.equal(lerBoleto(agua.linha).segmento, 'Saneamento (água e esgoto)');
  assert.equal(lerBoleto(agua.linha).valor, 75.3);
  assert.equal(lerBoleto(montarConta({ id: '7' }).linha).valor, null, 'valor de referência não é dinheiro');
});

test('boleto inválido: dígito trocado, tamanho errado ou moeda estrangeira', () => {
  const { linha } = montarBoleto();
  const trocado = linha.slice(0, 2) + ((Number(linha[2]) + 1) % 10) + linha.slice(3);
  assert.throws(() => lerBoleto(trocado), /1º bloco/);
  const geral = linha.slice(0, 40) + ((Number(linha[40]) + 1) % 10) + linha.slice(41);
  assert.throws(() => lerBoleto(geral), /dígito verificador do boleto/);
  assert.throws(() => lerBoleto('1234567890'), /47 números/);
  const conta = montarConta().linha;
  assert.throws(() => lerBoleto(conta.slice(0, 13) + ((Number(conta[13]) + 1) % 10) + conta.slice(14)), /2º bloco/);
  assert.ok(!pareceBoleto('Pix 123'));
});
