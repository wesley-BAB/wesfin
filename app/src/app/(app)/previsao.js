import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { BarraAnimada, Surgir } from '../../components/Animacoes';
import { Botao, Cabecalho, Icone, Pagina } from '../../components/ui';
import { useApp } from '../../contexto/AppContexto';
import { api } from '../../lib/api';
import { brl } from '../../lib/formato';

// Previsão do mês e alertas, calculados no servidor com os lançamentos (sem IA):
// cada número mostra de onde veio. As mesmas contas respondem no chat da WESIA
// ("como vou fechar o mês?", "posso gastar 200 hoje?").

const NIVEL = {
  critico: { icone: 'alert-octagon', cor: 'saida', caixa: 'border-saida/40 bg-saida-fundo', texto: 'text-saida-texto' },
  atencao: { icone: 'alert-triangle', cor: 'pendente', caixa: 'border-pendente/40 bg-pendente-fundo', texto: 'text-pendente-texto' },
  info: { icone: 'info', cor: 'investimento', caixa: 'border-borda bg-cartao', texto: 'text-tinta' },
};
const PERGUNTAS = ['posso gastar 200 hoje?', 'quanto posso gastar por dia?', 'como vou fechar o mês?', 'minha fatura está alta?', 'vou bater minha meta?'];
const mesAno = (comp) => `${comp.slice(5, 7)}/${comp.slice(0, 4)}`;
const pct = (n) => `${Math.round(n * 100)}%`;

export default function Previsao() {
  const { conta, versao } = useApp();
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    setErro('');
    try { setDados(await api('/previsao')); } catch (e) { setErro(e.message); }
  }, []);
  useEffect(() => { carregar(); }, [carregar, conta?.id, versao]);

  return (
    <Pagina>
      <Cabecalho titulo="Previsão e alertas" subtitulo="Contas feitas com os seus lançamentos deste mês e dos últimos 90 dias. Cada número mostra de onde veio." />
      {erro ? (
        <View className="gap-3 rounded-3xl border border-saida/40 bg-saida-fundo p-5">
          <Text className="text-sm text-saida-texto">Não consegui calcular a previsão: {erro}</Text>
          <Botao titulo="Tentar de novo" icone="refresh-cw" variante="contorno" onPress={carregar} className="self-start" />
        </View>
      ) : !dados ? (
        <ActivityIndicator color="#1f7d3b" className="py-16" />
      ) : (
        <Conteudo dados={dados} />
      )}
    </Pagina>
  );
}

