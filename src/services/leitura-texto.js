import { normalizar } from './parser.js';
import { lerDataFlexivel, lerValorFlexivel, limparDescricao } from './extrato.js';

// Tira valor, data, estabelecimento e forma de pagamento do texto de uma foto de cupom,
// comprovante ou print (o OCR roda no aparelho; aqui chega só o texto). Sem LLM: regras
// simples e explicáveis. A confiança nunca passa de 0,8: foto sempre passa pela revisão.

const MAX_CONFIANCA = 0.8;

// Valores com centavos: "R$ 1.234,56", "1234,56", "RS 12,90" (OCR troca $ por S/5).
const VALOR = /(?:r\s?[$s5]\s*)?(-?\d{1,3}(?:[.\s]\d{3})*,\d{2}|-?\d+[.,]\d{2})(?!\d)/gi;
const DATA = /\b(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:de\s+)?(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\.?\s+(?:de\s+)?\d{4})\b/gi;

// Linhas que indicam o valor pago (da mais forte para a mais fraca).
const ROTULOS_VALOR = [
  /valor (total )?a pagar|total a pagar|valor pago|total pago|valor da (transferencia|compra|transacao)|valor do pix|valor enviado|valor recebido/,
  /\bvalor total\b|\btotal r\$|\btotal\b/,
  /\bvalor\b/,
];
const NAO_E_VALOR = /troco|desconto|tribut|imposto|aprox|lei 12\.?741|saldo|limite|subtotal|acrescimo|juros|tarifa|cashback|economizou/;

// Onde vem o nome de quem recebeu, no comprovante de Pix/transferência.
const ROTULO_RECEBEDOR = /^(para|destino|destinatario|recebedor|favorecido|quem recebeu|nome do recebedor|pago a|beneficiario|estabelecimento|loja)\b\s*:?\s*(.*)$/;
const NAO_E_NOME = /cnpj|cpf|\bie\b|inscricao|rua|av\.?\b|avenida|endereco|cep|documento auxiliar|nfc-?e|nota fiscal|cupom fiscal|extrato|comprovante|consumidor|chave|agencia|conta|banco|instituicao|tel\.?|telefone|www\.|http|data|hora|valor|total|^\W*$/;

const FORMAS = [
  ['Pix', /\bpix\b/],
  ['Crédito', /cartao de credito|\bcredito\b/],
  ['Débito', /cartao de debito|\bdebito\b/],
  ['Vale-refeição', /vale ?refeicao|vale ?alimentacao|\bvr\b|alelo|sodexo|ticket|pluxee/],
  ['Dinheiro', /\bdinheiro\b|\bespecie\b/],
  ['Boleto', /\bboleto\b/],
];

const ENTRADA = /pix recebido|voce recebeu|transferencia recebida|credito em conta|deposito recebido|recebemos de/;

// OCR costuma trocar O por 0 e l por 1 dentro de números ("1O,5O" -> "10,50").
const corrigirNumeros = (linha) => linha.replace(/(?<=\d)[oO](?=[\d,.])|(?<=[\d,.])[oO](?=\d|\b)/g, '0').replace(/(?<=\d)[lI](?=\d)/g, '1');

