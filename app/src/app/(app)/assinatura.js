import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, Text, View } from 'react-native';
import { Apertavel, BarraAnimada, Pulso, Surgir } from '../../components/Animacoes';
import { CartaoMercadoPago } from '../../components/CartaoMercadoPago';
import { Botao, Cabecalho, Icone, Pagina, Segmentado } from '../../components/ui';
import { useApp } from '../../contexto/AppContexto';
import { api } from '../../lib/api';
import { celebrar } from '../../lib/celebrar';
import { confirmar } from '../../lib/confirmar';
import { brl } from '../../lib/formato';

// WESIA Plus: planos, pagamento (Pix ou cartão, dentro do site) e histórico de
// pagamentos. O Plus só é liberado quando o Mercado Pago confirma (o backend confere).
const web = Platform.OS === 'web';
const dia = (d) => new Date(d).toLocaleDateString('pt-BR');
const AZUL_MP = '#009ee3'; // azul do Mercado Pago

// Nome do recebedor gravado no próprio código Pix (campo 59 do padrão EMV do
// Banco Central): é exatamente o nome que o app do banco mostra antes de pagar.
function nomeRecebedorPix(codigo) {
  let i = 0;
  while (codigo && i + 4 <= codigo.length) {
    const id = codigo.slice(i, i + 2);
    const tamanho = Number(codigo.slice(i + 2, i + 4));
    if (Number.isNaN(tamanho)) return null;
    if (id === '59') return codigo.slice(i + 4, i + 4 + tamanho).trim() || null;
    i += 4 + tamanho;
  }
  return null;
}

// Deixa claro que quem cobra é o Mercado Pago (pagamento intermediado, não direto ao WESFIN).
function SeloMercadoPago() {
  return (
    <View className="gap-2 rounded-2xl border p-4" style={{ borderColor: `${AZUL_MP}55`, backgroundColor: `${AZUL_MP}12` }}>
      <View className="flex-row items-center gap-2.5">
        <View className="h-9 w-9 items-center justify-center rounded-full" style={{ backgroundColor: AZUL_MP }}>
          <Icone nome="shield" tamanho={17} cor="#ffffff" />
        </View>
        <View className="flex-1">
          <Text className="text-[15px] font-bold text-tinta">Pagamento seguro via Mercado Pago</Text>
          <Text className="text-xs text-tinta-2">A mesma plataforma de pagamentos do Mercado Livre</Text>
        </View>
      </View>
      <Text className="text-xs leading-5 text-tinta-2">
        O Pix e o cartão são processados pelo Mercado Pago. O WESFIN nunca pede senha, nem dados do cartão por mensagem ou e-mail, e o Plus é liberado aqui assim que o Mercado Pago confirma o pagamento.
      </Text>
    </View>
  );
}

const VANTAGENS = [
  { icone: 'message-circle', titulo: 'WESIA ilimitada', gratis: '15 comandos por mês', plus: 'Sem limite, por texto e voz' },
  { icone: 'users', titulo: 'Conta compartilhada', gratis: 'Não disponível', plus: 'Convide quem quiser' },
  { icone: 'edit-3', titulo: 'Lançamentos na tela', gratis: 'Ilimitados', plus: 'Ilimitados' },
  { icone: 'credit-card', titulo: 'Cartões, metas e câmbio', gratis: 'Incluídos', plus: 'Incluídos' },
];

const STATUS = {
  aprovado: { rotulo: 'Aprovado', classe: 'bg-entrada-fundo text-entrada-texto' },
  pendente: { rotulo: 'Aguardando', classe: 'bg-pendente-fundo text-pendente-texto' },
  recusado: { rotulo: 'Recusado', classe: 'bg-saida-fundo text-saida-texto' },
  cancelado: { rotulo: 'Cancelado', classe: 'bg-tinta/10 text-tinta-2' },
  expirado: { rotulo: 'Expirado', classe: 'bg-tinta/10 text-tinta-2' },
  estornado: { rotulo: 'Estornado', classe: 'bg-tinta/10 text-tinta-2' },
};

