// Monta um PDF de verdade (texto em Helvetica, WinAnsi) para os testes de importação.
// `linhas`: cada linha é uma lista de [x, texto]; as linhas descem 14 pontos cada.
// Sem linhas (lista vazia) sai uma página sem texto, como um PDF escaneado.
export function montarPdf(linhas) {
  const escapar = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const conteudo = linhas
    .flatMap((colunas, i) => colunas.map(([x, texto]) => `BT /F1 9 Tf ${x} ${780 - i * 14} Td (${escapar(texto)}) Tj ET`))
    .join('\n');
  const stream = Buffer.from(conteudo, 'latin1');
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null, // o stream
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  const partes = [Buffer.from('%PDF-1.4\n', 'latin1')];
  const deslocamentos = [];
  let tamanho = partes[0].length;
  objetos.forEach((obj, i) => {
    deslocamentos.push(tamanho);
    const corpo = obj === null
      ? Buffer.concat([Buffer.from(`${i + 1} 0 obj\n<< /Length ${stream.length} >>\nstream\n`, 'latin1'), stream, Buffer.from('\nendstream\nendobj\n', 'latin1')])
      : Buffer.from(`${i + 1} 0 obj\n${obj}\nendobj\n`, 'latin1');
    partes.push(corpo);
    tamanho += corpo.length;
  });
  const xref = [`xref\n0 ${objetos.length + 1}\n`, '0000000000 65535 f \n', ...deslocamentos.map((d) => `${String(d).padStart(10, '0')} 00000 n \n`)].join('');
  partes.push(Buffer.from(`${xref}trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${tamanho}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(partes);
}
