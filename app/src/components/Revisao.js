import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useApp } from '../contexto/AppContexto';
import { api } from '../lib/api';
import { confirmar } from '../lib/confirmar';
import { TIPOS, brl, lerCampoData, lerNumero } from '../lib/formato';
import { Botao, BotaoMini, Campo, Folha, Icone, Opcoes, Segmentado } from './ui';

// Revisão antes de salvar: tudo que foi lido de arquivo, Pix, boleto ou foto passa por
// aqui. A pessoa marca (aprova), desmarca (ignora), edita ou exclui cada item; só o que
// estiver marcado vai para POST /importar/confirmar. Repetidos e créditos no cartão
// nunca vêm marcados; itens de confiança baixa também não.

const p2 = (n) => String(n).padStart(2, '0');
const dataBr = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const isoDe = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const POR_PAGINA = 60;
const COR_VALOR = { entrada: 'text-entrada-texto', saida: 'text-saida-texto', investimento: 'text-investimento-texto' };

export function nivelConfianca(c) {
  if (c >= 0.85) return { rotulo: 'Alta', classe: 'bg-entrada-fundo text-entrada-texto' };
  if (c >= 0.6) return { rotulo: 'Média', classe: 'bg-pendente-fundo text-pendente-texto' };
  return { rotulo: 'Baixa', classe: 'bg-saida-fundo text-saida-texto' };
}

const comOriginal = (itens) => itens.map((i) => ({ ...i, original: i.original ?? { data: i.data, valor: i.valor, tipo: i.tipo, descricao: i.descricao } }));

