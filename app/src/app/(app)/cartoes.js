import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Botao, BotaoMini, Cabecalho, Campo, Folha, Icone, Opcoes, Pagina, Vazio } from '../../components/ui';
import { useApp } from '../../contexto/AppContexto';
import { api } from '../../lib/api';
import { confirmar } from '../../lib/confirmar';
import { brl, dataCurta, lerNumero, PALETA, rotuloMes, somarMes } from '../../lib/formato';

// Cartões de crédito: limite, fatura atual e faturas em aberto. As compras entram
// pelo chat ("gastei 300 celular no nubank em 3x") ou pelo "Novo lançamento".
export default function Cartoes() {
  const { conta, versao, avisar } = useApp();
  const [cartoes, setCartoes] = useState(null);
  const [editando, setEditando] = useState(null); // {} = novo
  const [fatura, setFatura] = useState(null); // { cartao, mes }

  const carregar = useCallback(async () => {
    try { setCartoes(await api('/cartoes')); } catch (e) { avisar(e.message); }
  }, [avisar]);
  useEffect(() => { carregar(); }, [carregar, conta?.id, versao]);

  return (
    <Pagina>
      <Cabecalho
        titulo="Cartões"
        subtitulo='Cada compra cai na fatura certa pelo dia de fechamento. No chat: "gastei 300 celular no nubank em 3x".'
        acao={<Botao titulo="Cartão" icone="plus" onPress={() => setEditando({})} />}
      />
      {cartoes === null ? (
        <ActivityIndicator color="#1f7d3b" />
      ) : cartoes.length ? (
        <View className="gap-4">
          {cartoes.map((c) => (
            <CartaoItem
              key={c.id}
              c={c}
              aoEditar={() => setEditando(c)}
              aoAbrirFatura={(comp) => setFatura({ cartao: c, mes: comp.slice(0, 7) })}
            />
          ))}
        </View>
      ) : (
        <Vazio icone="credit-card" texto="Nenhum cartão ainda. Cadastre com o dia de fechamento e de vencimento da fatura." />
      )}

      <FolhaCartao cartao={editando} aoFechar={() => setEditando(null)} aoSalvar={carregar} />
      <FolhaFatura alvo={fatura} aoFechar={() => setFatura(null)} aoMudar={carregar} />
    </Pagina>
  );
}

function CartaoItem({ c, aoEditar, aoAbrirFatura }) {
  const usoPct = c.limite ? Math.min(100, Math.round((c.usado / c.limite) * 100)) : 0;
  // Antes da atual: faturas fechadas sem pagar. Depois: parcelas já lançadas (só o total).
  const anteriores = c.abertas.filter((f) => f.competencia < c.atual.competencia);
  const futuras = c.abertas.filter((f) => f.competencia > c.atual.competencia);
  return (
    <View className="overflow-hidden rounded-3xl border border-borda bg-cartao">
      <Pressable onPress={() => aoAbrirFatura(c.atual.competencia)} className="gap-4 p-5 active:opacity-80" style={{ backgroundColor: c.cor }}>
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <Icone nome="credit-card" tamanho={18} cor="#ffffff" />
            <Text className="text-lg font-bold text-white">{c.nome}</Text>
          </View>
          <BotaoMini titulo="Editar" onPress={aoEditar} />
        </View>
        <View className="gap-0.5">
          <Text className="text-xs font-medium text-white/80">Fatura de {rotuloMes(c.atual.competencia).toLowerCase()}{c.atual.paga ? ' · paga' : ''}</Text>
          <Text className="text-3xl font-bold tracking-tight text-white">{brl(c.atual.total)}</Text>
          <Text className="text-xs text-white/90">Fecha {dataCurta(c.atual.fechamento)} · vence {dataCurta(c.atual.vencimento)}</Text>
        </View>
        {c.limite ? (
          <View className="gap-1.5">
            <View className="h-2 overflow-hidden rounded-full bg-white/25">
              <View className="h-full rounded-full bg-white" style={{ width: `${usoPct}%` }} />
            </View>
            <Text className="text-xs text-white/90">Disponível {brl(c.disponivel)} de {brl(c.limite)}</Text>
          </View>
        ) : null}
      </Pressable>

      {anteriores.map((f) => {
        const vencida = new Date(f.vencimento) < new Date();
        return (
          <Pressable key={f.competencia} onPress={() => aoAbrirFatura(f.competencia)} className="flex-row items-center gap-3 border-t border-borda px-5 py-3.5 active:bg-fundo">
            <Icone nome={vencida ? 'alert-triangle' : 'clock'} tamanho={16} cor={vencida ? 'saida' : 'pendente'} />
            <View className="flex-1">
              <Text className="font-semibold text-tinta">Fatura de {rotuloMes(f.competencia).toLowerCase()}</Text>
              <Text className={`text-xs ${vencida ? 'text-saida-texto' : 'text-tinta-mudo'}`}>{vencida ? 'Venceu' : 'Vence'} {dataCurta(f.vencimento)}</Text>
            </View>
            <Text className="font-bold text-tinta">{brl(f.total)}</Text>
            <Icone nome="chevron-right" tamanho={16} cor="mudo" />
          </Pressable>
        );
      })}
      {futuras.length ? (
        <Pressable onPress={() => aoAbrirFatura(futuras[0].competencia)} className="flex-row items-center gap-3 border-t border-borda px-5 py-3.5 active:bg-fundo">
          <Icone nome="calendar" tamanho={16} cor="tinta2" />
          <View className="flex-1">
            <Text className="font-semibold text-tinta">Próximas faturas</Text>
            <Text className="text-xs text-tinta-mudo">Parcelas até {rotuloMes(futuras.at(-1).competencia).toLowerCase()}</Text>
          </View>
          <Text className="font-bold text-tinta">{brl(futuras.reduce((s, f) => s + f.total, 0))}</Text>
          <Icone nome="chevron-right" tamanho={16} cor="mudo" />
        </Pressable>
      ) : null}
    </View>
  );
}

