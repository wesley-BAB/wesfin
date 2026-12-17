import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Surgir } from '../../components/Animacoes';
import { Botao, BotaoMini, Cabecalho, Folha, Icone, Opcoes, Pagina, Vazio } from '../../components/ui';
import { useApp } from '../../contexto/AppContexto';
import { api } from '../../lib/api';
import { confirmar } from '../../lib/confirmar';
import { brl } from '../../lib/formato';

// "O que a WESIA aprendeu sobre você": palavras ensinadas no chat, categoria escolhida por
// estabelecimento e hábitos detectados. Vale só para esta pessoa; apagar aqui não mexe em
// nenhum lançamento.

const TIPO = { saida: 'Gasto', entrada: 'Entrada', investimento: 'Investimento' };
const HABITO = {
  assinatura: { icone: 'repeat', titulo: 'Assinatura ou conta recorrente' },
  entrada_recorrente: { icone: 'trending-up', titulo: 'Entrada que cai todo mês' },
  semanal: { icone: 'calendar', titulo: 'Gasto toda semana' },
  estabelecimento: { icone: 'map-pin', titulo: 'Lugar frequente' },
};

function descreverHabito(h) {
  const d = h.dados;
  if (h.tipo === 'assinatura') return `Por volta de ${brl(d.valor)} perto do dia ${d.dia}, em ${d.meses} meses${d.categoria ? ` · ${d.categoria}` : ''}.`;
  if (h.tipo === 'entrada_recorrente') return `Por volta de ${brl(d.valor)} perto do dia ${d.dia}, em ${d.meses} meses.`;
  if (h.tipo === 'semanal') return `${d.vezes} vezes em ${d.semanas} semanas, média de ${brl(d.media)}${d.dia_semana ? `, costuma ser ${d.dia_semana}` : ''}.`;
  return `${d.vezes} vezes nos últimos 90 dias, média de ${brl(d.media)}${d.categoria ? ` · costuma ser ${d.categoria}` : ''}.`;
}

