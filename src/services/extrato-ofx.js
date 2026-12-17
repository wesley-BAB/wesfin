import { lerDataFlexivel, lerValorFlexivel, limparDescricao } from './extrato.js';

// Leitura de OFX (o "arquivo do Money" que quase todo banco exporta):
//   * OFX 1.x (SGML): tags folha sem fechamento ("<TRNAMT>-50.00");
//   * OFX 2.x (XML): tudo fechado ("<TRNAMT>-50.00</TRNAMT>").
// Cada <STMTTRN> vira um item. No OFX o sinal é sempre do ponto de vista da conta:
// negativo = saída (vale também para fatura de cartão, CCSTMTRS).

export const pareceOfx = (texto) => /<OFX>|OFXHEADER\s*:|<\?OFX/i.test(texto.slice(0, 2000));

// Valor de uma tag folha dentro de um bloco (funciona nos dois formatos).
function tag(bloco, nome) {
  const m = new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i').exec(bloco);
  return m ? m[1].trim() : null;
}

// Entidades XML que aparecem em descrições ("P&amp;G").
const desfazerEntidades = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function lerOfx(texto) {
  if (!pareceOfx(texto)) throw new Error('Este arquivo não parece um OFX.');
  const blocos = texto.match(/<STMTTRN>[\s\S]*?(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|$)/gi) ?? [];
  const cartao = /<CCSTMTRS>/i.test(texto);
  const avisos = [];
  const itens = [];
  let descartadas = 0;
  for (const bloco of blocos) {
    const data = lerDataFlexivel((tag(bloco, 'DTPOSTED') ?? tag(bloco, 'DTUSER') ?? '').slice(0, 8));
    const valor = lerValorFlexivel(tag(bloco, 'TRNAMT'));
    if (!data || valor === null || valor === 0) { descartadas++; continue; }
    const nome = desfazerEntidades(tag(bloco, 'NAME') ?? '');
    const memo = desfazerEntidades(tag(bloco, 'MEMO') ?? '');
    // Bancos repetem o NAME no MEMO ou cortam um deles: fica o mais completo.
    const descricao = limparDescricao(
      !nome ? memo : !memo ? nome : memo.toLowerCase().includes(nome.toLowerCase()) ? memo : nome.toLowerCase().includes(memo.toLowerCase()) ? nome : `${nome} - ${memo}`,
    );
    const id = tag(bloco, 'FITID') ?? tag(bloco, 'REFNUM') ?? tag(bloco, 'CHECKNUM');
    itens.push({
      data,
      valor: Math.abs(valor),
      movimento: valor < 0 ? 'debito' : 'credito',
      descricao: descricao || (valor < 0 ? 'Débito' : 'Crédito'),
      id_externo: id ? id.slice(0, 80) : null,
    });
  }
  if (!itens.length) throw new Error('O OFX não tem nenhum lançamento (STMTTRN) com data e valor.');
  if (descartadas) avisos.push(`${descartadas} lançamento${descartadas === 1 ? '' : 's'} sem data ou valor ficaram de fora.`);
  return { itens, perfil: cartao ? 'ofx_cartao' : 'ofx_conta', perfil_nome: cartao ? 'OFX (fatura do cartão)' : 'OFX (extrato)', convencao: 'conta', avisos, descartadas };
}
