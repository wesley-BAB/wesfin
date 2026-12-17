import { normalizar } from './parser.js';
import { lerDataFlexivel, lerValorFlexivel, limparDescricao } from './extrato.js';

// Leitura de extrato ou fatura em PDF: o texto sai com o unpdf (pdf.js, gratuito,
// roda no servidor sem nada nativo) e as linhas com data + descrição + valor viram itens.
// PDF não tem formato padrão: se não der para ler com segurança, a importação para
// com uma mensagem clara em vez de trazer lixo.

export const parecePdf = (bytes) => bytes.length > 4 && String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-';

// Texto do PDF em linhas (itens agrupados pela altura na página, da esquerda para a direita).
export async function linhasDoPdf(bytes) {
  const { extractTextItems, getDocumentProxy } = await import('unpdf');
  let paginas;
  try {
    // verbosity 0: o pdf.js não escreve avisos no log.
    const documento = await getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
    ({ items: paginas } = await extractTextItems(documento));
  } catch (e) {
    if (/password/i.test(e?.message ?? '') || e?.name === 'PasswordException') throw new Error('Este PDF está protegido por senha. Abra no app do banco e exporte sem senha, ou baixe em OFX/CSV.');
    throw new Error('Não consegui abrir este PDF. Ele pode estar corrompido.');
  }
  const linhas = [];
  for (const itens of paginas) {
    const porAltura = [];
    for (const it of itens.filter((i) => i.str.trim())) {
      const linha = porAltura.find((l) => Math.abs(l.y - it.y) <= Math.max(2, it.height * 0.4));
      if (linha) linha.itens.push(it);
      else porAltura.push({ y: it.y, itens: [it] });
    }
    porAltura.sort((a, b) => b.y - a.y);
    for (const l of porAltura) linhas.push(l.itens.sort((a, b) => a.x - b.x).map((i) => i.str.trim()).join(' '));
  }
  return linhas;
}

// Linhas que têm valor mas não são lançamentos.
const NAO_E_LANCAMENTO = /\b(saldo|total|subtotal|pagamento minimo|limite|encargos|juros do rotativo|iof total|valor da fatura|fatura anterior|vencimento|resumo|cet|taxa de juros|melhor dia)\b/;

const DATA = String.raw`(\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:de\s+)?(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\.?(?:\s+(?:de\s+)?\d{4})?)`;
const VALOR = String.raw`([-+]?\s*(?:R\$\s*)?[-+]?\s*(?:\d{1,3}(?:[.,]\d{3})+|\d+)[.,]\d{2}(?:\s*[-+DC])?)`;
const LINHA = new RegExp(`^${DATA}\\s+(.+?)\\s+${VALOR}(?:\\s+${VALOR})?$`, 'i');

// Ano do documento ("Vencimento 10/12/2026", "Período 01/11/2026 a 30/11/2026"):
// usado nas datas sem ano das faturas ("05/11", "05 NOV").
export function anoDoDocumento(linhas) {
  const anos = {};
  for (const l of linhas) for (const m of l.matchAll(/\b\d{1,2}[/.-]\d{1,2}[/.-](20\d{2})\b/g)) anos[m[1]] = (anos[m[1]] ?? 0) + 1;
  const [ano] = Object.entries(anos).sort((a, b) => b[1] - a[1])[0] ?? [];
  return ano ? Number(ano) : null;
}

export function interpretarLinhasPdf(linhas, { hoje } = {}) {
  const texto = normalizar(linhas.join('\n'));
  if (!texto.replace(/\s/g, '')) {
    throw new Error('Este PDF não tem texto (parece uma imagem escaneada). Baixe o extrato em OFX ou CSV, ou mande uma foto pelo "Foto de comprovante".');
  }
  const fatura = /fatura/.test(texto) && /(cartao|limite|vencimento)/.test(texto);
  const anoPadrao = anoDoDocumento(linhas);
  const itens = [];
  let semSinal = 0;
  for (const bruta of linhas) {
    const linha = bruta.replace(/\s+/g, ' ').trim();
    const m = LINHA.exec(linha);
    if (!m) continue;
    const [, dataTexto, descricaoBruta, valorTexto, segundoValor] = m;
    if (NAO_E_LANCAMENTO.test(normalizar(descricaoBruta))) continue;
    const data = lerDataFlexivel(dataTexto, { anoPadrao, hoje });
    const valor = lerValorFlexivel(valorTexto);
    const descricao = limparDescricao(descricaoBruta.replace(/\s*R\$\s*$/i, ''));
    // Descrição precisa ter letras (senão é uma linha de números soltos).
    if (!data || valor === null || valor === 0 || !/[a-zà-ú]{2}/i.test(descricao)) continue;
    const explicito = /[-+DC]\s*$|^\s*[-+]|\(|R\$\s*-/i.test(valorTexto);
    if (!explicito) semSinal++;
    // Com sinal: na fatura, negativo é estorno/pagamento (crédito); no extrato, negativo é saída.
    // Sem sinal: na fatura é compra; no extrato também tratamos como saída, com confiança menor.
    const movimento = !explicito ? 'debito' : (fatura ? valor > 0 : valor < 0) ? 'debito' : 'credito';
    itens.push({ data, valor: Math.abs(valor), movimento, descricao, id_externo: null, sem_sinal: !explicito, saldo_na_linha: Boolean(segundoValor) });
  }
  if (!itens.length) {
    throw new Error('Não consegui identificar lançamentos neste PDF com segurança. Se o banco oferecer, baixe o extrato ou a fatura em OFX ou CSV.');
  }
  const avisos = ['PDF não tem formato padrão: confira cada item antes de salvar.'];
  if (semSinal && !fatura) avisos.push(`${semSinal} valor${semSinal === 1 ? '' : 'es'} sem sinal de entrada/saída: tratei como saída. Confira o tipo.`);
  return {
    itens: itens.map(({ sem_sinal, saldo_na_linha, ...i }) => ({ ...i, incerto: sem_sinal && !fatura })),
    perfil: fatura ? 'pdf_fatura' : 'pdf_extrato',
    perfil_nome: fatura ? 'PDF (fatura)' : 'PDF (extrato)',
    convencao: fatura ? 'cartao' : 'conta',
    avisos,
    descartadas: 0,
  };
}

export async function lerPdf(bytes, opcoes) {
  return interpretarLinhasPdf(await linhasDoPdf(bytes), opcoes);
}