export default function Aprendizado() {
  const { conta, categorias, avisar } = useApp();
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [trocando, setTrocando] = useState(null);

  const carregar = useCallback(async () => {
    setErro('');
    try { setDados(await api('/wesia/aprendizado')); } catch (e) { setErro(e.message); }
  }, []);
  useEffect(() => { carregar(); }, [carregar, conta?.id]);

  async function executar(acao, sucesso) {
    try {
      await acao();
      if (sucesso) avisar(sucesso);
      carregar();
    } catch (e) {
      avisar(e.message);
    }
  }

  async function esquecerPalavra(p) {
    if (await confirmar('Esquecer palavra?', `A WESIA deixa de entender "${p.palavra}" como ${p.significado_nome.toLowerCase()} para você.`, 'Esquecer')) {
      executar(() => api(`/wesia/palavras/${p.id}`, { metodo: 'DELETE' }), 'Palavra esquecida');
    }
  }
  async function esquecerLugar(e) {
    if (await confirmar('Esquecer preferência?', `"${e.chave}" deixa de ir direto para ${e.categoria?.nome ?? 'a categoria escolhida'}. Seus lançamentos não mudam.`, 'Esquecer')) {
      executar(() => api(`/wesia/estabelecimentos/${e.id}`, { metodo: 'DELETE' }), 'Preferência esquecida');
    }
  }
  async function esquecerHabito(h) {
    if (await confirmar('Esquecer hábito?', 'A WESIA para de acompanhar este hábito e não o detecta de novo.', 'Esquecer')) {
      executar(() => api(`/wesia/habitos/${h.id}`, { metodo: 'DELETE' }), 'Hábito esquecido');
    }
  }
  async function resetar() {
    const ok = await confirmar(
      'Resetar o que a WESIA aprendeu?',
      'Ela esquece as palavras que você ensinou, as categorias por estabelecimento e os hábitos. Seus lançamentos, categorias e contas continuam como estão.',
      'Resetar',
    );
    if (ok) executar(() => api('/wesia/resetar', { metodo: 'POST' }), 'A WESIA esqueceu o que tinha aprendido sobre você');
  }

  const vazio = dados && !dados.palavras.length && !dados.estabelecimentos.length && !dados.habitos.length;
  return (
    <Pagina>
      <Cabecalho
        titulo="O que a WESIA aprendeu"
        subtitulo="Vale só para você. Ela aprende quando você corrige uma categoria, confirma uma palavra nova ou repete um gasto. Apagar aqui não mexe nos seus lançamentos."
      />
      {erro ? (
        <View className="gap-3 rounded-3xl border border-saida/40 bg-saida-fundo p-5">
          <Text className="text-sm text-saida-texto">Não consegui carregar: {erro}</Text>
          <Botao titulo="Tentar de novo" icone="refresh-cw" variante="contorno" onPress={carregar} className="self-start" />
        </View>
      ) : !dados ? (
        <ActivityIndicator color="#1f7d3b" className="py-16" />
      ) : vazio ? (
        <Vazio icone="book-open" texto="Ainda nada. Use o chat da WESIA: quando você corrigir uma categoria ou confirmar uma palavra nova, aparece aqui." />
      ) : (
        <>
          <Surgir>
            <Secao titulo="Categorias que você escolheu" icone="tag" nota="Quando a descrição tiver esse estabelecimento, a WESIA já sugere a sua categoria (vence a sugestão geral).">
              {dados.estabelecimentos.length ? dados.estabelecimentos.map((e, i) => (
                <Linha key={e.id} primeira={i === 0}>
                  <View className="min-w-[160px] flex-1 gap-0.5">
                    <Text className="text-sm font-semibold text-tinta">{e.chave}</Text>
                    <View className="flex-row items-center gap-1.5">
                      <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: e.categoria?.cor ?? '#898781' }} />
                      <Text className="text-xs text-tinta-2">{TIPO[e.tipo]} → {e.categoria?.nome ?? 'categoria apagada'}</Text>
                    </View>
                  </View>
                  <BotaoMini titulo="Trocar" icone="edit-2" onPress={() => setTrocando(e)} />
                  <BotaoMini titulo="Esquecer" icone="trash-2" tom="perigo" onPress={() => esquecerLugar(e)} />
                </Linha>
              )) : <Text className="text-sm text-tinta-mudo">Nenhuma ainda. Corrija a categoria de um lançamento e ela aparece aqui.</Text>}
            </Secao>
          </Surgir>

          <Surgir atraso={80}>
            <Secao titulo="Palavras que você ensinou" icone="message-circle" nota='As que você confirmou no "Você quis dizer...?". Só valem para você até muita gente confirmar a mesma.'>
              {dados.palavras.length ? dados.palavras.map((p, i) => (
                <Linha key={p.id} primeira={i === 0}>
                  <View className="min-w-[160px] flex-1 gap-0.5">
                    <Text className="text-sm font-semibold text-tinta">“{p.palavra}”</Text>
                    <Text className="text-xs text-tinta-2">{p.significado_nome}</Text>
                  </View>
                  <BotaoMini titulo="Esquecer" icone="trash-2" tom="perigo" onPress={() => esquecerPalavra(p)} />
                </Linha>
              )) : <Text className="text-sm text-tinta-mudo">Nenhuma ainda.</Text>}
            </Secao>
          </Surgir>

          <Surgir atraso={160}>
            <Secao titulo="Hábitos" icone="activity" nota="Detectados nos seus lançamentos. Servem para avisar antes (ex.: assinatura que renova amanhã); nunca viram lançamento sozinhos.">
              {dados.habitos.length ? dados.habitos.map((h, i) => (
                <Linha key={h.id} primeira={i === 0}>
                  <Icone nome={HABITO[h.tipo].icone} tamanho={16} cor="marca" />
                  <View className="min-w-[160px] flex-1 gap-0.5">
                    <Text className="text-sm font-semibold text-tinta">{h.dados.nome}</Text>
                    <Text className="text-xs text-tinta-mudo">{HABITO[h.tipo].titulo}</Text>
                    <Text className="text-xs text-tinta-2">{descreverHabito(h)}</Text>
                  </View>
                  {h.tipo === 'assinatura' || h.tipo === 'entrada_recorrente' ? (
                    <Pressable
                      onPress={() => executar(() => api(`/wesia/habitos/${h.id}`, { metodo: 'PATCH', corpo: { alertar: !h.alertar } }))}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: h.alertar }}
                      className="flex-row items-center gap-2"
                    >
                      <Text className="text-xs text-tinta-mudo">{h.alertar ? 'Avisar' : 'Sem aviso'}</Text>
                      <View className={`h-6 w-11 justify-center rounded-full px-0.5 ${h.alertar ? 'items-end bg-marca' : 'items-start bg-tinta/20'}`}>
                        <View className="h-5 w-5 rounded-full bg-white shadow-sm" />
                      </View>
                    </Pressable>
                  ) : null}
                  <BotaoMini titulo="Esquecer" icone="trash-2" tom="perigo" onPress={() => esquecerHabito(h)} />
                </Linha>
              )) : <Text className="text-sm text-tinta-mudo">Nenhum ainda. Aparecem com alguns meses de lançamentos.</Text>}
            </Secao>
          </Surgir>
        </>
      )}
      {dados && !vazio ? <Botao titulo="Resetar tudo que a WESIA aprendeu" icone="rotate-ccw" variante="perigo" onPress={resetar} className="self-start" /> : null}

      <Folha visivel={Boolean(trocando)} aoFechar={() => setTrocando(null)} titulo="Trocar categoria">
        {trocando ? (
          <>
            <Text className="text-sm text-tinta-2">Quando aparecer “{trocando.chave}”, usar:</Text>
            <Opcoes
              opcoes={categorias.filter((c) => c.tipo === trocando.tipo || c.tipo === 'ambos').map((c) => ({ valor: c.id, rotulo: c.nome, cor: c.cor }))}
              valor={trocando.categoria_id}
              onChange={(id) => executar(() => api(`/wesia/estabelecimentos/${trocando.id}`, { metodo: 'PATCH', corpo: { categoria_id: id } }), 'Categoria trocada').then(() => setTrocando(null))}
            />
          </>
        ) : null}
      </Folha>
    </Pagina>
  );
}

function Secao({ titulo, icone, nota, children }) {
  return (
    <View className="gap-3 rounded-3xl border border-borda bg-cartao p-5">
      <View className="gap-1">
        <View className="flex-row items-center gap-2">
          <Icone nome={icone} tamanho={16} cor="marca" />
          <Text className="text-base font-bold text-tinta">{titulo}</Text>
        </View>
        {nota ? <Text className="text-xs leading-5 text-tinta-mudo">{nota}</Text> : null}
      </View>
      {children}
    </View>
  );
}

const Linha = ({ primeira, children }) => (
  <View className={`flex-row flex-wrap items-center gap-3 ${primeira ? '' : 'border-t border-borda pt-3'}`}>{children}</View>
);