function Conteudo({ dados }) {
  const f = dados.fechamento;
  const semDados = !f.entradas && !f.saidas && !f.investimentos;
  return (
    <>
      <Surgir>
        <View className="gap-4 rounded-3xl border border-borda bg-cartao p-5">
          <Text className="text-sm font-semibold text-tinta-2">Previsão para o fim do mês</Text>
          {semDados ? (
            <Text className="text-sm text-tinta-2">Ainda não há lançamentos neste mês. Registre entradas e gastos (ou importe um extrato) para ver a previsão.</Text>
          ) : (
            <>
              <View className="flex-row flex-wrap items-end gap-x-6 gap-y-3">
                <View>
                  <Text className={`text-4xl font-bold tracking-tight ${f.saldoPrevisto < 0 ? 'text-saida-texto' : 'text-entrada-texto'}`}>{brl(f.saldoPrevisto)}</Text>
                  <Text className="text-xs text-tinta-mudo">{f.saldoPrevisto < 0 ? 'no vermelho, nesse ritmo' : 'sobrando, nesse ritmo'}</Text>
                </View>
                <View>
                  <Text className="text-2xl font-bold text-tinta">{brl(f.porDia)}<Text className="text-sm font-normal text-tinta-2"> /dia</Text></Text>
                  <Text className="text-xs text-tinta-mudo">seguro para gastar até o fim do mês</Text>
                </View>
              </View>
              <Detalhes linhas={[
                ['Entradas previstas', f.entradas, `${brl(f.entradasRecebidas)} recebidas${f.entradasAReceber ? ` + ${brl(f.entradasAReceber)} a receber` : ''}`],
                ['Saídas lançadas', -f.saidas, `${brl(f.saidasPagas)} pagas${f.saidasAPagar ? ` + ${brl(f.saidasAPagar)} a pagar` : ''}; compras no cartão contam no dia da compra`],
                ...(f.investimentos ? [['Investimentos', -f.investimentos, null]] : []),
                f.temMedia
                  ? ['Gasto do dia a dia previsto', -f.projecaoVariavel, `sua média de ${brl(f.mediaDiaria)}/dia × ${f.diasDepoisDeHoje} dias que faltam`]
                  : ['Gasto do dia a dia previsto', 0, 'precisa de pelo menos 14 dias de histórico para calcular a média'],
              ]} />
              <Text className="text-xs leading-5 text-tinta-mudo">
                Seguro por dia = {brl(f.disponivel)} livres ÷ {f.diasComHoje} dia{f.diasComHoje === 1 ? '' : 's'} (com hoje). Contas mensais e parcelas não entram na média do dia a dia: elas já estão lançadas.
              </Text>
            </>
          )}
        </View>
      </Surgir>

      <Surgir atraso={80}>
        <Secao titulo="Alertas" icone="bell">
          {dados.alertas.length ? dados.alertas.map((a, i) => {
            const n = NIVEL[a.nivel];
            return (
              <View key={`${a.tipo}-${i}`} className={`flex-row gap-3 rounded-2xl border p-3.5 ${n.caixa}`}>
                <Icone nome={n.icone} tamanho={18} cor={n.cor} />
                <View className="flex-1 gap-0.5">
                  <Text className={`text-sm font-semibold ${n.texto}`}>{a.titulo}</Text>
                  <Text className="text-xs leading-5 text-tinta-2">{a.motivo}</Text>
                </View>
              </View>
            );
          }) : <Text className="text-sm text-tinta-mudo">Nenhum alerta agora: contas em dia, faturas e gastos dentro do seu padrão.</Text>}
        </Secao>
      </Surgir>

      {dados.limites.length || dados.faturas.length ? (
        <Surgir atraso={160}>
          <Secao titulo="Cartões" icone="credit-card">
            {dados.faturas.map((fat, i) => {
              const lim = dados.limites.find((l) => l.id === fat.id);
              return (
                <View key={fat.id} className={`gap-2 ${i ? 'border-t border-borda pt-3' : ''}`}>
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="text-sm font-semibold text-tinta">{fat.nome}</Text>
                    {fat.alta ? <Text className="rounded-full bg-pendente-fundo px-2 py-0.5 text-[11px] font-semibold text-pendente-texto">Fatura alta</Text> : null}
                  </View>
                  <Text className="text-xs text-tinta-2">
                    Fatura de {mesAno(fat.competencia)}: <Text className="font-semibold text-tinta">{brl(fat.atual)}</Text>{fat.fechada ? '' : ' (ainda aberta)'}
                    {fat.media !== null ? ` · média das últimas ${fat.meses}: ${brl(fat.media)}` : ' · sem faturas anteriores para comparar'}
                  </Text>
                  {lim ? (
                    <View className="gap-1">
                      <BarraAnimada pct={lim.percentual * 100} cor={lim.percentual >= 1 ? '#e34948' : lim.alerta ? '#eda100' : '#2e9d4f'} />
                      <Text className="text-xs text-tinta-mudo">{pct(lim.percentual)} do limite comprometido ({brl(lim.usado)} de {brl(lim.limite)})</Text>
                    </View>
                  ) : <Text className="text-xs text-tinta-mudo">Sem limite cadastrado.</Text>}
                </View>
              );
            })}
          </Secao>
        </Surgir>
      ) : null}

      {dados.metas.length ? (
        <Surgir atraso={240}>
          <Secao titulo="Metas" icone="target">
            {dados.metas.map((m, i) => (
              <View key={m.id} className={`gap-1.5 ${i ? 'border-t border-borda pt-3' : ''}`}>
                <View className="flex-row items-center justify-between gap-2">
                  <Text className="flex-1 text-sm font-semibold text-tinta">{m.nome}</Text>
                  {m.vaiBater === true ? <Text className="rounded-full bg-entrada-fundo px-2 py-0.5 text-[11px] font-semibold text-entrada-texto">Vai bater</Text> : null}
                  {m.vaiBater === false ? <Text className="rounded-full bg-pendente-fundo px-2 py-0.5 text-[11px] font-semibold text-pendente-texto">{m.prazoPassou ? 'Prazo passou' : 'Abaixo do ritmo'}</Text> : null}
                </View>
                <BarraAnimada pct={(m.guardado / m.alvo) * 100} cor="#1baf7a" />
                <Text className="text-xs leading-5 text-tinta-2">
                  Faltam {brl(m.falta)}.{m.necessario !== null ? ` Para o prazo (${m.prazo.split('-').reverse().join('/')}): ${brl(m.necessario)}/mês.` : ''} Seu ritmo nos últimos 3 meses: {brl(m.ritmo)}/mês{m.estimada ? `, chega em ${m.estimada.slice(5, 7)}/${m.estimada.slice(0, 4)}` : ', sem data estimada'}.
                </Text>
              </View>
            ))}
          </Secao>
        </Surgir>
      ) : null}

      {dados.categorias.length ? (
        <Surgir atraso={320}>
          <Secao titulo="Categorias contra o mês passado" icone="bar-chart-2">
            <Text className="text-xs text-tinta-mudo">Do dia 1 até hoje, contra o mesmo período do mês anterior.</Text>
            {dados.categorias.slice(0, 8).map((c) => (
              <View key={c.nome} className="flex-row items-center gap-3">
                <Icone nome={c.diferenca > 0 ? 'arrow-up-right' : c.diferenca < 0 ? 'arrow-down-right' : 'minus'} tamanho={14} cor={c.aumento ? 'saida' : 'mudo'} />
                <Text className={`flex-1 text-sm ${c.aumento ? 'font-semibold text-tinta' : 'text-tinta-2'}`}>{c.nome}</Text>
                <Text className="text-xs text-tinta-mudo">{brl(c.antes)} →</Text>
                <Text className={`text-sm font-semibold ${c.aumento ? 'text-saida-texto' : 'text-tinta'}`}>{brl(c.agora)}</Text>
              </View>
            ))}
          </Secao>
        </Surgir>
      ) : null}

      <View className="gap-2 rounded-3xl border border-borda bg-cartao p-5">
        <Text className="text-sm font-semibold text-tinta">Pergunte à WESIA</Text>
        <View className="flex-row flex-wrap gap-2">
          {PERGUNTAS.map((p) => <Pergunta key={p} texto={p} />)}
        </View>
      </View>
    </>
  );
}