export function extrairDeTexto(texto, { hoje = new Date().toISOString().slice(0, 10) } = {}) {
  const linhas = String(texto ?? '').split(/\r?\n/).map((l) => corrigirNumeros(l.replace(/\s+/g, ' ').trim())).filter(Boolean);
  const normais = linhas.map(normalizar);
  const sinais = [];

  // Valor: na linha (ou na seguinte) de um rótulo forte; senão, o maior valor do texto.
  let valor = null;
  for (let nivel = 0; nivel < ROTULOS_VALOR.length && valor === null; nivel++) {
    for (let i = 0; i < linhas.length && valor === null; i++) {
      if (!ROTULOS_VALOR[nivel].test(normais[i]) || NAO_E_VALOR.test(normais[i])) continue;
      for (const alvo of [linhas[i], linhas[i + 1] ?? '']) {
        const achados = [...alvo.matchAll(VALOR)].map((m) => lerValorFlexivel(m[1].replace(/\s/g, ''))).filter((v) => v > 0);
        if (achados.length) { valor = achados.at(-1); sinais.push(nivel === 0 ? 'valor_rotulo_forte' : 'valor_rotulo'); break; }
      }
    }
  }
  const todos = linhas.flatMap((l, i) => (NAO_E_VALOR.test(normais[i]) ? [] : [...l.matchAll(VALOR)].map((m) => lerValorFlexivel(m[1].replace(/\s/g, ''))))).filter((v) => v > 0);
  if (valor === null && todos.length) { valor = Math.max(...todos); sinais.push('valor_maior'); }

  // Data: a primeira que não esteja no futuro nem tenha mais de 2 anos.
  const limiteFuturo = Date.parse(`${hoje}T00:00:00Z`) + 86_400_000;
  const limitePassado = Date.parse(`${hoje}T00:00:00Z`) - 730 * 86_400_000;
  let data = null;
  for (const l of linhas) {
    for (const m of l.matchAll(DATA)) {
      const d = lerDataFlexivel(m[1], { hoje });
      const t = d ? Date.parse(`${d}T00:00:00Z`) : NaN;
      if (t <= limiteFuturo && t >= limitePassado) { data = d; break; }
    }
    if (data) break;
  }
  if (data) sinais.push('data');

  // Estabelecimento: depois de "Para", "Favorecido"...; senão, a primeira linha com cara de nome.
  let estabelecimento = null;
  for (let i = 0; i < linhas.length && !estabelecimento; i++) {
    const m = ROTULO_RECEBEDOR.exec(normais[i]);
    if (!m) continue;
    const resto = linhas[i].slice(linhas[i].length - m[2].length).replace(/^[:\s-]+/, '');
    const candidato = resto && /[a-z]{3}/i.test(resto) ? resto : linhas[i + 1];
    if (candidato && /[a-z]{3}/i.test(candidato) && !NAO_E_NOME.test(normalizar(candidato))) { estabelecimento = candidato; sinais.push('estabelecimento_rotulo'); }
  }
  if (!estabelecimento) {
    const topo = linhas.slice(0, 6).find((l, i) => /[a-z]{3}/i.test(l) && !NAO_E_NOME.test(normais[i]) && !/\d{2}[/.]\d{2}/.test(l) && (l.match(/[a-zà-ú]/gi)?.length ?? 0) >= 4);
    if (topo) { estabelecimento = topo; sinais.push('estabelecimento_topo'); }
  }

  const tudo = normais.join('\n');
  const forma = FORMAS.find(([, re]) => re.test(tudo))?.[0] ?? null;
  if (forma) sinais.push('forma');
  const tipo = ENTRADA.test(tudo) ? 'entrada' : 'saida';

  let confianca = 0.15;
  if (sinais.includes('valor_rotulo_forte')) confianca += 0.35;
  else if (sinais.includes('valor_rotulo')) confianca += 0.25;
  else if (sinais.includes('valor_maior')) confianca += 0.1;
  if (data) confianca += 0.15;
  if (sinais.includes('estabelecimento_rotulo')) confianca += 0.15;
  else if (sinais.includes('estabelecimento_topo')) confianca += 0.08;
  if (forma) confianca += 0.05;

  return {
    tipo,
    valor,
    data,
    estabelecimento: estabelecimento ? limparDescricao(estabelecimento).slice(0, 80) : null,
    forma_pagamento: forma,
    confianca: Math.min(MAX_CONFIANCA, Math.round(confianca * 100) / 100),
    sinais,
    candidatos: { valores: [...new Set(todos)].sort((a, b) => b - a).slice(0, 5) },
  };
}

// Pix copia e cola ou linha digitável dentro de um texto (ex.: texto compartilhado).
export function acharCodigo(texto) {
  const s = String(texto ?? '');
  const pix = /000201\S*?br\.gov\.bcb\.pix[\s\S]*?6304[0-9A-Fa-f]{4}/i.exec(s);
  if (pix) return pix[0].replace(/[\r\n]+/g, '');
  const linha = /(?:\d[\d.\s-]{42,70}\d)/.exec(s);
  if (linha && [44, 47, 48].includes(linha[0].replace(/\D/g, '').length)) return linha[0];
  return null;
}