export function Revisao({ dados, cartoes = [], aoConcluir, aoCancelar }) {
  const { categorias, avisar } = useApp();
  const [itens, setItens] = useState(() => comOriginal(dados.itens));
  const [cartaoId, setCartaoId] = useState(dados.cartao_id ?? null);
  const [editando, setEditando] = useState(null);
  const [mostrar, setMostrar] = useState(POR_PAGINA);
  const [salvando, setSalvando] = useState(false);
  const [trocando, setTrocando] = useState(false);
  const umItem = dados.itens.length === 1;

  const nomeCategoria = (id) => categorias.find((c) => c.id === id)?.nome;
  const corCategoria = (id) => categorias.find((c) => c.id === id)?.cor;

  const resumo = useMemo(() => {
    const marcados = itens.filter((i) => i.selecionado);
    const soma = (tipo) => marcados.filter((i) => i.tipo === tipo).reduce((s, i) => s + Number(i.valor), 0);
    const repetidosFora = itens.filter((i) => (i.duplicado || i.parecido) && !i.selecionado).length;
    return {
      marcados,
      repetidosFora,
      desmarcados: itens.length - marcados.length - repetidosFora,
      repetidosDentro: marcados.filter((i) => i.duplicado || i.parecido).length,
      baixa: marcados.filter((i) => i.confianca < 0.6).length,
      entradas: soma('entrada'),
      saidas: soma('saida'),
      investimentos: soma('investimento'),
    };
  }, [itens]);

  const alterar = (indice, mudancas) => setItens((lista) => lista.map((i) => (i.indice === indice ? { ...i, ...mudancas } : i)));

  // Marcar todos: só os que não são repetidos nem bloqueados (esses, um por um).
  const marcarTodos = (sim) => setItens((lista) => lista.map((i) => (i.bloqueado || ((i.duplicado || i.parecido) && sim) ? i : { ...i, selecionado: sim })));

  async function trocarDestino(novo) {
    if (novo === cartaoId) return;
    setTrocando(true);
    try {
      const r = await api('/importar/conferir', {
        metodo: 'POST',
        corpo: { importacao_id: dados.importacao_id, fonte: dados.fonte, cartao_id: novo, itens: itens.map((i) => ({ ...i.original, id_externo: i.id_externo, status: i.status, incerto: i.incerto, confianca_base: i.confianca_base })) },
      });
      // Mantém o que a pessoa editou; duplicidade e bloqueio vêm do servidor.
      const antes = new Map(itens.map((i) => [i.indice, i]));
      setItens(comOriginal(r.itens.map((n) => {
        const a = antes.get(n.indice);
        if (!a?.editado) return n;
        const tipo = novo ? 'saida' : a.tipo;
        return { ...n, descricao: a.descricao, valor: a.valor, data: a.data, tipo, categoria_id: a.categoria_id, status: a.status, editado: true, selecionado: n.selecionado && !n.bloqueado };
      })));
      setCartaoId(novo);
    } catch (e) { avisar(e.message); } finally { setTrocando(false); }
  }

  async function salvar() {
    if (!resumo.marcados.length) return avisar('Marque pelo menos um item para salvar.');
    if (resumo.repetidosDentro) {
      const ok = await confirmar('Salvar itens repetidos?', `${resumo.repetidosDentro} ${resumo.repetidosDentro === 1 ? 'item marcado parece já estar' : 'itens marcados parecem já estar'} no WESFIN. Eles serão salvos de novo.`, 'Salvar mesmo assim', { icone: 'copy' });
      if (!ok) return;
    }
    setSalvando(true);
    try {
      const r = await api('/importar/confirmar', {
        metodo: 'POST',
        corpo: {
          importacao_id: dados.importacao_id,
          cartao_id: cartaoId,
          itens: resumo.marcados.map((i) => ({
            tipo: i.tipo,
            valor: i.valor,
            data: i.data,
            descricao: i.descricao,
            categoria_id: i.categoria_id,
            categoria_sugerida_id: i.categoria_sugerida_id,
            status: cartaoId ? 'pago' : i.status,
            id_externo: i.id_externo,
            ocorrencia: i.ocorrencia,
            permitir_duplicado: Boolean(i.duplicado || i.parecido),
            original: i.original,
            confianca: i.confianca,
          })),
        },
      });
      aoConcluir({ ...r, ignorados: itens.length - resumo.marcados.length });
    } catch (e) { avisar(e.message); } finally { setSalvando(false); }
  }

  const destinos = [{ valor: null, rotulo: 'Conta (débito, Pix, dinheiro)' }, ...cartoes.map((c) => ({ valor: c.id, rotulo: `Cartão ${c.nome}`, cor: c.cor }))];
  const item = editando !== null ? itens.find((i) => i.indice === editando) : null;

  return (
    <View className="gap-4">
      <View className="gap-3 rounded-3xl border border-borda bg-cartao p-5">
        <View className="flex-row items-center gap-2">
          <Icone nome="eye" tamanho={18} cor="marca" />
          <Text className="flex-1 text-lg font-bold text-tinta">{umItem ? 'Confira antes de salvar' : `Revise ${itens.length} itens antes de salvar`}</Text>
        </View>
        {dados.perfil_nome ? <Text className="text-sm text-tinta-2">Lido como: <Text className="font-semibold text-tinta">{dados.perfil_nome}</Text></Text> : null}
        {dados.detalhes?.length ? (
          <View className="gap-1 rounded-2xl bg-fundo p-3">
            {dados.detalhes.map(([rotulo, valor]) => (
              <Text key={rotulo} className="text-sm text-tinta-2">{rotulo}: <Text className="font-semibold text-tinta">{valor}</Text></Text>
            ))}
          </View>
        ) : null}
        {(dados.avisos ?? []).map((a) => (
          <View key={a} className="flex-row gap-2 rounded-2xl bg-pendente-fundo px-3 py-2">
            <Icone nome="alert-triangle" tamanho={14} cor="pendente" />
            <Text className="flex-1 text-sm text-pendente-texto">{a}</Text>
          </View>
        ))}
        {dados.texto_lido ? <TextoLido texto={dados.texto_lido} /> : null}
        <Opcoes rotulo={trocando ? 'Onde aconteceram? (conferindo…)' : 'Onde aconteceram?'} opcoes={destinos} valor={cartaoId} onChange={trocarDestino} />
        {!umItem ? (
          <View className="flex-row flex-wrap items-center gap-2">
            <BotaoMini titulo="Marcar todos" icone="check-square" onPress={() => marcarTodos(true)} />
            <BotaoMini titulo="Desmarcar todos" icone="square" onPress={() => marcarTodos(false)} />
            <Text className="text-xs text-tinta-mudo">Repetidos e itens bloqueados só podem ser marcados um a um.</Text>
          </View>
        ) : null}
      </View>

      <View className="gap-2">
        {itens.slice(0, mostrar).map((i) => (
          <ItemRevisao
            key={i.indice}
            item={i}
            categoria={nomeCategoria(i.categoria_id)}
            cor={corCategoria(i.categoria_id)}
            aoMarcar={() => {
              if (i.bloqueado) return;
              // Sem valor (Pix em aberto, foto sem total): primeiro informa o valor.
              if (!(i.valor > 0)) return setEditando(i.indice);
              alterar(i.indice, { selecionado: !i.selecionado });
            }}
            aoEditar={() => setEditando(i.indice)}
            aoExcluir={() => setItens((lista) => lista.filter((x) => x.indice !== i.indice))}
          />
        ))}
        {itens.length > mostrar ? (
          <Botao titulo={`Mostrar mais ${Math.min(POR_PAGINA, itens.length - mostrar)} de ${itens.length - mostrar}`} variante="contorno" onPress={() => setMostrar((m) => m + POR_PAGINA)} className="self-center" />
        ) : null}
        {!itens.length ? <Text className="py-6 text-center text-sm text-tinta-mudo">Você excluiu todos os itens. Cancele para começar de novo.</Text> : null}
      </View>

      <View className="gap-3 rounded-3xl border border-marca/30 bg-marca-claro p-5">
        <Text className="text-base font-bold text-marca-texto">
          {resumo.marcados.length} {resumo.marcados.length === 1 ? 'lançamento será criado' : 'lançamentos serão criados'}
        </Text>
        <View className="gap-1">
          {resumo.entradas ? <Text className="text-sm text-tinta-2">Entradas: <Text className="font-semibold text-entrada-texto">{brl(resumo.entradas)}</Text></Text> : null}
          {resumo.saidas ? <Text className="text-sm text-tinta-2">Saídas: <Text className="font-semibold text-saida-texto">{brl(resumo.saidas)}</Text></Text> : null}
          {resumo.investimentos ? <Text className="text-sm text-tinta-2">Investimentos: <Text className="font-semibold text-investimento-texto">{brl(resumo.investimentos)}</Text></Text> : null}
          {resumo.repetidosFora ? (
            <Text className="text-sm text-tinta-2">{resumo.repetidosFora === 1 ? '1 repetido ficará de fora.' : `${resumo.repetidosFora} repetidos ficarão de fora.`}</Text>
          ) : null}
          {resumo.desmarcados > 0 ? (
            <Text className="text-sm text-tinta-2">{resumo.desmarcados === 1 ? '1 desmarcado será ignorado.' : `${resumo.desmarcados} desmarcados serão ignorados.`}</Text>
          ) : null}
          {resumo.baixa ? <Text className="text-sm font-semibold text-saida-texto">Atenção: {resumo.baixa} item{resumo.baixa === 1 ? '' : 's'} marcado{resumo.baixa === 1 ? '' : 's'} com confiança baixa.</Text> : null}
        </View>
        <View className="flex-row flex-wrap gap-2">
          <Botao titulo={salvando ? 'Salvando…' : `Salvar ${resumo.marcados.length || ''}`.trim()} icone="check" grande onPress={salvar} disabled={salvando || trocando || !resumo.marcados.length} className="flex-1" />
          <Botao titulo="Cancelar" variante="contorno" grande onPress={aoCancelar} disabled={salvando} />
        </View>
      </View>

      <Folha visivel={Boolean(item)} aoFechar={() => setEditando(null)} titulo="Editar item">
        {item ? (
          <FormItem
            item={item}
            noCartao={Boolean(cartaoId)}
            categorias={categorias}
            aoSalvar={(mudancas) => { alterar(item.indice, { ...mudancas, editado: true, selecionado: !item.bloqueado }); setEditando(null); }}
            aoCancelar={() => setEditando(null)}
          />
        ) : null}
      </Folha>
    </View>
  );
}

