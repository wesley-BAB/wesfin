// Calculadoras públicas do WESFIN. Tudo roda no navegador: nenhum valor
// digitado é enviado para o servidor. As funções puras também são testadas
// em test/seo2.test.js.
const numero = (valor) => {
  // Aceita o jeito brasileiro de digitar: "4.000,50", "4000,50", "R$ 4.000".
  let texto = String(valor ?? '').replace(/R\$/gi, '').replace(/\s/g, '');
  if (texto.includes(',')) texto = texto.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(texto)) texto = texto.replace(/\./g, '');
  const n = Number(texto);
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
export const formatarMoeda = moeda;
const diferenca = (valor, positivoTexto, negativoTexto) => valor === 0
  ? 'exatamente no limite sugerido'
  : valor > 0 ? `${moeda(valor)} ${positivoTexto}` : `${moeda(Math.abs(valor))} ${negativoTexto}`;

const RESULTADOS = {
  'regra-50-30-20': (v) => {
    const r = calcular503020(v);
    if (!r) return null;
    return [
      ['Necessidades (50%)', `${moeda(r.necessidades)} — ${diferenca(r.diferencaNecessidades, 'de folga em relação ao valor atual', 'acima do limite sugerido')}`, 50],
      ['Desejos (30%)', `${moeda(r.desejos)} — ${diferenca(r.diferencaDesejos, 'de folga em relação ao valor atual', 'acima do limite sugerido')}`, 30],
      ['Objetivos e reserva (20%)', `${moeda(r.objetivos)} — ${diferenca(r.diferencaObjetivos, 'acima do mínimo sugerido', 'abaixo do valor sugerido')}`, 20],
    ];
  },
  'reserva-de-emergencia': (v) => {
    const r = calcularReserva(v);
    if (!r) return null;
    return [
      ['Meta da reserva', moeda(r.meta)],
      ['Ainda falta', moeda(r.falta)],
      ['Progresso atual', `${r.percentual.toLocaleString('pt-BR')}% da meta`, r.percentual],
      ['Tempo com o aporte informado', r.mesesParaCompletar === null ? 'informe um aporte mensal para estimar' : r.mesesParaCompletar === 0 ? 'meta já alcançada' : `${r.mesesParaCompletar} ${r.mesesParaCompletar === 1 ? 'mês' : 'meses'}`],
    ];
  },
  'juros-da-fatura': (v) => {
    const r = calcularJurosFatura(v);
    if (!r) return null;
    return [
      ['Percentual da fatura pago', `${r.percentualPago.toLocaleString('pt-BR')}%`, r.percentualPago],
      ['Saldo que continua devendo', moeda(r.restante)],
      ['Juros estimados de um ciclo', moeda(r.jurosEstimados)],
      ['Saldo estimado no próximo ciclo', moeda(r.proximoSaldo)],
    ];
  },
  'meta-mensal': (v) => {
    const r = calcularMeta(v);
    if (!r) return null;
    const objetivo = positivo(v.objetivo);
    return [
      ['Ainda falta guardar', moeda(r.falta)],
      ['Aporte mensal necessário', moeda(r.aporteNecessario)],
      ['Valor projetado no prazo', moeda(r.projetado), objetivo ? Math.min(100, (r.projetado / objetivo) * 100) : null],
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
      saida.innerHTML = linhas.map(([rotulo, valor, barra]) => {
        const largura = Number.isFinite(barra) ? Math.min(100, Math.max(0, barra)) : null;
        const visual = largura === null ? '' : `<span class="barra-resultado" aria-hidden="true"><span style="--largura:${largura}%"></span></span>`;
        return `<div class="resultado-linha"><dt>${rotulo}</dt><dd>${valor}</dd>${visual}</div>`;
      }).join('');
    };
    formulario.addEventListener('submit', (evento) => { evento.preventDefault(); calcular(); });
    formulario.addEventListener('input', calcular);
    calcular();
  });

  // Calculadora rápida da página inicial (regra 50-30-20 com um campo só).
  // Reaproveita calcular503020; o resultado já vem preenchido no HTML para
  // funcionar mesmo antes/sem JavaScript, e aqui só atualiza ao digitar.
  document.querySelectorAll('[data-calculadora-home]').forEach((formulario) => {
    // O painel de resultado fica FORA do <form> (é irmão dele no card):
    // procurar só dentro do formulário não encontra nada e nenhum
    // listener é ligado — foi o bug do slider que não atualizava.
    const escopo = formulario.closest('.calc-card') || document;
    const campo = formulario.querySelector('[data-renda]');
    const faixa = formulario.querySelector('[data-renda-faixa]');
    const erro = formulario.querySelector('[data-erro-home]');
    const resumo = escopo.querySelector('[data-resumo-home]');
    const resultado = escopo.querySelector('[data-resultado-home]');
    const exemplos = [...formulario.querySelectorAll('[data-renda-exemplo]')];
    if (!campo || !resultado) return;
    let avisoPendente = null;

    const atualizar = () => {
      const r = calcular503020({ renda: campo.value });
      if (!r) {
        campo.setAttribute('aria-invalid', 'true');
        resultado.classList.add('invalido');
        if (erro) erro.textContent = 'Digite sua renda líquida mensal, por exemplo 4.000. O cálculo é instantâneo e fica só no seu navegador.';
        return;
      }
      campo.removeAttribute('aria-invalid');
      resultado.classList.remove('invalido');
      if (erro) erro.textContent = '';
      const partes = [
        ['necessidades', r.necessidades, 50],
        ['desejos', r.desejos, 30],
        ['objetivos', r.objetivos, 20],
      ];
      for (const [nome, valor, percentual] of partes) {
        const texto = escopo.querySelector(`[data-valor="${nome}"]`);
        if (texto) texto.textContent = moeda(valor);
        const barra = escopo.querySelector(`[data-barra="${nome}"]`);
        if (barra) barra.style.setProperty('--largura', `${percentual}%`);
        const pilha = escopo.querySelector(`[data-pilha="${nome}"]`);
        if (pilha) pilha.style.setProperty('--largura', `${percentual}%`);
      }
      if (faixa) {
        faixa.value = String(Math.min(Number(faixa.max), Math.max(Number(faixa.min), r.renda)));
        faixa.setAttribute('aria-valuetext', moeda(r.renda));
      }
      exemplos.forEach((botao) => botao.setAttribute('aria-pressed', String(Number(botao.dataset.rendaExemplo) === r.renda)));
      if (resumo) {
        // Anuncia para leitor de tela sem atropelar quem arrasta o slider.
        clearTimeout(avisoPendente);
        avisoPendente = setTimeout(() => {
          resumo.textContent = `Para renda de ${moeda(r.renda)}: necessidades até ${moeda(r.necessidades)}, desejos até ${moeda(r.desejos)} e objetivos e reserva ${moeda(r.objetivos)} por mês.`;
        }, 450);
      }
    };

    const aplicarRenda = (valor) => {
      campo.value = Number(valor).toLocaleString('pt-BR');
      atualizar();
    };

    campo.addEventListener('input', atualizar);
    campo.addEventListener('change', atualizar);
    campo.addEventListener('blur', () => {
      const r = calcular503020({ renda: campo.value });
      if (r) campo.value = r.renda.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    });
    if (faixa) {
      // input cobre o arrasto no Android/Chrome; change cobre soltar,
      // teclado e navegadores que só disparam no fim do gesto.
      faixa.addEventListener('input', () => aplicarRenda(faixa.value));
      faixa.addEventListener('change', () => aplicarRenda(faixa.value));
    }
    exemplos.forEach((botao) => botao.addEventListener('click', () => aplicarRenda(botao.dataset.rendaExemplo)));
    formulario.addEventListener('submit', (evento) => { evento.preventDefault(); atualizar(); });
    atualizar();
  });
}
