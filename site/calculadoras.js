// Calculadoras públicas do WESFIN. Tudo roda no navegador: nenhum valor
// digitado é enviado para o servidor. As funções puras também são testadas
// em test/seo2.test.js.
const numero = (valor) => {
  const n = Number(String(valor ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};
const naoNegativo = (valor) => {
  const n = numero(valor);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const positivo = (valor) => {
  const n = numero(valor);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const arredondar = (valor) => Math.round((valor + Number.EPSILON) * 100) / 100;

export function calcular503020({ renda, necessidadesAtuais = 0, desejosAtuais = 0, objetivosAtuais = 0 } = {}) {
  const rendaLiquida = positivo(renda);
  const necessidades = naoNegativo(necessidadesAtuais);
  const desejos = naoNegativo(desejosAtuais);
  const objetivos = naoNegativo(objetivosAtuais);
  if ([rendaLiquida, necessidades, desejos, objetivos].some((v) => v === null)) return null;
  return {
    renda: arredondar(rendaLiquida),
    necessidades: arredondar(rendaLiquida * 0.5),
    desejos: arredondar(rendaLiquida * 0.3),
    objetivos: arredondar(rendaLiquida * 0.2),
    diferencaNecessidades: arredondar(rendaLiquida * 0.5 - necessidades),
    diferencaDesejos: arredondar(rendaLiquida * 0.3 - desejos),
    diferencaObjetivos: arredondar(objetivos - rendaLiquida * 0.2),
  };
}

export function calcularReserva({ custoMensal, meses, jaGuardado = 0, aporteMensal = 0 } = {}) {
  const custo = positivo(custoMensal);
  const quantidadeMeses = positivo(meses);
  const guardado = naoNegativo(jaGuardado);
  const aporte = naoNegativo(aporteMensal);
  if ([custo, quantidadeMeses, guardado, aporte].some((v) => v === null) || quantidadeMeses > 60) return null;
  const meta = custo * quantidadeMeses;
  const falta = Math.max(0, meta - guardado);
  return {
    meta: arredondar(meta),
    falta: arredondar(falta),
    percentual: arredondar(Math.min(100, (guardado / meta) * 100)),
    mesesParaCompletar: falta === 0 ? 0 : aporte > 0 ? Math.ceil(falta / aporte) : null,
  };
}

export function calcularJurosFatura({ fatura, pagamento, taxaMensal } = {}) {
  const valorFatura = positivo(fatura);
  const valorPagamento = naoNegativo(pagamento);
  const taxa = naoNegativo(taxaMensal);
  if ([valorFatura, valorPagamento, taxa].some((v) => v === null) || taxa > 100) return null;
  const restante = Math.max(0, valorFatura - valorPagamento);
  const juros = restante * (taxa / 100);
  return {
    restante: arredondar(restante),
    jurosEstimados: arredondar(juros),
    proximoSaldo: arredondar(restante + juros),
    percentualPago: arredondar(Math.min(100, (valorPagamento / valorFatura) * 100)),
  };
}

export function calcularMeta({ objetivo, jaGuardado = 0, meses, aporteMensal = 0 } = {}) {
  const meta = positivo(objetivo);
  const guardado = naoNegativo(jaGuardado);
  const prazo = positivo(meses);
  const aporte = naoNegativo(aporteMensal);
  if ([meta, guardado, prazo, aporte].some((v) => v === null) || prazo > 600) return null;
  const falta = Math.max(0, meta - guardado);
  const projetado = guardado + aporte * prazo;
  return {
    falta: arredondar(falta),
    aporteNecessario: arredondar(falta / prazo),
    projetado: arredondar(projetado),
    diferencaProjetada: arredondar(projetado - meta),
    mesesComAporteAtual: falta === 0 ? 0 : aporte > 0 ? Math.ceil(falta / aporte) : null,
  };
}

const moeda = (valor) => valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const diferenca = (valor, positivoTexto, negativoTexto) => valor === 0
  ? 'exatamente no limite sugerido'
  : valor > 0 ? `${moeda(valor)} ${positivoTexto}` : `${moeda(Math.abs(valor))} ${negativoTexto}`;

const RESULTADOS = {
  'regra-50-30-20': (v) => {
    const r = calcular503020(v);
    if (!r) return null;
    return [
      ['Necessidades (50%)', `${moeda(r.necessidades)} — ${diferenca(r.diferencaNecessidades, 'de folga em relação ao valor atual', 'acima do limite sugerido')}`],
      ['Desejos (30%)', `${moeda(r.desejos)} — ${diferenca(r.diferencaDesejos, 'de folga em relação ao valor atual', 'acima do limite sugerido')}`],
      ['Objetivos e reserva (20%)', `${moeda(r.objetivos)} — ${diferenca(r.diferencaObjetivos, 'acima do mínimo sugerido', 'abaixo do valor sugerido')}`],
    ];
  },
  'reserva-de-emergencia': (v) => {
    const r = calcularReserva(v);
    if (!r) return null;
    return [
      ['Meta da reserva', moeda(r.meta)],
      ['Ainda falta', moeda(r.falta)],
      ['Progresso atual', `${r.percentual.toLocaleString('pt-BR')}% da meta`],
      ['Tempo com o aporte informado', r.mesesParaCompletar === null ? 'informe um aporte mensal para estimar' : r.mesesParaCompletar === 0 ? 'meta já alcançada' : `${r.mesesParaCompletar} ${r.mesesParaCompletar === 1 ? 'mês' : 'meses'}`],
    ];
  },
  'juros-da-fatura': (v) => {
    const r = calcularJurosFatura(v);
    if (!r) return null;
    return [
      ['Percentual da fatura pago', `${r.percentualPago.toLocaleString('pt-BR')}%`],
      ['Saldo que continua devendo', moeda(r.restante)],
      ['Juros estimados de um ciclo', moeda(r.jurosEstimados)],
      ['Saldo estimado no próximo ciclo', moeda(r.proximoSaldo)],
    ];
  },
  'meta-mensal': (v) => {
    const r = calcularMeta(v);
    if (!r) return null;
    return [
      ['Ainda falta guardar', moeda(r.falta)],
      ['Aporte mensal necessário', moeda(r.aporteNecessario)],
      ['Valor projetado no prazo', moeda(r.projetado)],
      ['Diferença para o objetivo', diferenca(r.diferencaProjetada, 'acima do objetivo', 'abaixo do objetivo')],
      ['Tempo com o aporte atual', r.mesesComAporteAtual === null ? 'informe um aporte mensal para estimar' : r.mesesComAporteAtual === 0 ? 'objetivo já alcançado' : `${r.mesesComAporteAtual} ${r.mesesComAporteAtual === 1 ? 'mês' : 'meses'}`],
    ];
  },
};

if (typeof document !== 'undefined') {
  document.querySelectorAll('[data-calculadora]').forEach((formulario) => {
    const saida = formulario.querySelector('[data-resultado]');
    const erro = formulario.querySelector('[data-erro]');
    const calcular = () => {
      const valores = Object.fromEntries(new FormData(formulario).entries());
      const linhas = RESULTADOS[formulario.dataset.calculadora]?.(valores);
      if (!linhas) {
        saida.innerHTML = '';
        erro.textContent = 'Confira os valores: use números maiores ou iguais a zero e preencha os campos obrigatórios.';
        return;
      }
      erro.textContent = '';
      saida.innerHTML = linhas.map(([rotulo, valor]) => `<div><dt>${rotulo}</dt><dd>${valor}</dd></div>`).join('');
    };
    formulario.addEventListener('submit', (evento) => { evento.preventDefault(); calcular(); });
    formulario.addEventListener('input', calcular);
    calcular();
  });
}
