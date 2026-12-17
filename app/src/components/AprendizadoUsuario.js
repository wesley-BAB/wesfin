import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { apiAdmin } from '../lib/api';
import { confirmar } from '../lib/confirmar';
import { brl } from '../lib/formato';
import { Botao, BotaoMini, Folha, Icone, Opcoes } from './ui';

// /admin > Usuários > "WESIA aprendeu": o que a WESIA aprendeu sobre um usuário (palavras
// ensinadas, categoria por estabelecimento e hábitos). Só o admin vê. Esquecer ou resetar
// aqui não mexe em nenhum lançamento.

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

export function AprendizadoUsuario({ usuario, aoFechar, avisar }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [trocando, setTrocando] = useState(null);
  const base = usuario ? `/usuarios/${usuario.id}/wesia` : null;

  const carregar = useCallback(async () => {
    if (!base) return;
    setErro('');
    try { setDados(await apiAdmin(base)); } catch (e) { setErro(e.message); }
  }, [base]);
  useEffect(() => {
    setDados(null);
    setTrocando(null);
    carregar();
  }, [carregar]);

  async function executar(acao, sucesso) {
    try {
      await acao();
      if (sucesso) avisar(sucesso);
      carregar();
    } catch (e) {
      avisar(e.message);
    }
  }
  const pedir = async (titulo, texto, botao, caminho, sucesso) => {
    if (await confirmar(titulo, texto, botao)) executar(() => apiAdmin(`${base}${caminho}`, { metodo: caminho === '/resetar' ? 'POST' : 'DELETE' }), sucesso);
  };

  const nome = usuario?.nome || usuario?.email || '';
  const vazio = dados && !dados.palavras.length && !dados.estabelecimentos.length && !dados.habitos.length;
  return (
    <Folha visivel={Boolean(usuario)} aoFechar={aoFechar} titulo={trocando ? 'Trocar categoria' : `O que a WESIA aprendeu: ${nome}`}>
      {trocando ? (
        <>
          <Text className="text-sm text-tinta-2">Quando aparecer “{trocando.chave}”, usar:</Text>
          <Opcoes
            opcoes={dados.categorias.filter((c) => c.tipo === trocando.tipo || c.tipo === 'ambos').map((c) => ({ valor: c.id, rotulo: c.nome, cor: c.cor }))}
            valor={trocando.categoria_id}
            onChange={(id) => executar(() => apiAdmin(`${base}/estabelecimentos/${trocando.id}`, { metodo: 'PATCH', corpo: { categoria_id: id } }), 'Categoria trocada').then(() => setTrocando(null))}
          />
          <Botao titulo="Voltar" variante="fantasma" onPress={() => setTrocando(null)} className="self-start" />
        </>
      ) : erro ? (
        <Text className="text-sm text-saida-texto">Não consegui carregar: {erro}</Text>
      ) : !dados ? (
        <ActivityIndicator color="#1f7d3b" className="py-10" />
      ) : vazio ? (
        <Text className="text-sm text-tinta-mudo">Nada aprendido sobre este usuário ainda.</Text>
      ) : (
        <>
          <Text className="text-xs leading-5 text-tinta-mudo">Vale só para este usuário. Esquecer ou resetar não mexe nos lançamentos dele.</Text>

          <Secao titulo="Categorias que ele escolheu" icone="tag">
            {dados.estabelecimentos.length ? dados.estabelecimentos.map((e, i) => (
              <Linha key={e.id} primeira={i === 0}>
                <View className="min-w-[150px] flex-1 gap-0.5">
                  <Text className="text-sm font-semibold text-tinta">{e.chave}</Text>
                  <View className="flex-row items-center gap-1.5">
                    <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: e.categoria?.cor ?? '#898781' }} />
                    <Text className="text-xs text-tinta-2">{TIPO[e.tipo]} → {e.categoria?.nome ?? 'categoria apagada'}</Text>
                  </View>
                </View>
                <BotaoMini titulo="Trocar" icone="edit-2" onPress={() => setTrocando(e)} />
                <BotaoMini titulo="Esquecer" icone="trash-2" tom="perigo" onPress={() => pedir('Esquecer preferência?', `"${e.chave}" deixa de ir direto para ${e.categoria?.nome ?? 'a categoria escolhida'}.`, 'Esquecer', `/estabelecimentos/${e.id}`, 'Preferência esquecida')} />
              </Linha>
            )) : <Text className="text-sm text-tinta-mudo">Nenhuma.</Text>}
          </Secao>

          <Secao titulo="Palavras que ele ensinou" icone="message-circle">
            {dados.palavras.length ? dados.palavras.map((p, i) => (
              <Linha key={p.id} primeira={i === 0}>
                <View className="min-w-[150px] flex-1 gap-0.5">
                  <Text className="text-sm font-semibold text-tinta">“{p.palavra}”</Text>
                  <Text className="text-xs text-tinta-2">{p.significado_nome}</Text>
                </View>
                <BotaoMini titulo="Esquecer" icone="trash-2" tom="perigo" onPress={() => pedir('Esquecer palavra?', `A WESIA deixa de entender "${p.palavra}" como ${p.significado_nome.toLowerCase()} para este usuário.`, 'Esquecer', `/palavras/${p.id}`, 'Palavra esquecida')} />
              </Linha>
            )) : <Text className="text-sm text-tinta-mudo">Nenhuma.</Text>}
          </Secao>

          <Secao titulo="Hábitos" icone="activity">
            {dados.habitos.length ? dados.habitos.map((h, i) => (
              <Linha key={h.id} primeira={i === 0}>
                <Icone nome={HABITO[h.tipo].icone} tamanho={16} cor="marca" />
                <View className="min-w-[150px] flex-1 gap-0.5">
                  <Text className="text-sm font-semibold text-tinta">{h.dados.nome}</Text>
                  <Text className="text-xs text-tinta-mudo">{HABITO[h.tipo].titulo}</Text>
                  <Text className="text-xs text-tinta-2">{descreverHabito(h)}</Text>
                </View>
                {h.tipo === 'assinatura' || h.tipo === 'entrada_recorrente' ? (
                  <Pressable
                    onPress={() => executar(() => apiAdmin(`${base}/habitos/${h.id}`, { metodo: 'PATCH', corpo: { alertar: !h.alertar } }))}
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
                <BotaoMini titulo="Esquecer" icone="trash-2" tom="perigo" onPress={() => pedir('Esquecer hábito?', 'A WESIA para de acompanhar este hábito e não o detecta de novo.', 'Esquecer', `/habitos/${h.id}`, 'Hábito esquecido')} />
              </Linha>
            )) : <Text className="text-sm text-tinta-mudo">Nenhum.</Text>}
          </Secao>

          <Botao
            titulo="Resetar tudo deste usuário"
            icone="rotate-ccw"
            variante="perigo"
            className="self-start"
            onPress={() => pedir('Resetar o que a WESIA aprendeu?', `Ela esquece as palavras, as categorias por estabelecimento e os hábitos de ${nome}. Lançamentos, categorias e contas continuam como estão.`, 'Resetar', '/resetar', 'Aprendizado do usuário resetado')}
          />
        </>
      )}
    </Folha>
  );
}

function Secao({ titulo, icone, children }) {
  return (
    <View className="gap-3 rounded-2xl border border-borda p-4">
      <View className="flex-row items-center gap-2">
        <Icone nome={icone} tamanho={15} cor="marca" />
        <Text className="text-sm font-bold text-tinta">{titulo}</Text>
      </View>
      {children}
    </View>
  );
}

const Linha = ({ primeira, children }) => (
  <View className={`flex-row flex-wrap items-center gap-3 ${primeira ? '' : 'border-t border-borda pt-3'}`}>{children}</View>
);