export default function Assinatura() {
  const { avisar, usuario, tema, setPlano } = useApp();
  const [dados, setDados] = useState(null);
  const [escolhido, setEscolhido] = useState('anual');
  const [forma, setForma] = useState('pix');
  const [pix, setPix] = useState(null);
  const [gerando, setGerando] = useState(false);
  const [aguardandoCartao, setAguardandoCartao] = useState(false);
  const plus = Boolean(dados?.plus);

  const carregar = useCallback(async (atualizar = false) => {
    try {
      const r = await api(`/assinatura${atualizar ? '?atualizar=1' : ''}`);
      setDados(r);
      setPlano((p) => ({ ...p, ...r }));
      if (r.pix_aberto) setPix((atual) => atual ?? r.pix_aberto);
      return r;
    } catch (e) {
      avisar(e.message);
      return null;
    }
  }, [avisar, setPlano]);
  useEffect(() => { carregar(true); }, [carregar]);

  // Liberou: comemora e limpa o que estava esperando.
  const liberou = useCallback(async () => {
    setPix(null);
    setAguardandoCartao(false);
    celebrar('entrada');
    avisar('Pagamento confirmado. Bem-vindo ao WESIA Plus!');
    await carregar();
  }, [avisar, carregar]);

  // Pix aberto: pergunta a situação a cada 4 segundos.
  useEffect(() => {
    if (!pix || pix.status !== 'pendente') return undefined;
    const timer = setInterval(async () => {
      try {
        const r = await api(`/assinatura/pix/${pix.id}`);
        if (r.status === 'aprovado') liberou();
        else if (r.status !== 'pendente') {
          setPix((p) => ({ ...p, status: r.status }));
          carregar();
        }
      } catch { /* tenta de novo no próximo ciclo */ }
    }, 4000);
    return () => clearInterval(timer);
  }, [pix?.id, pix?.status, liberou, carregar]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cartão enviado: a primeira cobrança é confirmada pelo Mercado Pago logo depois.
  useEffect(() => {
    if (!aguardandoCartao) return undefined;
    let tentativas = 0;
    const timer = setInterval(async () => {
      tentativas += 1;
      const r = await carregar(true);
      if (r?.plus) liberou();
      else if (tentativas >= 24) setAguardandoCartao(false); // 2 minutos: segue pelo webhook
    }, 5000);
    return () => clearInterval(timer);
  }, [aguardandoCartao, carregar, liberou]);

  async function gerarPix() {
    setGerando(true);
    try {
      setPix(await api('/assinatura/pix', { metodo: 'POST', corpo: { plano: escolhido } }));
      carregar();
    } catch (e) { avisar(e.message); } finally { setGerando(false); }
  }

  async function desistirDoPix() {
    if (!(await confirmar('Desistir deste Pix?', 'O código deixa de aceitar pagamento. Você pode gerar outro quando quiser.', 'Desistir do Pix', { icone: 'x-circle' }))) return;
    try {
      const r = await api(`/assinatura/pix/${pix.id}/cancelar`, { metodo: 'POST' });
      if (r.status === 'aprovado') return liberou(); // tinha acabado de cair
      setPix(null);
      avisar('Pix cancelado');
      carregar();
    } catch (e) { avisar(e.message); }
  }

  async function pagarComCartao(cartao) {
    try {
      await api('/assinatura/cartao', { metodo: 'POST', corpo: { plano: escolhido, token: cartao.token, email: cartao.payer?.email } });
      setAguardandoCartao(true);
      await carregar(true);
    } catch (e) {
      avisar(e.message);
      throw e; // o formulário do Mercado Pago volta a ficar disponível
    }
  }

  async function cancelar() {
    const ate = dados?.pago_ate ? ` Você continua Plus até ${dia(dados.pago_ate)}.` : '';
    if (!(await confirmar('Cancelar a renovação?', `Não haverá novas cobranças no cartão.${ate}`, 'Cancelar renovação', { icone: 'x-circle' }))) return;
    try {
      await api('/assinatura/cancelar', { metodo: 'POST' });
      avisar('Renovação cancelada');
      carregar();
    } catch (e) { avisar(e.message); }
  }

  if (!dados) {
    return <Pagina><ActivityIndicator color="#1f7d3b" className="py-16" /></Pagina>;
  }

  const planos = dados.planos;
  const cartaoAtivo = dados.forma === 'cartao' && ['ativa', 'pendente'].includes(dados.status);
  const podePagar = !cartaoAtivo; // com o cartão renovando sozinho, não precisa pagar de novo

  return (
    <Pagina>
      <Cabecalho titulo="Minha assinatura" subtitulo="WESIA Plus: assistente sem limites e conta compartilhada." />

      <Surgir>{plus ? <PlanoAtivo dados={dados} aoCancelar={cancelar} /> : <PlanoGratis uso={dados.uso} />}</Surgir>

      {aguardandoCartao || (dados.status === 'pendente' && dados.forma === 'cartao' && !plus) ? (
        <View className="flex-row items-center gap-3 rounded-3xl border border-pendente/40 bg-pendente-fundo p-4">
          <Pulso cor="#eda100" />
          <Text className="flex-1 text-sm text-pendente-texto">
            Cartão recebido. Aguardando o Mercado Pago confirmar a primeira cobrança; o Plus é liberado assim que ela for aprovada.
          </Text>
        </View>
      ) : null}

      {!plus ? (
        <Surgir atraso={100}>
          <View className="gap-px overflow-hidden rounded-3xl border border-borda bg-borda">
            <View className="flex-row bg-fundo px-4 py-2.5">
              <Text className="flex-1 text-xs font-semibold uppercase tracking-wider text-tinta-mudo">Recurso</Text>
              <Text className="w-[30%] text-xs font-semibold uppercase tracking-wider text-tinta-mudo">Grátis</Text>
              <Text className="w-[30%] text-xs font-semibold uppercase tracking-wider text-marca-texto">Plus</Text>
            </View>
            {VANTAGENS.map((v) => (
              <View key={v.titulo} className="flex-row items-center bg-cartao px-4 py-3">
                <View className="flex-1 flex-row items-center gap-2 pr-2">
                  <Icone nome={v.icone} tamanho={15} />
                  <Text className="flex-1 text-sm font-medium text-tinta">{v.titulo}</Text>
                </View>
                <Text className="w-[30%] pr-2 text-xs text-tinta-2">{v.gratis}</Text>
                <Text className="w-[30%] text-xs font-semibold text-marca-texto">{v.plus}</Text>
              </View>
            ))}
          </View>
        </Surgir>
      ) : null}

      {podePagar ? (
        <Surgir atraso={180}>
          <View className="gap-4">
            <Text className="text-lg font-bold text-tinta">{plus ? 'Estender o Plus' : 'Escolha seu plano'}</Text>
            <View className="flex-row flex-wrap gap-3">
              {['anual', 'mensal'].map((chave) => (
                <CartaoPlano key={chave} chave={chave} plano={planos[chave]} mensal={planos.mensal} ativo={escolhido === chave} aoEscolher={() => { setEscolhido(chave); setPix(null); }} />
              ))}
            </View>

            {web ? (
              <View className="gap-4 rounded-3xl border border-borda bg-cartao p-5">
                <SeloMercadoPago />
                <Segmentado
                  valor={forma}
                  onChange={setForma}
                  opcoes={[{ valor: 'pix', rotulo: 'Pix' }, { valor: 'cartao', rotulo: 'Cartão de crédito' }]}
                />
                {forma === 'pix' ? (
                  <PagarPix plano={planos[escolhido]} pix={pix?.plano === escolhido ? pix : null} gerando={gerando} aoGerar={gerarPix} aoDesistir={desistirDoPix} aoCopiar={() => avisar('Código Pix copiado')} />
                ) : dados.public_key ? (
                  <View className="gap-2">
                    <Text className="text-sm text-tinta-2">
                      Renova sozinho {escolhido === 'anual' ? 'todo ano' : 'todo mês'} no cartão. Cancele quando quiser, aqui mesmo.
                    </Text>
                    <View className="flex-row items-center gap-2 rounded-xl bg-fundo px-3 py-2">
                      <Icone nome="shield" tamanho={14} cor={AZUL_MP} />
                      <Text className="flex-1 text-xs text-tinta-2">
                        Os campos abaixo são do <Text className="font-semibold text-tinta">formulário seguro do Mercado Pago</Text>. O número do cartão vai direto para eles: o WESFIN não vê nem guarda.
                      </Text>
                    </View>
                    <CartaoMercadoPago
                      publicKey={dados.public_key}
                      valor={planos[escolhido].valor}
                      email={usuario?.email}
                      escuro={tema === 'escuro'}
                      aoEnviar={pagarComCartao}
                    />
                  </View>
                ) : (
                  <Text className="text-sm text-tinta-2">Pagamento com cartão indisponível no momento.</Text>
                )}
                <View className="flex-row items-center gap-2">
                  <Icone nome="lock" tamanho={13} cor="mudo" />
                  <Text className="flex-1 text-xs text-tinta-mudo">
                    Conexão protegida (HTTPS). O comprovante de cada pagamento fica em "Meus pagamentos", logo abaixo.
                  </Text>
                </View>
              </View>
            ) : (
              <View className="gap-2 rounded-3xl border border-borda bg-cartao p-5">
                <Text className="font-semibold text-tinta">Assine pelo site</Text>
                <Text className="text-sm leading-5 text-tinta-2">
                  A assinatura é feita em wesfin.com.br, com Pix ou cartão. Entre com o mesmo Gmail e o Plus vale aqui no app na hora.
                </Text>
              </View>
            )}
          </View>
        </Surgir>
      ) : null}

      <Historico pagamentos={dados.pagamentos} />
    </Pagina>
  );
}

function PlanoGratis({ uso }) {
  return (
    <View className="gap-3 rounded-3xl border border-borda bg-cartao p-5">
      <View className="flex-row items-center gap-2">
        <Text className="flex-1 text-base font-bold text-tinta">Você está no plano grátis</Text>
        <Text className="rounded-full bg-tinta/10 px-2.5 py-1 text-xs font-semibold text-tinta-2">Grátis</Text>
      </View>
      {uso ? (
        <View className="gap-1.5">
          <BarraAnimada pct={(uso.usados / uso.limite) * 100} cor={uso.usados >= uso.limite ? '#e34948' : '#2e9d4f'} />
          <Text className="text-xs text-tinta-2">
            {uso.usados} de {uso.limite} comandos da WESIA usados este mês · renova em {dia(`${uso.renova}T12:00:00`)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function PlanoAtivo({ dados, aoCancelar }) {
  const cortesia = dados.motivo === 'cortesia';
  const linhas = [
    cortesia
      ? ['Tipo', dados.cortesia_ate ? `Cortesia até ${dia(dados.cortesia_ate)}` : 'Cortesia, sem prazo']
      : ['Plano', `${dados.plano === 'anual' ? 'Anual' : 'Mensal'} · ${dados.forma === 'cartao' ? 'cartão' : 'Pix'}`],
    !cortesia && dados.pago_ate ? ['Válido até', dia(dados.pago_ate)] : null,
    dados.renova && dados.proxima_cobranca ? ['Próxima cobrança', dia(dados.proxima_cobranca)] : null,
    !cortesia && dados.forma === 'cartao' && dados.status === 'cancelada' ? ['Renovação', 'Cancelada'] : null,
  ].filter(Boolean);
  return (
    <View className="gap-4 overflow-hidden rounded-3xl bg-marca p-5">
      <View className="flex-row items-center gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-full bg-white/20">
          <Icone nome="star" tamanho={20} cor="#ffffff" />
        </View>
        <View className="flex-1">
          <Text className="text-lg font-bold text-white">WESIA Plus ativo</Text>
          <Text className="text-sm text-white/85">WESIA ilimitada e conta compartilhada liberadas.</Text>
        </View>
      </View>
      <View className="gap-2 rounded-2xl bg-white/15 p-4">
        {linhas.map(([rotulo, valor]) => (
          <View key={rotulo} className="flex-row justify-between gap-3">
            <Text className="text-sm text-white/80">{rotulo}</Text>
            <Text className="text-sm font-semibold text-white">{valor}</Text>
          </View>
        ))}
      </View>
      {dados.renova ? (
        <Pressable onPress={aoCancelar} className="self-start rounded-full px-1 py-1 active:opacity-70">
          <Text className="text-sm font-semibold text-white underline">Cancelar renovação automática</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function CartaoPlano({ chave, plano, mensal, ativo, aoEscolher }) {
  const anual = chave === 'anual';
  const porMes = anual ? plano.valor / 12 : plano.valor;
  const economia = anual ? Math.round((1 - plano.valor / (mensal.valor * 12)) * 100) : 0;
  return (
    <Apertavel
      onPress={aoEscolher}
      escala={0.97}
      accessibilityRole="radio"
      accessibilityState={{ checked: ativo }}
      className={`min-w-[200px] flex-1 gap-1.5 rounded-3xl border-2 bg-cartao p-5 ${ativo ? 'border-marca' : 'border-borda'}`}
    >
      <View className="flex-row items-center gap-2">
        <View className={`h-5 w-5 items-center justify-center rounded-full border-2 ${ativo ? 'border-marca' : 'border-tinta/30'}`}>
          {ativo ? <View className="h-2.5 w-2.5 rounded-full bg-marca" /> : null}
        </View>
        <Text className="flex-1 font-bold text-tinta">{anual ? 'Anual' : 'Mensal'}</Text>
        {anual ? <Text className="rounded-full bg-marca px-2.5 py-1 text-[11px] font-bold text-white">Economize {economia}%</Text> : null}
      </View>
      <Text className="text-3xl font-bold tracking-tight text-tinta">
        {brl(porMes)}<Text className="text-sm font-medium text-tinta-mudo">/mês</Text>
      </Text>
      <Text className="text-xs text-tinta-2">{anual ? `${brl(plano.valor)} por ano` : 'Cobrado todo mês'}</Text>
    </Apertavel>
  );
}

function PagarPix({ plano, pix, gerando, aoGerar, aoDesistir, aoCopiar }) {
  const [restante, setRestante] = useState('');
  const copiado = useRef(null);
  const recebedor = nomeRecebedorPix(pix?.pix_copia_cola);

  useEffect(() => {
    if (!pix?.expira_em) return undefined;
    const atualizar = () => {
      const s = Math.max(0, Math.floor((new Date(pix.expira_em) - Date.now()) / 1000));
      setRestante(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    };
    atualizar();
    const timer = setInterval(atualizar, 1000);
    return () => clearInterval(timer);
  }, [pix?.expira_em]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(pix.pix_copia_cola);
      aoCopiar();
    } catch {
      copiado.current?.focus?.();
    }
  }

  if (!pix || pix.status !== 'pendente') {
    return (
      <View className="gap-3">
        <Text className="text-sm text-tinta-2">
          Pague {brl(plano.valor)} com Pix e o Plus é liberado assim que o pagamento cair, em segundos. Sem renovação automática: perto de vencer, avisamos para pagar de novo.
        </Text>
        {pix && pix.status !== 'pendente' ? <Text className="text-sm text-saida-texto">O Pix anterior {pix.status === 'cancelado' ? 'foi cancelado' : 'expirou'}. Gere um novo.</Text> : null}
        <Botao titulo={gerando ? 'Gerando…' : `Gerar Pix de ${brl(plano.valor)} pelo Mercado Pago`} icone="maximize" onPress={aoGerar} disabled={gerando} className="self-start" />
      </View>
    );
  }

  return (
    <View className="items-center gap-3">
      <View className="flex-row items-center gap-2">
        <Pulso cor="#eda100" />
        <Text className="text-sm font-semibold text-tinta">Aguardando o pagamento · expira em {restante}</Text>
      </View>
      {pix.pix_qr_base64 ? (
        <View className="rounded-2xl bg-white p-3">
          <Image source={{ uri: `data:image/png;base64,${pix.pix_qr_base64}` }} style={{ width: 220, height: 220 }} accessibilityLabel="QR code do Pix" />
        </View>
      ) : null}
      <Text className="text-center text-xs text-tinta-mudo">Abra o app do seu banco, escolha Pix e leia o QR code, ou copie o código abaixo.</Text>
      <View className="w-full gap-1 rounded-2xl border border-borda bg-fundo p-3">
        <Text className="text-xs font-semibold uppercase tracking-wider text-tinta-mudo">Confira no app do banco antes de pagar</Text>
        {recebedor ? (
          <Text className="text-sm text-tinta-2">Recebedor: <Text className="font-semibold text-tinta">{recebedor}</Text></Text>
        ) : null}
        <Text className="text-sm text-tinta-2">Valor: <Text className="font-semibold text-tinta">{brl(plano.valor)}</Text> · Instituição: <Text className="font-semibold text-tinta">Mercado Pago</Text></Text>
      </View>
      <View className="w-full flex-row items-center gap-2 rounded-2xl border border-borda bg-fundo p-2 pl-3">
        <Text ref={copiado} selectable numberOfLines={1} className="flex-1 font-mono text-xs text-tinta-2">{pix.pix_copia_cola}</Text>
        <Botao titulo="Copiar" icone="copy" onPress={copiar} />
      </View>
      <Text className="text-center text-xs text-tinta-mudo">Esta tela atualiza sozinha quando o pagamento for confirmado.</Text>
      <Botao titulo="Desistir deste Pix" variante="fantasma" icone="x-circle" onPress={aoDesistir} />
    </View>
  );
}

function Historico({ pagamentos }) {
  return (
    <View className="gap-3 pt-2">
      <Text className="text-lg font-bold text-tinta">Meus pagamentos</Text>
      {pagamentos.length ? (
        <View className="gap-px overflow-hidden rounded-3xl border border-borda bg-borda">
          {pagamentos.map((p) => {
            const s = STATUS[p.status] ?? STATUS.pendente;
            return (
              <View key={p.id} className="flex-row flex-wrap items-center gap-x-4 gap-y-1 bg-cartao px-4 py-3.5">
                <View className="h-10 w-10 items-center justify-center rounded-2xl bg-fundo">
                  <Icone nome={p.forma === 'pix' ? 'maximize' : 'credit-card'} tamanho={17} />
                </View>
                <View className="min-w-[140px] flex-1">
                  <Text className="font-semibold text-tinta">
                    Plus {p.plano === 'anual' ? 'anual' : 'mensal'} · {p.forma === 'pix' ? 'Pix' : 'Cartão'}
                  </Text>
                  <Text className="text-xs text-tinta-mudo">
                    {dia(p.pago_em ?? p.criado_em)}
                    {p.status === 'aprovado' && p.periodo_ate ? ` · válido até ${dia(p.periodo_ate)}` : ''}
                  </Text>
                </View>
                <Text className="font-bold text-tinta">{brl(p.valor)}</Text>
                <Text className={`overflow-hidden rounded-full px-2.5 py-1 text-xs font-semibold ${s.classe}`}>{s.rotulo}</Text>
              </View>
            );
          })}
        </View>
      ) : (
        <Text className="text-sm text-tinta-mudo">Nenhum pagamento ainda.</Text>
      )}
    </View>
  );
}
