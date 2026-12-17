import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chaveEstabelecimento, impressaoDigital, lerDataFlexivel, lerValorFlexivel, numerarOcorrencias } from '../src/services/extrato.js';
import { detectarSeparador, lerCsv } from '../src/services/extrato-csv.js';
import { lerOfx } from '../src/services/extrato-ofx.js';
import { interpretarLinhasPdf, lerPdf } from '../src/services/extrato-pdf.js';
import { confiancaDoItem, lerArquivo, sugerirCategoria } from '../src/services/importacao.js';
import { montarPdf } from './arquivos/montar-pdf.js';

// Arquivos fictícios e anonimizados em test/arquivos (layouts de exportação comuns).
const arquivo = (nome) => readFileSync(new URL(`./arquivos/${nome}`, import.meta.url));
const ler = (nome) => lerArquivo(arquivo(nome), nome, { hoje: '2026-12-15' });
const resumo = (itens) => itens.map((i) => `${i.data} ${i.movimento} ${i.valor} ${i.descricao}`);

// ---------- Valores, datas e chave do estabelecimento ----------

test('valores em formato brasileiro e internacional', () => {
  assert.equal(lerValorFlexivel('1.234,56'), 1234.56);
  assert.equal(lerValorFlexivel('R$ 1.234,56'), 1234.56);
  assert.equal(lerValorFlexivel('1,234.56'), 1234.56);
  assert.equal(lerValorFlexivel('-50,00'), -50);
  assert.equal(lerValorFlexivel('R$ -50,00'), -50);
  assert.equal(lerValorFlexivel('(50,00)'), -50);
  assert.equal(lerValorFlexivel('50,00-'), -50);
  assert.equal(lerValorFlexivel('50,00 D'), -50);
  assert.equal(lerValorFlexivel('50,00 C'), 50);
  assert.equal(lerValorFlexivel('1234.5'), 1234.5);
  assert.equal(lerValorFlexivel('1.234'), 1234);
  assert.equal(lerValorFlexivel('12,5'), 12.5);
  assert.equal(lerValorFlexivel('05/11/2026'), null);
  assert.equal(lerValorFlexivel('123.456.789-01'), null, 'CPF não é valor');
  assert.equal(lerValorFlexivel('abc'), null);
  assert.equal(lerValorFlexivel(''), null);
});

test('datas dd/mm/aaaa, aaaa-mm-dd, OFX e sem ano', () => {
  assert.equal(lerDataFlexivel('05/11/2026'), '2026-11-05');
  assert.equal(lerDataFlexivel('5/1/26'), '2026-01-05');
  assert.equal(lerDataFlexivel('2026-11-05'), '2026-11-05');
  assert.equal(lerDataFlexivel('2026-11-05T10:00:00'), '2026-11-05');
  assert.equal(lerDataFlexivel('20261105'), '2026-11-05');
  assert.equal(lerDataFlexivel('20261105120000[-3:BRT]'), '2026-11-05');
  assert.equal(lerDataFlexivel('31/02/2026'), null, 'dia que não existe');
  // Sem ano: o do documento; sem ele, o de hoje (ou o anterior, se cairia no futuro).
  assert.equal(lerDataFlexivel('05/11', { anoPadrao: 2025 }), '2025-11-05');
  assert.equal(lerDataFlexivel('05/11', { hoje: '2026-12-15' }), '2026-11-05');
  assert.equal(lerDataFlexivel('20/12', { hoje: '2026-01-10' }), '2025-12-20');
  assert.equal(lerDataFlexivel('05 NOV', { hoje: '2026-12-15' }), '2026-11-05');
  assert.equal(lerDataFlexivel('5 de março de 2026'), '2026-03-05');
});

test('chave do estabelecimento ignora palavras de banco, números e parcela', () => {
  assert.equal(chaveEstabelecimento('COMPRA DEBITO PADARIA SAO JOAO 12/11'), 'padaria sao joao');
  assert.equal(chaveEstabelecimento('Transferência enviada pelo Pix - FULANO DE TAL'), 'fulano tal');
  assert.equal(chaveEstabelecimento('LOJA DE ELETRONICOS (parcela 2/10)'), 'eletronicos');
  assert.equal(chaveEstabelecimento('Uber *Trip'), chaveEstabelecimento('UBER *TRIP 1234'));
});

// ---------- CSV ----------