// Uma fatura: compras do mês, total, pagar/reabrir e navegação entre meses.
function FolhaFatura({ alvo, aoFechar, aoMudar }) {
  const { avisar, atualizarDados } = useApp();
  const [mes, setMes] = useState(null);
  const [f, setF] = useState(null);
  useEffect(() => { setMes(alvo?.mes ?? null); }, [alvo]);
  useEffect(() => {
    if (!alvo || !mes) return;
    setF(null);
    api(`/cartoes/${alvo.cartao.id}/fatura?mes=${mes}`).then(setF).catch((e) => avisar(e.message));
  }, [alvo, mes, avisar]);

  async function acao(caminho, mensagem) {
    try {
      setF(await api(`/cartoes/${alvo.cartao.id}/fatura/${caminho}`, { metodo: 'POST', corpo: { mes } }));
      avisar(mensagem);
      aoMudar();
      atualizarDados();
    } catch (e) { avisar(e.message); }
  }

  const situacao = !f ? '' : f.paga ? 'Paga' : f.fechada ? (new Date(f.vencimento) < new Date() ? 'Vencida' : 'Fechada') : 'Aberta';
  return (
    <Folha visivel={Boolean(alvo)} aoFechar={aoFechar} titulo={alvo ? `Fatura ${alvo.cartao.nome}` : ''}>
      {mes ? (
        <View className="flex-row items-center justify-between">
          <Pressable onPress={() => setMes(somarMes(mes, -1))} accessibilityLabel="Mês anterior" className="h-9 w-9 items-center justify-center rounded-full active:bg-fundo">
            <Icone nome="chevron-left" />
          </Pressable>
          <Text className="font-semibold text-tinta">{rotuloMes(mes)}</Text>
          <Pressable onPress={() => setMes(somarMes(mes, 1))} accessibilityLabel="Próximo mês" className="h-9 w-9 items-center justify-center rounded-full active:bg-fundo">
            <Icone nome="chevron-right" />
          </Pressable>
        </View>
      ) : null}
      {!f ? (
        <ActivityIndicator color="#1f7d3b" />
      ) : (
        <>
          <View className="gap-1 rounded-2xl bg-fundo p-4">
            <Text className="text-xs font-semibold uppercase tracking-wider text-tinta-mudo">{situacao}</Text>
            <Text className="text-3xl font-bold text-tinta">{brl(f.total)}</Text>
            <Text className="text-xs text-tinta-2">
              Fecha {dataCurta(f.fechamento)} · vence {dataCurta(f.vencimento)}
              {f.paga ? ` · paga em ${dataCurta(f.paga_em)}` : ''}
            </Text>
          </View>
          {f.itens.length ? (
            <View className="gap-px overflow-hidden rounded-2xl border border-borda bg-borda">
              {f.itens.map((t) => (
                <View key={t.id} className="flex-row items-center gap-3 bg-cartao px-4 py-3">
                  <Text className="w-12 text-xs text-tinta-mudo">{dataCurta(t.data)}</Text>
                  <View className="flex-1">
                    <Text className="text-sm font-medium text-tinta" numberOfLines={1}>{t.descricao}</Text>
                    {t.parcelas || t.categoria ? (
                      <Text className="text-xs text-tinta-mudo" numberOfLines={1}>
                        {[t.parcelas ? `parcela ${t.parcela}/${t.parcelas}` : null, t.categoria?.nome].filter(Boolean).join(' · ')}
                      </Text>
                    ) : null}
                  </View>
                  <Text className="text-sm font-semibold text-tinta">{brl(t.valor)}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Vazio icone="credit-card" texto="Nenhuma compra nesta fatura." />
          )}
          <View className="flex-row justify-end gap-2">
            {f.paga ? (
              <Botao titulo="Reabrir fatura" variante="contorno" icone="rotate-ccw" onPress={() => acao('reabrir', 'Fatura reaberta')} />
            ) : f.total > 0 ? (
              <Botao titulo="Paguei a fatura" icone="check" onPress={() => acao('pagar', 'Fatura paga')} />
            ) : null}
          </View>
        </>
      )}
    </Folha>
  );
}

function FolhaCartao({ cartao, aoFechar, aoSalvar }) {
  const { avisar } = useApp();
  const [f, setF] = useState({});
  const novo = !cartao?.id;
  useEffect(() => {
    if (!cartao) return;
    setF({
      nome: cartao.nome ?? '',
      limite: cartao.limite ? String(cartao.limite).replace('.', ',') : '',
      fechamento: cartao.dia_fechamento ? String(cartao.dia_fechamento) : '',
      vencimento: cartao.dia_vencimento ? String(cartao.dia_vencimento) : '',
      cor: cartao.cor ?? PALETA[6],
    });
  }, [cartao]);
  const mudar = (c) => (v) => setF((x) => ({ ...x, [c]: v }));

  async function salvar() {
    const corpo = {
      nome: f.nome,
      limite: f.limite.trim() ? lerNumero(f.limite) : null,
      dia_fechamento: Number(f.fechamento),
      dia_vencimento: Number(f.vencimento),
      cor: f.cor,
    };
    try {
      if (novo) await api('/cartoes', { metodo: 'POST', corpo });
      else await api(`/cartoes/${cartao.id}`, { metodo: 'PATCH', corpo });
      avisar(novo ? 'Cartão cadastrado' : 'Cartão atualizado');
      aoSalvar();
      aoFechar();
    } catch (e) { avisar(e.message); }
  }

  async function excluir() {
    const ok = await confirmar('Excluir cartão', `Excluir "${cartao.nome}"? As compras já lançadas continuam no histórico.`, 'Excluir', { icone: 'trash-2' });
    if (!ok) return;
    try {
      await api(`/cartoes/${cartao.id}`, { metodo: 'DELETE' });
      avisar('Cartão excluído');
      aoSalvar();
      aoFechar();
    } catch (e) { avisar(e.message); }
  }

  return (
    <Folha visivel={Boolean(cartao)} aoFechar={aoFechar} titulo={novo ? 'Novo cartão' : 'Editar cartão'}>
      <Campo rotulo="Nome" value={f.nome} onChangeText={mudar('nome')} maxLength={40} placeholder="Ex.: Nubank" autoFocus={novo} />
      <Campo rotulo="Limite (R$, opcional)" value={f.limite} onChangeText={mudar('limite')} keyboardType="decimal-pad" placeholder="0,00" />
      <View className="flex-row gap-3">
        <Campo className="flex-1" rotulo="Dia do fechamento" value={f.fechamento} onChangeText={mudar('fechamento')} keyboardType="number-pad" maxLength={2} />
        <Campo className="flex-1" rotulo="Dia do vencimento" value={f.vencimento} onChangeText={mudar('vencimento')} keyboardType="number-pad" maxLength={2} />
      </View>
      <Text className="text-xs leading-5 text-tinta-mudo">
        Compras a partir do dia do fechamento entram na fatura seguinte. Mudar os dias vale para as próximas compras.
      </Text>
      <Opcoes rotulo="Cor" opcoes={PALETA.map((cor) => ({ valor: cor, rotulo: ' ', cor }))} valor={f.cor} onChange={mudar('cor')} />
      <View className="flex-row items-center gap-2 pt-2">
        {!novo ? <Botao titulo="Excluir" variante="perigo" icone="trash-2" onPress={excluir} /> : null}
        <View className="flex-1" />
        <Botao titulo="Cancelar" variante="fantasma" onPress={aoFechar} />
        <Botao titulo="Salvar" onPress={salvar} />
      </View>
    </Folha>
  );
}
