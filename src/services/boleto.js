// Leitura local de boleto, sem API: linha digitável (47 números no bancário, 48 na conta
// de consumo/arrecadação) ou código de barras (44 números). Confere os dígitos
// verificadores e tira valor e vencimento. O WESFIN só registra; não paga nada.

// Módulo 10 (pesos 2,1 da direita; soma os dígitos de cada produto).
export function modulo10(numeros) {
  let soma = 0;
  let peso = 2;
  for (let i = numeros.length - 1; i >= 0; i--) {
    const p = Number(numeros[i]) * peso;
    soma += p > 9 ? p - 9 : p;
    peso = peso === 2 ? 1 : 2;
  }
  return (10 - (soma % 10)) % 10;
}

// Módulo 11 (pesos 2..9 da direita). Bancário: 0, 10 e 11 viram 1. Arrecadação: resto 0 ou 1 vira 0.
export function modulo11(numeros, { arrecadacao = false } = {}) {
  let soma = 0;
  let peso = 2;
  for (let i = numeros.length - 1; i >= 0; i--) {
    soma += Number(numeros[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  if (arrecadacao) return resto <= 1 ? 0 : 11 - resto;
  const dv = 11 - resto;
  return dv === 0 || dv >= 10 ? 1 : dv;
}

const BANCOS = {
  '001': 'Banco do Brasil', '033': 'Santander', '041': 'Banrisul', '070': 'BRB', '077': 'Inter', '104': 'Caixa',
  '208': 'BTG Pactual', '212': 'Banco Original', '237': 'Bradesco', '260': 'Nubank', '290': 'PagBank', '323': 'Mercado Pago',
  '336': 'C6 Bank', '341': 'Itaú', '389': 'Mercantil', '422': 'Safra', '633': 'Rendimento', '655': 'Votorantim', '745': 'Citibank',
  '748': 'Sicredi', '756': 'Sicoob',
};

const SEGMENTOS = {
  1: 'Prefeitura', 2: 'Saneamento (água e esgoto)', 3: 'Energia elétrica e gás', 4: 'Telecomunicações',
  5: 'Órgão do governo', 6: 'Carnê', 7: 'Multa de trânsito', 9: 'Uso do banco',
};

// Fator de vencimento: dias desde 07/10/1997. Chegou a 9999 em 21/02/2025 e voltou a
// 1000 em 22/02/2025, então o mesmo fator vale duas datas (9000 dias de distância):
// vale a que estiver na janela de -3000 a +5500 dias de hoje (regra da Febraban).
const BASE = Date.UTC(1997, 9, 7);
export function vencimentoDoFator(fator, hoje = new Date().toISOString().slice(0, 10)) {
  if (!fator) return null;
  const agora = Date.parse(`${hoje}T00:00:00Z`);
  const candidatas = [fator, fator + 9000].map((dias) => BASE + dias * 86_400_000);
  const dentro = candidatas.filter((d) => d - agora >= -3000 * 86_400_000 && d - agora <= 5500 * 86_400_000);
  const escolhida = (dentro.length ? dentro : candidatas).sort((a, b) => Math.abs(a - agora) - Math.abs(b - agora))[0];
  return new Date(escolhida).toISOString().slice(0, 10);
}

export const pareceBoleto = (texto) => {
  const s = String(texto ?? '').trim();
  if (!/^[\d\s.\-]+$/.test(s)) return false;
  return [44, 47, 48].includes(s.replace(/\D/g, '').length);
};

function bancario(numeros, hoje) {
  let barras;
  if (numeros.length === 47) {
    const campos = [[numeros.slice(0, 9), numeros[9]], [numeros.slice(10, 20), numeros[20]], [numeros.slice(21, 31), numeros[31]]];
    campos.forEach(([dados, dv], i) => {
      if (modulo10(dados) !== Number(dv)) throw new Error(`O ${i + 1}º bloco da linha digitável não confere. Confira se digitou ou copiou certo.`);
    });
    barras = numeros.slice(0, 4) + numeros[32] + numeros.slice(33, 47) + numeros.slice(4, 9) + numeros.slice(10, 20) + numeros.slice(21, 31);
  } else barras = numeros;
  if (modulo11(barras.slice(0, 4) + barras.slice(5)) !== Number(barras[4])) throw new Error('O dígito verificador do boleto não confere. Confira se digitou ou copiou certo.');
  if (barras[3] !== '9') throw new Error('Este boleto não está em reais.');
  const valor = Number(barras.slice(9, 19)) / 100;
  const banco = barras.slice(0, 3);
  return {
    tipo: 'bancario',
    codigo_barras: barras,
    banco: BANCOS[banco] ?? `Banco ${banco}`,
    valor: valor > 0 ? valor : null,
    vencimento: vencimentoDoFator(Number(barras.slice(5, 9)), hoje),
    segmento: null,
  };
}

function arrecadacao(numeros) {
  let barras;
  const idValor = numeros[2];
  if (!['6', '7', '8', '9'].includes(idValor)) throw new Error('Linha digitável de conta de consumo com formato inválido.');
  const mod11 = idValor === '8' || idValor === '9';
  const dvDe = (s) => (mod11 ? modulo11(s, { arrecadacao: true }) : modulo10(s));
  if (numeros.length === 48) {
    const blocos = [0, 1, 2, 3].map((i) => numeros.slice(i * 12, i * 12 + 12));
    blocos.forEach((b, i) => {
      if (dvDe(b.slice(0, 11)) !== Number(b[11])) throw new Error(`O ${i + 1}º bloco da linha digitável não confere. Confira se digitou ou copiou certo.`);
    });
    barras = blocos.map((b) => b.slice(0, 11)).join('');
  } else barras = numeros;
  if (dvDe(barras.slice(0, 3) + barras.slice(4)) !== Number(barras[3])) throw new Error('O dígito verificador da conta não confere. Confira se digitou ou copiou certo.');
  // 6 e 8: valor em reais; 7 e 9: "valor de referência" (quantidade, não dinheiro).
  const valor = idValor === '6' || idValor === '8' ? Number(barras.slice(4, 15)) / 100 : null;
  return {
    tipo: 'arrecadacao',
    codigo_barras: barras,
    banco: null,
    valor: valor > 0 ? valor : null,
    vencimento: null, // contas de consumo não têm vencimento padronizado no código
    segmento: SEGMENTOS[Number(barras[1])] ?? null,
  };
}

// Devolve { tipo, codigo_barras, banco, valor, vencimento, segmento }.
export function lerBoleto(entrada, { hoje } = {}) {
  const numeros = String(entrada ?? '').replace(/\D/g, '');
  if (![44, 47, 48].includes(numeros.length)) {
    throw new Error('A linha digitável tem 47 números (boleto de banco) ou 48 (conta de luz, água, telefone, impostos). Confira se copiou inteira.');
  }
  if (numeros.length === 48 || (numeros.length === 44 && numeros[0] === '8')) return arrecadacao(numeros);
  return bancario(numeros, hoje);
}