test('CSV Nubank (fatura): perfil, compras positivas e pagamento como crédito', () => {
  const r = ler('nubank_cartao.csv');
  assert.equal(r.formato, 'csv');
  assert.equal(r.perfil, 'nubank_cartao');
  assert.equal(r.convencao, 'cartao');
  assert.deepEqual(resumo(r.itens), [
    '2026-11-03 debito 18.5 Padaria Pao Quente',
    '2026-11-05 debito 23.9 Uber *Trip',
    '2026-11-05 debito 23.9 Uber *Trip',
    '2026-11-10 credito 850 Pagamento recebido',
    '2026-11-12 debito 55.9 Netflix.com',
    '2026-11-15 credito 30 Estorno Loja X',
  ]);
});

test('CSV Nubank (conta): negativo = saída, identificador vira id externo', () => {
  const r = ler('nubank_conta.csv');
  assert.equal(r.perfil, 'nubank_conta');
  assert.equal(r.itens[0].movimento, 'credito');
  assert.equal(r.itens[0].valor, 4500);
  assert.equal(r.itens[1].movimento, 'debito');
  assert.equal(r.itens[1].id_externo, '6720a1b2-0002');
});

test('CSV Inter: título antes da tabela, ponto e vírgula, Windows-1252 e valores BR', () => {
  const r = ler('inter_conta.csv');
  assert.equal(r.perfil, 'inter_conta');
  assert.deepEqual(resumo(r.itens), [
    '2026-11-01 credito 1500 Pix recebido - Cp :12345678-JOÃO FICTÍCIO',
    '2026-11-03 debito 89.9 Compra no débito - No estabelecimento AÇOUGUE BOI GORDO',
    '2026-11-05 debito 700 Pagamento efetuado - Pagamento fatura cartão',
  ]);
});

test('CSV C6: fatura com parcela e dólar ignorado; extrato com colunas de entrada e saída', () => {
  const fatura = ler('c6_cartao.csv');
  assert.equal(fatura.perfil, 'c6_cartao');
  assert.deepEqual(resumo(fatura.itens), [
    '2026-11-02 debito 245.1 MERCADO CENTRAL',
    '2026-11-04 debito 1199 LOJA DE ELETRONICOS (parcela 2/10)',
    '2026-11-08 debito 59.95 SPOTIFY',
  ]);
  const extrato = ler('c6_conta.csv');
  assert.equal(extrato.perfil, 'c6_conta');
  assert.deepEqual(resumo(extrato.itens), [
    '2026-11-01 credito 1000 Pix recebido - MARIA FICTICIA',
    '2026-11-02 debito 187.45 Pagamento de boleto - ENERGIA ELETRICA FICTICIA',
  ]);
});

test('CSV sem cabeçalho: colunas deduzidas pelo conteúdo, com aviso', () => {
  const r = ler('sem_cabecalho.csv');
  assert.equal(r.perfil, null);
  assert.match(r.avisos[0], /sem cabeçalho/);
  assert.deepEqual(resumo(r.itens), [
    '2026-11-05 debito 42.9 FARMACIA SAUDE',
    '2026-11-06 credito 3200 SALARIO EMPRESA',
    '2026-11-06 debito 150 POSTO IPIRANGA',
  ]);
});

test('CSV internacional (vírgula, 1,234.56) e separador detectado', () => {
  const r = ler('internacional.csv');
  assert.deepEqual(resumo(r.itens), ['2026-11-02 debito 4.5 Coffee Shop', '2026-11-03 credito 1234.56 Freelance payment']);
  assert.equal(detectarSeparador('a;b;c\n1;2;3'), ';');
  assert.equal(detectarSeparador('a,b,c\n"1,5",2,3'), ',');
  assert.equal(detectarSeparador('a\tb\n1\t2'), '\t');
});

test('CSV só com valores positivos e sem tipo: trata como gastos e avisa', () => {
  const r = lerCsv('Data;Descrição;Valor\n01/11/2026;Mercado;50,00\n02/11/2026;Farmácia;20,00\n');
  assert.equal(r.convencao, 'cartao');
  assert.ok(r.itens.every((i) => i.movimento === 'debito'));
  assert.ok(r.avisos.some((a) => /positivos/.test(a)));
});

test('CSV com coluna D/C', () => {
  const r = lerCsv('Data;Histórico;Valor;Tipo\n01/11/2026;Salário;3000,00;C\n02/11/2026;Aluguel;1500,00;D\n');
  assert.deepEqual(r.itens.map((i) => i.movimento), ['credito', 'debito']);
});