function Pergunta({ texto }) {
  const { setChatAberto } = useApp();
  return (
    <Pressable onPress={() => setChatAberto(true)} className="rounded-full border border-borda bg-fundo px-3 py-1.5 active:bg-marca-claro">
      <Text className="text-xs text-tinta-2">“{texto}”</Text>
    </Pressable>
  );
}

function Secao({ titulo, icone, children }) {
  return (
    <View className="gap-3 rounded-3xl border border-borda bg-cartao p-5">
      <View className="flex-row items-center gap-2">
        <Icone nome={icone} tamanho={16} cor="marca" />
        <Text className="text-base font-bold text-tinta">{titulo}</Text>
      </View>
      {children}
    </View>
  );
}

function Detalhes({ linhas }) {
  return (
    <View className="gap-2 rounded-2xl bg-fundo p-3">
      {linhas.map(([rotulo, valor, nota]) => (
        <View key={rotulo} className="gap-0.5">
          <View className="flex-row justify-between gap-3">
            <Text className="text-sm text-tinta-2">{rotulo}</Text>
            <Text className={`text-sm font-semibold ${valor < 0 ? 'text-saida-texto' : 'text-tinta'}`}>{valor < 0 ? `− ${brl(-valor)}` : brl(valor)}</Text>
          </View>
          {nota ? <Text className="text-xs text-tinta-mudo">{nota}</Text> : null}
        </View>
      ))}
    </View>
  );
}