function ItemRevisao({ item, categoria, cor, aoMarcar, aoEditar, aoExcluir }) {
  const t = TIPOS[item.tipo];
  const nivel = nivelConfianca(item.confianca);
  return (
    <View className={`flex-row gap-3 rounded-2xl border bg-cartao p-3 ${item.selecionado ? 'border-marca/50' : 'border-borda'} ${item.bloqueado ? 'opacity-60' : ''}`}>
      <Pressable
        onPress={aoMarcar}
        disabled={item.bloqueado}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.selecionado, disabled: item.bloqueado }}
        accessibilityLabel={`${item.selecionado ? 'Desmarcar' : 'Marcar'} ${item.descricao}`}
        className={`h-11 w-11 items-center justify-center rounded-xl border-2 ${item.selecionado ? 'border-marca bg-marca' : 'border-borda bg-fundo'}`}
      >
        {item.selecionado ? <Icone nome="check" tamanho={22} cor="#ffffff" /> : null}
      </Pressable>
      <View className="flex-1 gap-1">
        <View className="flex-row items-start gap-2">
          <Text className="flex-1 text-[15px] font-semibold text-tinta" numberOfLines={2}>{item.descricao}</Text>
          <Text className={`text-[15px] font-bold ${COR_VALOR[item.tipo]}`}>{t.sinal} {brl(item.valor)}</Text>
        </View>
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
          <View className="flex-row items-center gap-1">
            <Icone nome={t.icone} tamanho={12} cor={t.tom} />
            <Text className="text-xs text-tinta-2">{t.rotulo}</Text>
          </View>
          <Text className="text-xs text-tinta-2">{dataBr(item.data)}{item.status === 'a_pagar' ? ' · a pagar' : ''}</Text>
          <View className="flex-row items-center gap-1">
            <View className="h-2 w-2 rounded-full" style={{ backgroundColor: cor ?? '#898781' }} />
            <Text className="text-xs text-tinta-2">{categoria ?? 'Sem categoria'}</Text>
          </View>
          <Text className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${nivel.classe}`}>Confiança {nivel.rotulo.toLowerCase()} {Math.round(item.confianca * 100)}%</Text>
        </View>
        {item.aviso ? (
          <View className="flex-row items-center gap-1.5">
            <Icone nome={item.bloqueado ? 'slash' : 'copy'} tamanho={12} cor="pendente" />
            <Text className="flex-1 text-xs text-pendente-texto">{item.aviso}</Text>
          </View>
        ) : null}
        <View className="flex-row gap-2 pt-1">
          <BotaoMini titulo="Editar" icone="edit-2" onPress={aoEditar} />
          <BotaoMini titulo="Excluir" icone="trash-2" tom="perigo" onPress={aoExcluir} />
        </View>
      </View>
    </View>
  );
}

function FormItem({ item, noCartao, categorias, aoSalvar, aoCancelar }) {
  const [tipo, setTipo] = useState(noCartao ? 'saida' : item.tipo);
  const [valor, setValor] = useState(String(item.valor).replace('.', ','));
  const [data, setData] = useState(dataBr(item.data));
  const [descricao, setDescricao] = useState(item.descricao);
  const [categoriaId, setCategoriaId] = useState(item.categoria_id);
  const [status, setStatus] = useState(item.status);
  const [erro, setErro] = useState('');
  const compativeis = categorias.filter((c) => c.tipo === tipo || c.tipo === 'ambos');

  function salvar() {
    const v = lerNumero(valor);
    const d = lerCampoData(data);
    if (!Number.isFinite(v) || v <= 0) return setErro('Informe um valor maior que zero.');
    if (!d) return setErro('Use a data no formato DD/MM/AAAA.');
    if (!descricao.trim()) return setErro('Informe a descrição.');
    aoSalvar({
      tipo,
      valor: Math.round(v * 100) / 100,
      data: isoDe(d),
      descricao: descricao.trim().slice(0, 120),
      categoria_id: compativeis.some((c) => c.id === categoriaId) ? categoriaId : null,
      status,
    });
  }

  return (
    <>
      <Segmentado
        valor={tipo}
        onChange={(t) => !noCartao && setTipo(t)}
        opcoes={(noCartao ? ['saida'] : ['saida', 'entrada', 'investimento']).map((t) => ({ valor: t, rotulo: TIPOS[t].rotulo }))}
      />
      <View className="flex-row gap-3">
        <Campo className="flex-1" rotulo="Valor (R$)" value={valor} onChangeText={setValor} keyboardType="decimal-pad" />
        <Campo className="flex-1" rotulo="Data" value={data} onChangeText={setData} placeholder="DD/MM/AAAA" maxLength={10} keyboardType="numbers-and-punctuation" />
      </View>
      <Campo rotulo="Descrição" value={descricao} onChangeText={setDescricao} maxLength={120} />
      <Opcoes
        rotulo="Categoria"
        valor={compativeis.some((c) => c.id === categoriaId) ? categoriaId : null}
        onChange={setCategoriaId}
        opcoes={[{ valor: null, rotulo: 'Sem categoria' }, ...compativeis.map((c) => ({ valor: c.id, rotulo: c.nome, cor: c.cor }))]}
      />
      {!noCartao ? (
        <Opcoes rotulo="Situação" valor={status} onChange={setStatus} opcoes={[{ valor: 'pago', rotulo: tipo === 'entrada' ? 'Recebido' : 'Pago' }, { valor: 'a_pagar', rotulo: tipo === 'entrada' ? 'A receber' : 'A pagar' }]} />
      ) : null}
      {item.categoria_sugerida_id && categoriaId !== item.categoria_sugerida_id ? (
        <Text className="text-xs text-tinta-mudo">Vou lembrar desta categoria para "{item.original?.descricao ?? item.descricao}" nas próximas importações (só para você).</Text>
      ) : null}
      {erro ? <Text className="text-sm text-saida-texto">{erro}</Text> : null}
      <View className="flex-row justify-end gap-2">
        <Botao titulo="Cancelar" variante="fantasma" onPress={aoCancelar} />
        <Botao titulo="Aplicar" icone="check" onPress={salvar} />
      </View>
    </>
  );
}

// Texto que a foto (OCR) devolveu, para a pessoa conferir de onde veio cada campo.
function TextoLido({ texto }) {
  const [aberto, setAberto] = useState(false);
  return (
    <View className="gap-2">
      <Pressable onPress={() => setAberto((a) => !a)} className="flex-row items-center gap-1.5 self-start">
        <Icone nome={aberto ? 'chevron-up' : 'chevron-down'} tamanho={14} />
        <Text className="text-sm font-semibold text-tinta-2">{aberto ? 'Esconder o texto reconhecido' : 'Ver o texto reconhecido na foto'}</Text>
      </Pressable>
      {aberto ? (
        <Text selectable className="rounded-2xl bg-fundo p-3 font-mono text-xs leading-5 text-tinta-2">{texto}</Text>
      ) : null}
    </View>
  );
}