test('CSV que não é extrato: erro claro', () => {
  assert.throws(() => lerCsv('nome;email\nana;ana@x.com\n'), /colunas de data e valor/);
  assert.throws(() => lerCsv(''), /vazio/);
});

// ---------- OFX ----------

test('OFX 1.x (SGML) com Windows-1252, vírgula decimal e FITID', () => {
  const r = ler('extrato_v1.ofx');
  assert.equal(r.formato, 'ofx');
  assert.equal(r.perfil, 'ofx_conta');
  assert.deepEqual(resumo(r.itens), [
    '2026-11-04 debito 59.9 COMPRA CARTÃO - PIZZARIA DO ZÉ',
    '2026-11-05 credito 2500 SALARIO EMPRESA FICTICIA',
    '2026-11-06 debito 59.9 COMPRA CARTÃO - PIZZARIA DO ZÉ',
  ]);
  assert.deepEqual(r.itens.map((i) => i.id_externo), ['20261104001', '20261105002', '20261106003']);
});

test('OFX 2.x (XML) de cartão: entidades e pagamento como crédito', () => {
  const r = ler('fatura_v2.ofx');
  assert.equal(r.perfil, 'ofx_cartao');
  assert.deepEqual(resumo(r.itens), ['2026-11-02 debito 35 P&G LOJA', '2026-11-10 credito 900 PAGAMENTO RECEBIDO']);
  assert.throws(() => lerOfx('<OFX><BANKTRANLIST></BANKTRANLIST></OFX>'), /nenhum lançamento/);
});

// ---------- PDF ----------

test('PDF de extrato: linhas com data, descrição e valor; saldo e totais ficam de fora', async () => {
  const pdf = montarPdf([
    [[50, 'Banco Ficticio S.A. - Extrato de conta']],
    [[50, 'Período: 01/11/2026 a 30/11/2026']],
    [[50, 'Data'], [120, 'Descrição'], [400, 'Valor'], [480, 'Saldo']],
    [[50, '01/11/2026'], [120, 'SALDO ANTERIOR'], [480, '1.000,00']],
    [[50, '03/11/2026'], [120, 'PIX RECEBIDO MARIA'], [400, '250,00 C'], [480, '1.250,00']],
    [[50, '04/11/2026'], [120, 'COMPRA DÉBITO PADARIA'], [400, '-32,50'], [480, '1.217,50']],
    [[50, '10/11/2026'], [120, 'TOTAL DE SAÍDAS'], [400, '-32,50']],
  ]);
  const r = await lerPdf(pdf, { hoje: '2026-12-15' });
  assert.equal(r.perfil, 'pdf_extrato');
  assert.deepEqual(resumo(r.itens), ['2026-11-03 credito 250 PIX RECEBIDO MARIA', '2026-11-04 debito 32.5 COMPRA DÉBITO PADARIA']);
});

test('PDF de fatura: datas sem ano ("05 NOV") usam o ano do documento; estorno é crédito', async () => {
  const pdf = montarPdf([
    [[50, 'Fatura do cartão - Vencimento 10/12/2026']],
    [[50, 'Limite total R$ 5.000,00']],
    [[50, '05 NOV'], [120, 'MERCADO LIVRE'], [450, 'R$ 120,00']],
    [[50, '07 NOV'], [120, 'ESTORNO LOJA'], [450, '- R$ 20,00']],
    [[50, '08/11'], [120, 'POSTO SHELL'], [450, '200,00']],
  ]);
  const r = await lerPdf(pdf, { hoje: '2027-01-20' });
  assert.equal(r.perfil, 'pdf_fatura');
  assert.deepEqual(resumo(r.itens), ['2026-11-05 debito 120 MERCADO LIVRE', '2026-11-07 credito 20 ESTORNO LOJA', '2026-11-08 debito 200 POSTO SHELL']);
});

test('PDF sem texto ou sem lançamentos: erro claro, nada importado', async () => {
  await assert.rejects(lerPdf(montarPdf([]), {}), /não tem texto/);
  await assert.rejects(lerPdf(montarPdf([[[50, 'Contrato de prestação de serviços']], [[50, 'Valor total R$ 1.000,00']]]), {}), /Não consegui identificar/);
  await assert.rejects(lerPdf(Buffer.from('%PDF-1.4 lixo'), {}), /Não consegui abrir/);
  assert.throws(() => interpretarLinhasPdf(['   ']), /não tem texto/);
});

test('arquivo: formato pelo conteúdo, Excel e vazio recusados', () => {
  assert.equal(lerArquivo(montarPdf([]), 'x.pdf').formato, 'pdf');
  assert.throws(() => lerArquivo(Buffer.from([0x50, 0x4b, 3, 4, 0, 0]), 'extrato.xlsx'), /salve como CSV/);
  assert.throws(() => lerArquivo(Buffer.alloc(0), 'x.csv'), /vazio/);
  assert.throws(() => lerArquivo(Buffer.alloc(5 * 1024 * 1024, 65), 'x.csv'), /muito grande/);
});

// ---------- Categoria, confiança e duplicidade ----------

const CATEGORIAS = [
  { id: 'c-mercado', nome: 'Mercado', tipo: 'saida' },
  { id: 'c-transporte', nome: 'Transporte', tipo: 'saida' },
  { id: 'c-lazer', nome: 'Lazer', tipo: 'saida' },
  { id: 'c-salario', nome: 'Salário', tipo: 'entrada' },
];

test('sugestão de categoria: aprendida > histórico > nome > regra', () => {
  const ctx = {
    categorias: CATEGORIAS,
    aprendidas: new Map([['saida|padaria sao joao', 'c-lazer']]),
    historico: new Map([['saida|padaria sao joao', 'c-mercado'], ['saida|posto shell', 'c-lazer']]),
  };
  assert.deepEqual(sugerirCategoria({ tipo: 'saida', descricao: 'COMPRA PADARIA SAO JOAO' }, ctx), { categoria_id: 'c-lazer', origem: 'aprendida' });
  assert.deepEqual(sugerirCategoria({ tipo: 'saida', descricao: 'POSTO SHELL 123' }, ctx), { categoria_id: 'c-lazer', origem: 'historico' });
  assert.deepEqual(sugerirCategoria({ tipo: 'saida', descricao: 'Compra Mercado Central' }, ctx), { categoria_id: 'c-mercado', origem: 'nome' });
  assert.deepEqual(sugerirCategoria({ tipo: 'saida', descricao: 'UBER *TRIP' }, ctx), { categoria_id: 'c-transporte', origem: 'regra' });
  assert.deepEqual(sugerirCategoria({ tipo: 'entrada', descricao: 'SALARIO EMPRESA' }, ctx), { categoria_id: 'c-salario', origem: 'nome' });
  assert.deepEqual(sugerirCategoria({ tipo: 'saida', descricao: 'XPTO 123' }, ctx), { categoria_id: null, origem: null });
  // Categoria aprendida que foi apagada não vale.
  assert.equal(sugerirCategoria({ tipo: 'saida', descricao: 'PADARIA SAO JOAO' }, { ...ctx, categorias: CATEGORIAS.filter((c) => c.id !== 'c-lazer') }).origem, 'historico');
});

test('confiança: arquivo estruturado com categoria é alta; PDF incerto sem categoria fica baixa', () => {
  assert.equal(confiancaDoItem({ fonte: 'ofx', categoriaOrigem: 'historico' }), 0.95);
  assert.equal(confiancaDoItem({ fonte: 'csv', categoriaOrigem: null }), 0.7);
  assert.equal(confiancaDoItem({ fonte: 'pdf', categoriaOrigem: null, incerto: true }), 0.4);
  assert.equal(confiancaDoItem({ fonte: 'x', base: 2 }), 1, 'nunca passa de 1');
});

test('impressão digital: estável, separa conta/cartão e linhas idênticas do mesmo arquivo', () => {
  const item = { contaId: 'conta-1', cartaoId: null, data: '2026-11-05', valor: 23.9, tipo: 'saida', descricao: 'Uber *Trip', idExterno: null };
  assert.equal(impressaoDigital(item), impressaoDigital({ ...item, descricao: 'UBER *TRIP' }));
  assert.notEqual(impressaoDigital(item), impressaoDigital({ ...item, ocorrencia: 2 }));
  assert.notEqual(impressaoDigital(item), impressaoDigital({ ...item, cartaoId: 'cartao-1' }));
  assert.notEqual(impressaoDigital(item), impressaoDigital({ ...item, contaId: 'conta-2' }));
  assert.notEqual(impressaoDigital(item), impressaoDigital({ ...item, valor: 23.91 }));
  assert.deepEqual(numerarOcorrencias(['a', 'b', 'a', 'a'], (x) => x), [1, 1, 2, 3]);
});
