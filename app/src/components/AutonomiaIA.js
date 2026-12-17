import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { apiAdmin } from '../lib/api';
import { confirmar } from '../lib/confirmar';
import { dataHora } from '../lib/formato';
import { Botao, BotaoMini, Campo, Cartao, Folha, Icone, Opcoes, Vazio } from './ui';
import { CampoPalavra, palavraValida } from './CampoPalavra';

// /admin > Treinamento da IA > Autonomia: o que a WESIA aprendeu sozinha, quanto acerta,
// o que espera promoção, o que está em quarentena e os critérios. Nada aqui mostra
// usuário, frase de usuário ou valores: só contagens, palavras e frases sintéticas.

const SECOES = [
  { valor: 'geral', rotulo: 'Visão geral' },
  { valor: 'candidatos', rotulo: 'Candidatos' },
  { valor: 'regras', rotulo: 'Regras e aprendizados' },
  { valor: 'simular', rotulo: 'Simular' },
  { valor: 'config', rotulo: 'Critérios' },
  { valor: 'modelo', rotulo: 'Classificador' },
];

export function AutonomiaIA({ avisar }) {
  const [secao, setSecao] = useState('geral');
  return (
    <View className="gap-5">
      <Opcoes opcoes={SECOES} valor={secao} onChange={setSecao} />
      {secao === 'geral' ? <VisaoGeral avisar={avisar} irPara={setSecao} /> : null}
      {secao === 'candidatos' ? <Candidatos avisar={avisar} /> : null}
      {secao === 'regras' ? <Regras /> : null}
      {secao === 'simular' ? <Simular avisar={avisar} /> : null}
      {secao === 'config' ? <Criterios avisar={avisar} /> : null}
      {secao === 'modelo' ? <Modelo avisar={avisar} /> : null}
    </View>
  );
}

// Carrega uma rota do admin e mostra erro/carregando no lugar.
function useDados(caminho) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const carregar = useCallback(async () => {
    try {
      setDados(await apiAdmin(caminho));
      setErro(null);
    } catch (e) {
      setErro(e.message);
    }
  }, [caminho]);
  useEffect(() => { carregar(); }, [carregar]);
  return { dados, erro, carregar };
}

function Estado({ erro, carregando }) {
  if (erro) {
    return (
      <View className="gap-2 rounded-3xl border border-saida/40 bg-saida-fundo p-5">
        <Text className="font-semibold text-saida-texto">Não foi possível carregar</Text>
        <Text className="text-sm text-tinta-2">{erro}</Text>
      </View>
    );
  }
  return carregando ? <Text className="text-sm text-tinta-mudo">Carregando…</Text> : null;
}

const pct = (n) => (n === null || n === undefined ? '—' : `${Math.round(n * 100)}%`);
const num = (n) => Number(n ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

function Titulo({ children, nota }) {
  return (
    <View className="gap-0.5">
      <Text className="text-base font-semibold text-tinta">{children}</Text>
      {nota ? <Text className="text-xs leading-5 text-tinta-mudo">{nota}</Text> : null}
    </View>
  );
}

// ---------- Visão geral ----------

const TOTAIS = [
  ['processadas', 'Frases processadas'],
  ['gravadas_direto', 'Gravadas direto'],
  ['pediu_confirmacao', 'Pediu confirmação'],
  ['confirmadas', 'Confirmadas'],
  ['corrigidas', 'Corrigidas'],
  ['negadas', 'Negadas'],
  ['desfeitas', 'Desfeitas/apagadas'],
  ['nao_entendidas', 'Não entendidas'],
  ['pediu_dado', 'Pediu dado faltante'],
  ['conflitos', 'Conflitos'],
  ['consultas', 'Consultas'],
  ['importacoes', 'Itens importados revisados'],
];
const ESTADOS = {
  individual: 'Individuais',
  candidato_global: 'Aguardando revisão',
  promovido: 'Promovidos',
  quarentena: 'Em quarentena',
  rejeitado: 'Rejeitados',
};
const ROTULO_ACAO = { gravou: 'Gravou direto', confirmar: 'Pediu confirmação', conflito: 'Conflito', revisao: 'Revisão de importação', pedir_dado: 'Pediu dado' };
const ROTULO_ORIGEM = { chat: 'Chat (texto)', voz: 'Voz', guiado: 'Registro guiado', importacao: 'Importação de arquivo', ocr: 'Foto (OCR)', pix: 'Pix', boleto: 'Boleto', texto: 'Texto compartilhado', outra: 'Outra' };

function VisaoGeral({ avisar, irPara }) {
  const [dias, setDias] = useState(30);
  const { dados, erro, carregar } = useDados(`/robo/autonomia/resumo?dias=${dias}`);
  const [rodando, setRodando] = useState(false);

  async function ciclo() {
    setRodando(true);
    try {
      const r = await apiAdmin('/robo/autonomia/ciclo', { metodo: 'POST' });
      avisar(`Ciclo: ${r.ignorados} desfecho(s) fechados, ${r.reavaliados} candidato(s) reavaliados, ${r.promovidos} promovido(s), ${r.quarentena} em quarentena`);
      carregar();
    } catch (e) {
      avisar(e.message);
    } finally {
      setRodando(false);
    }
  }

  return (
    <View className="gap-5">
      <View className="flex-row flex-wrap items-end justify-between gap-3">
        <Opcoes opcoes={[7, 30, 90].map((d) => ({ valor: d, rotulo: `${d} dias` }))} valor={dias} onChange={setDias} />
        <Botao titulo={rodando ? 'Rodando…' : 'Rodar ciclo agora'} icone="refresh-cw" variante="contorno" onPress={ciclo} disabled={rodando} />
      </View>
      <Estado erro={erro} carregando={!dados} />
      {dados ? (
        <>
          <View className="flex-row flex-wrap gap-3">
            {TOTAIS.map(([chave, rotulo]) => (
              <View key={chave} className="min-w-[140px] flex-1 gap-1 rounded-2xl border border-borda bg-cartao px-4 py-3">
                <Text className="text-xs text-tinta-mudo">{rotulo}</Text>
                <Text className="text-xl font-bold text-tinta">{num(dados.totais[chave])}</Text>
              </View>
            ))}
          </View>

          <Cartao className="gap-3">
            <Titulo nota="Confiança que a WESIA previu x quanto ela acertou de fato (confirmou ou ninguém mexeu = acerto; editou, desfez ou negou = erro). Uma faixa só é calibrada com 30+ eventos e diferença de até 10 pontos; antes disso o número é só uma estimativa.">
              Precisão por faixa de confiança
            </Titulo>
            {dados.calibracao.por_faixa.length ? (
              <Tabela
                colunas={['Faixa', 'Eventos', 'Previsto', 'Acerto real', 'Situação']}
                linhas={dados.calibracao.por_faixa.map((f) => [`${f.chave}%`, num(f.eventos), pct(f.previsto), pct(f.acerto), <Situacao key="s" f={f} />])}
              />
            ) : <Text className="text-sm text-tinta-mudo">Ainda sem desfechos no período.</Text>}
            <View className="flex-row flex-wrap gap-6">
              <MiniLista titulo="Por ação" itens={dados.calibracao.por_acao.map((x) => [ROTULO_ACAO[x.chave] ?? x.chave, `${pct(x.acerto)} de ${num(x.eventos)}`])} />
              <MiniLista titulo="Por origem" itens={dados.calibracao.por_origem.map((x) => [ROTULO_ORIGEM[x.chave] ?? x.chave, `${pct(x.acerto)} de ${num(x.eventos)}`])} />
            </View>
          </Cartao>

          <Cartao className="gap-3">
            <Titulo nota="Toque para abrir a lista.">Ciclo de aprendizado</Titulo>
            <View className="flex-row flex-wrap gap-2">
              {Object.entries(ESTADOS).map(([e, rotulo]) => (
                <Pressable key={e} onPress={() => irPara('candidatos')} className="flex-row items-center gap-2 rounded-full border border-borda bg-fundo px-3 py-1.5 active:bg-marca-claro">
                  <Text className="text-sm text-tinta-2">{rotulo}</Text>
                  <Text className="text-sm font-bold text-tinta">{dados.candidatos[e] ?? 0}</Text>
                </Pressable>
              ))}
            </View>
            <Text className="text-xs text-tinta-mudo">
              Classificador {dados.classificador_ligado ? 'ligado' : 'desligado'}
              {dados.modelo ? ` · versão ${dados.modelo.versao}, acurácia ${pct(dados.modelo.metricas?.acuracia)} no teste` : ' · usando o modelo inicial (frases sintéticas)'}
            </Text>
          </Cartao>
        </>
      ) : null}
    </View>
  );
}

function Situacao({ f }) {
  if (f.calibrada) return <Text className="text-xs font-semibold text-entrada-texto">Calibrada</Text>;
  if (f.eventos < 30) return <Text className="text-xs text-tinta-mudo">Estimativa (poucos dados)</Text>;
  return <Text className="text-xs font-semibold text-pendente-texto">Descalibrada</Text>;
}

function Tabela({ colunas, linhas }) {
  return (
    <View className="overflow-hidden rounded-2xl border border-borda">
      <View className="flex-row bg-fundo px-3 py-2">
        {colunas.map((c) => <Text key={c} className="flex-1 text-xs font-semibold text-tinta-mudo">{c}</Text>)}
      </View>
      {linhas.map((l, i) => (
        <View key={i} className="flex-row items-center border-t border-borda px-3 py-2">
          {l.map((celula, j) => (typeof celula === 'string' || typeof celula === 'number'
            ? <Text key={j} className="flex-1 text-sm text-tinta">{celula}</Text>
            : <View key={j} className="flex-1">{celula}</View>))}
        </View>
      ))}
    </View>
  );
}

function MiniLista({ titulo, itens }) {
  return (
    <View className="min-w-[220px] flex-1 gap-1">
      <Text className="text-xs font-semibold uppercase tracking-wider text-tinta-mudo">{titulo}</Text>
      {itens.length ? itens.map(([a, b]) => (
        <View key={a} className="flex-row justify-between gap-3">
          <Text className="text-sm text-tinta-2">{a}</Text>
          <Text className="text-sm font-semibold text-tinta">{b}</Text>
        </View>
      )) : <Text className="text-sm text-tinta-mudo">—</Text>}
    </View>
  );
}

// ---------- Candidatos ----------

const FILTROS = [
  { valor: 'candidato_global', rotulo: 'Aguardando revisão' },
  { valor: 'quarentena', rotulo: 'Quarentena' },
  { valor: 'promovido', rotulo: 'Promovidos' },
  { valor: 'individual', rotulo: 'Individuais' },
  { valor: 'rejeitado', rotulo: 'Rejeitados' },
];
const COR_ESTADO = {
  individual: 'bg-fundo text-tinta-2',
  candidato_global: 'bg-pendente-fundo text-pendente-texto',
  promovido: 'bg-entrada-fundo text-entrada-texto',
  quarentena: 'bg-saida-fundo text-saida-texto',
  rejeitado: 'bg-fundo text-tinta-mudo',
};
const ROTULO_ESTADO = { individual: 'Individual', candidato_global: 'Candidato a global', promovido: 'Promovido', quarentena: 'Quarentena', rejeitado: 'Rejeitado' };
const ROTULO_AUDITORIA = { avaliar: 'Avaliado', promover: 'Promovido', quarentena: 'Quarentena', reativar: 'Reativado', rejeitar: 'Rejeitado', reverter: 'Revertido', editar: 'Editado' };

function Candidatos({ avisar }) {
  const [estado, setEstado] = useState('candidato_global');
  const { dados, erro, carregar } = useDados(`/robo/autonomia/candidatos?estado=${estado}`);
  const [promovendo, setPromovendo] = useState(null);

  async function acao(c, nome, pergunta, sucesso) {
    let corpo = {};
    if (pergunta) {
      const ok = await confirmar(pergunta.titulo, pergunta.texto, pergunta.botao);
      if (!ok) return;
      corpo = { motivo: pergunta.motivo };
    }
    try {
      await apiAdmin(`/robo/autonomia/candidatos/${c.id}/${nome}`, { metodo: 'POST', corpo });
      avisar(sucesso);
      carregar();
    } catch (e) {
      avisar(e.message);
    }
  }

  const significados = dados ? Object.entries(dados.significados).map(([valor, rotulo]) => ({ valor, rotulo })) : [];
  return (
    <View className="gap-4">
      <Opcoes opcoes={FILTROS} valor={estado} onChange={setEstado} />
      <Estado erro={erro} carregando={!dados} />
      {dados && !dados.candidatos.length ? <Vazio icone="check-circle" texto="Nada neste estado." /> : null}
      {dados?.candidatos.map((c) => (
        <Cartao key={c.id} className="gap-3">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text className="text-lg font-bold text-tinta">“{c.palavra}”</Text>
            <Text className="text-sm text-tinta-2">→ {c.significado_nome}</Text>
            <Text className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${COR_ESTADO[c.estado]}`}>{ROTULO_ESTADO[c.estado]}</Text>
            {c.bloqueado_auto ? <Text className="rounded-full bg-fundo px-2 py-0.5 text-[11px] text-tinta-mudo">só promove pelo admin</Text> : null}
          </View>
          <Text className="text-sm text-tinta-2">
            {c.usuarios} usuário{c.usuarios === 1 ? '' : 's'} · {num(c.acertos)} acerto{Number(c.acertos) === 1 ? '' : 's'} · {num(c.erros)} erro{Number(c.erros) === 1 ? '' : 's'}
            {Number(c.acertos) + Number(c.erros) > 0 ? ` · precisão ${pct(Number(c.acertos) / (Number(c.acertos) + Number(c.erros)))}` : ''}
            {c.promovido_em ? ` · promovido em ${dataHora(c.promovido_em)} por ${c.promovido_por}` : ''}
          </Text>
          {c.motivo ? <Text className="text-sm text-pendente-texto">{c.motivo}</Text> : null}
          {c.criterios?.length ? (
            <View className="gap-1">
              {c.criterios.map((k) => (
                <View key={k.codigo} className="flex-row items-start gap-2">
                  <Icone nome={k.ok ? 'check' : 'x'} tamanho={14} cor={k.ok ? 'entrada' : 'saida'} />
                  <Text className="flex-1 text-xs text-tinta-2">{k.texto}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {c.simulacao ? <ResumoSimulacao s={c.simulacao} /> : null}
          {c.historico?.length ? (
            <View className="gap-0.5 rounded-2xl bg-fundo p-3">
              <Text className="text-xs font-semibold text-tinta-mudo">Auditoria</Text>
              {c.historico.map((h, i) => (
                <Text key={i} className="text-xs text-tinta-2">
                  {dataHora(h.criado_em)} · {ROTULO_AUDITORIA[h.acao] ?? h.acao} por {h.por}{h.de && h.para && h.de !== h.para ? ` (${ROTULO_ESTADO[h.de] ?? h.de} → ${ROTULO_ESTADO[h.para] ?? h.para})` : ''}{h.motivo ? ` · ${h.motivo}` : ''}
                </Text>
              ))}
            </View>
          ) : null}
          <View className="flex-row flex-wrap gap-2">
            {['individual', 'candidato_global', 'rejeitado'].includes(c.estado) && !c.palavra.startsWith('••••') ? (
              <BotaoMini titulo="Revisar e promover" icone="arrow-up-circle" tom="ok" onPress={() => setPromovendo(c)} />
            ) : null}
            {c.estado === 'promovido' ? (
              <BotaoMini titulo="Quarentena" icone="pause-circle" tom="perigo" onPress={() => acao(c, 'quarentena', { titulo: 'Colocar em quarentena?', texto: `"${c.palavra}" deixa de valer para todos até ser reativada. Quem ensinou continua com a versão individual.`, botao: 'Quarentena', motivo: 'colocado em quarentena no /admin' }, 'Em quarentena')} />
            ) : null}
            {c.estado === 'quarentena' ? <BotaoMini titulo="Reativar" icone="play-circle" tom="ok" onPress={() => acao(c, 'reativar', null, 'Reativado')} /> : null}
            {c.estado === 'promovido' || c.estado === 'quarentena' ? (
              <BotaoMini titulo="Reverter promoção" icone="rotate-ccw" onPress={() => acao(c, 'reverter', { titulo: 'Reverter a promoção?', texto: `"${c.palavra}" sai do vocabulário global e volta a candidato. Só será promovida de novo por aqui.`, botao: 'Reverter', motivo: 'promoção revertida no /admin' }, 'Promoção revertida')} />
            ) : null}
            {c.estado !== 'rejeitado' ? (
              <BotaoMini titulo="Rejeitar" icone="slash" tom="perigo" onPress={() => acao(c, 'rejeitar', { titulo: 'Rejeitar?', texto: `"${c.palavra}" nunca será global. Quem ensinou continua com a versão individual.`, botao: 'Rejeitar', motivo: 'rejeitado no /admin' }, 'Rejeitado')} />
            ) : null}
            {c.estado === 'individual' || c.estado === 'candidato_global' ? <BotaoMini titulo="Reavaliar" icone="refresh-cw" onPress={() => acao(c, 'reavaliar', null, 'Reavaliado')} /> : null}
          </View>
        </Cartao>
      ))}
      <FolhaPromover candidato={promovendo} significados={significados} aoFechar={() => setPromovendo(null)} aoPromover={() => { setPromovendo(null); avisar('Promovido para todos'); carregar(); }} avisar={avisar} />
    </View>
  );
}

function ResumoSimulacao({ s }) {
  return (
    <View className={`gap-1 rounded-2xl border p-3 ${s.aprovado ? 'border-entrada/40 bg-entrada-fundo' : 'border-saida/40 bg-saida-fundo'}`}>
      <Text className={`text-sm font-semibold ${s.aprovado ? 'text-entrada-texto' : 'text-saida-texto'}`}>
        {s.aprovado ? 'Simulação aprovada' : 'Simulação bloqueou'}
      </Text>
      <Text className="text-xs text-tinta-2">
        {s.total} frases ({s.sinteticas} sintéticas, {s.historicas} históricas anonimizadas): {s.melhoraram} melhoraram, {s.pioraram} pioraram, {s.iguais} iguais
        {s.perigosas_pioraram ? ` · ${s.perigosas_pioraram} perigosa(s) piorou(aram)` : ''}{s.motivo ? ` · ${s.motivo}` : ''}
      </Text>
      {s.exemplos?.map((e) => (
        <Text key={e.frase} className="text-xs text-tinta-2">
          “{e.frase}”: {descrever(e.antes)} → {descrever(e.depois)}
        </Text>
      ))}
    </View>
  );
}

const TIPO = { saida: 'saída', entrada: 'entrada', investimento: 'investimento' };
function descrever(l) {
  if (l.comando) return `comando ${l.comando}`;
  if (l.incompleto) return 'incompleto (pergunta)';
  return [TIPO[l.tipo], l.valor, l.categoria, l.status === 'a_pagar' ? 'a pagar' : null].filter(Boolean).join(' ');
}

// Mostra e deixa editar exatamente o que será ensinado; simula antes de promover.
function FolhaPromover({ candidato, significados, aoFechar, aoPromover, avisar }) {
  const [palavra, setPalavra] = useState('');
  const [significado, setSignificado] = useState('');
  const [simulacao, setSimulacao] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (candidato) {
      setPalavra(candidato.palavra);
      setSignificado(candidato.significado);
      setSimulacao(null);
    }
  }, [candidato]);
  useEffect(() => { setSimulacao(null); }, [palavra, significado]);

  async function simular() {
    setOcupado(true);
    try {
      setSimulacao(await apiAdmin('/robo/autonomia/simular', { metodo: 'POST', corpo: { palavra, significado } }));
    } catch (e) {
      avisar(e.message);
    } finally {
      setOcupado(false);
    }
  }

  async function promover() {
    const forcar = simulacao && !simulacao.aprovado;
    if (forcar && !(await confirmar('Promover mesmo assim?', `A simulação bloqueou: ${simulacao.motivo}. Promover vai valer para todos os usuários.`, 'Promover mesmo assim'))) return;
    setOcupado(true);
    try {
      await apiAdmin(`/robo/autonomia/candidatos/${candidato.id}/promover`, { metodo: 'POST', corpo: { palavra, significado, forcar } });
      aoPromover();
    } catch (e) {
      avisar(e.message);
    } finally {
      setOcupado(false);
    }
  }

  const rotulo = significados.find((s) => s.valor === significado)?.rotulo ?? '';
  return (
    <Folha visivel={Boolean(candidato)} aoFechar={aoFechar} titulo="Revisar e promover">
      <CampoPalavra valor={palavra} aoMudar={setPalavra} autoFocus />
      <Opcoes rotulo="Significado" opcoes={significados} valor={significado} onChange={setSignificado} />
      <View className="rounded-2xl bg-fundo p-3">
        <Text className="text-xs text-tinta-mudo">Será ensinado para todos os usuários:</Text>
        <Text className="text-sm font-semibold text-tinta">“{palavra.trim().toLowerCase()}” = {rotulo}</Text>
      </View>
      {simulacao ? <ResumoSimulacao s={simulacao} /> : null}
      <View className="flex-row flex-wrap justify-end gap-2 pt-2">
        <Botao titulo="Cancelar" variante="fantasma" onPress={aoFechar} />
        <Botao titulo="Simular" icone="activity" variante="contorno" onPress={simular} disabled={ocupado || !palavraValida(palavra)} />
        <Botao titulo={simulacao && !simulacao.aprovado ? 'Promover mesmo assim' : 'Promover'} icone="arrow-up-circle" onPress={promover} disabled={ocupado || !simulacao || !palavraValida(palavra)} />
      </View>
      {!simulacao ? <Text className="text-right text-xs text-tinta-mudo">Simule antes de promover.</Text> : null}
    </Folha>
  );
}

// ---------- Regras e aprendizados ----------

function Regras() {
  const regras = useDados('/robo/autonomia/regras');
  const aprendizados = useDados('/robo/autonomia/aprendizados');
  const linhas = (lista) => lista.map((r) => [`“${r.palavra}”${r.global ? '' : ' (individual)'}`, r.significado_nome, num(r.acertos), num(r.erros), pct(r.precisao)]);
  return (
    <View className="gap-5">
      <Estado erro={regras.erro} carregando={!regras.dados} />
      {regras.dados ? (
        <>
          <Cartao className="gap-3">
            <Titulo nota="Soma dos desfechos: confirmar ou não mexer = +1; editar o campo da regra ou negar = −1; desfazer logo depois = −0,5.">Palavras com maior erro</Titulo>
            {regras.dados.mais_erros.length ? <Tabela colunas={['Palavra', 'Significado', 'Acertos', 'Erros', 'Precisão']} linhas={linhas(regras.dados.mais_erros)} /> : <Text className="text-sm text-tinta-mudo">Nenhum erro medido.</Text>}
          </Cartao>
          <Cartao className="gap-3">
            <Titulo>Palavras com maior acerto</Titulo>
            {regras.dados.mais_acertos.length ? <Tabela colunas={['Palavra', 'Significado', 'Acertos', 'Erros', 'Precisão']} linhas={linhas(regras.dados.mais_acertos)} /> : <Text className="text-sm text-tinta-mudo">Ainda sem desfechos.</Text>}
          </Cartao>
        </>
      ) : null}
      <Estado erro={aprendizados.erro} carregando={!aprendizados.dados} />
      {aprendizados.dados ? (
        <Cartao className="gap-3">
          <Titulo nota="Sem nomes de usuário. Estabelecimentos só aparecem quando 3 ou mais pessoas ensinaram o mesmo.">Aprendizados individuais (agregados)</Titulo>
          <Text className="text-sm text-tinta-2">
            {num(aprendizados.dados.palavras_individuais)} palavras de {num(aprendizados.dados.pessoas_com_palavras)} pessoas · {num(aprendizados.dados.preferencias_de_categoria)} preferências de categoria de {num(aprendizados.dados.pessoas_com_preferencias)} pessoas
          </Text>
          <MiniLista titulo="Palavras por significado" itens={aprendizados.dados.por_significado.map((g) => [g.nome, `${g.palavras} (${g.usuarios} pessoa${g.usuarios === 1 ? '' : 's'})`])} />
          {aprendizados.dados.estabelecimentos_comuns.length ? (
            <MiniLista titulo="Estabelecimentos comuns" itens={aprendizados.dados.estabelecimentos_comuns.map((e) => [e.chave, `${e.usuarios} pessoas`])} />
          ) : null}
        </Cartao>
      ) : null}
    </View>
  );
}

// ---------- Simular ----------

function Simular({ avisar }) {
  const { dados } = useDados('/robo/autonomia/candidatos?estado=individual');
  const [palavra, setPalavra] = useState('');
  const [significado, setSignificado] = useState('tipo_saida');
  const [resultado, setResultado] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const significados = dados ? Object.entries(dados.significados).map(([valor, rotulo]) => ({ valor, rotulo })) : [];

  async function simular() {
    setOcupado(true);
    try {
      setResultado(await apiAdmin('/robo/autonomia/simular', { metodo: 'POST', corpo: { palavra, significado } }));
    } catch (e) {
      avisar(e.message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Cartao className="gap-4">
      <Titulo nota="Lê as frases de regressão (douradas + históricas confirmadas e anonimizadas) com o vocabulário global de hoje e com a palavra nova, e compara tipo, valor, categoria, data, situação e comando. Não grava nada.">
        Simular uma palavra antes de ensinar
      </Titulo>
      <CampoPalavra valor={palavra} aoMudar={setPalavra} placeholder="Ex.: torrei" />
      {significados.length ? <Opcoes rotulo="Significado" opcoes={significados} valor={significado} onChange={setSignificado} /> : null}
      <Botao titulo={ocupado ? 'Simulando…' : 'Simular'} icone="activity" onPress={simular} disabled={ocupado || !palavraValida(palavra)} className="self-start" />
      {resultado ? <ResumoSimulacao s={resultado} /> : null}
    </Cartao>
  );
}

// ---------- Critérios (configuração) ----------

const CAMPOS = [
  { grupo: 'confianca', titulo: 'Confiança e política de ação', campos: [
    ['alta', 'Grava direto a partir de', 'Confiança mínima para gravar sem perguntar (com Desfazer).'],
    ['media', 'Confirma com um toque a partir de', 'Abaixo disso, confirma explicando a dúvida.'],
    ['voz', 'Ajuste para voz', 'Somado à confiança quando a frase veio do ditado (negativo).'],
    ['regra_ruim', 'Palavra "ruim" abaixo de', 'Precisão da palavra abaixo disso força confirmação.'],
    ['minimo_eventos_regra', 'Usos para julgar uma palavra', 'Antes disso o histórico da palavra não conta.'],
  ] },
  { grupo: 'sinais', titulo: 'Sinais', campos: [
    ['janela_minutos', 'Desfazer/apagar é erro até (min)', 'Depois disso, apagar é neutro.'],
    ['ignorado_horas', 'Sem mexer conta como acerto após (h)', ''],
  ] },
  { grupo: 'promocao', titulo: 'Promoção para global', campos: [
    ['automatica', 'Promover automaticamente', 'Desligado: tudo vai para revisão aqui.'],
    ['minimo_usuarios', 'Usuários diferentes', ''],
    ['minimo_acertos', 'Acertos medidos', ''],
    ['maximo_erros', 'Correções contrárias (máximo)', ''],
    ['precisao_minima', 'Precisão mínima', ''],
    ['maxima_piora', 'Simulação: piora máxima', 'Fração das frases que podem piorar (0,02 = 2%). Frase perigosa: zero.'],
  ] },
  { grupo: 'quarentena', titulo: 'Quarentena automática', campos: [
    ['precisao_minima', 'Precisão abaixo de', 'Medida desde a promoção.'],
    ['minimo_eventos', 'Usos desde a promoção', ''],
  ] },
  { grupo: 'classificador', titulo: 'Classificador estatístico', campos: [
    ['ligado', 'Ligado', 'Desligado: a WESIA usa só as regras.'],
    ['minimo_exemplos', 'Exemplos mínimos', ''],
    ['discordancia', 'Discordância forte a partir de', 'Probabilidade contrária que força confirmação.'],
    ['concordancia', 'Concordância a partir de', ''],
    ['bonus', 'Bônus ao concordar', 'Só reforça o que as regras já liberaram.'],
  ] },
  { grupo: 'padrao', titulo: 'Gasto fora do padrão (chat)', campos: [
    ['vezes', 'Vezes a média', ''],
    ['acima', 'E pelo menos (R$) acima', ''],
    ['minimo_lancamentos', 'Lançamentos na categoria', ''],
  ] },
  { grupo: 'habitos', titulo: 'Hábitos', campos: [['fatura_renda', 'Fatura x renda: alerta a partir de', '0,3 = 30% da renda média.']] },
];

function Criterios({ avisar }) {
  const { dados, erro, carregar } = useDados('/robo/autonomia/config');
  const [edicao, setEdicao] = useState({});
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setEdicao({}); }, [dados]);
  const valor = (g, c) => edicao[g]?.[c] ?? dados?.atual[g][c];
  const mudar = (g, c, v) => setEdicao((e) => ({ ...e, [g]: { ...(e[g] ?? {}), [c]: v } }));

  async function salvar() {
    const corpo = {};
    for (const [g, campos] of Object.entries(edicao)) {
      for (const [c, v] of Object.entries(campos)) {
        (corpo[g] ??= {})[c] = typeof dados.padrao[g][c] === 'boolean' ? v : Number(String(v).replace(',', '.'));
      }
    }
    setSalvando(true);
    try {
      await apiAdmin('/robo/autonomia/config', { metodo: 'PATCH', corpo });
      avisar('Critérios salvos');
      carregar();
    } catch (e) {
      avisar(e.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <View className="gap-4">
      <Estado erro={erro} carregando={!dados} />
      {dados ? CAMPOS.map(({ grupo, titulo, campos }) => (
        <Cartao key={grupo} className="gap-3">
          <Titulo>{titulo}</Titulo>
          {campos.map(([c, rotulo, nota]) => (
            <View key={c} className="flex-row flex-wrap items-center gap-3">
              <View className="min-w-[200px] flex-1">
                <Text className="text-sm text-tinta">{rotulo}</Text>
                {nota ? <Text className="text-xs text-tinta-mudo">{nota}</Text> : null}
                <Text className="text-[11px] text-tinta-mudo">Padrão: {String(dados.padrao[grupo][c]).replace('.', ',')}</Text>
              </View>
              {typeof dados.padrao[grupo][c] === 'boolean' ? (
                <Opcoes opcoes={[{ valor: true, rotulo: 'Sim' }, { valor: false, rotulo: 'Não' }]} valor={valor(grupo, c)} onChange={(v) => mudar(grupo, c, v)} />
              ) : (
                <Campo className="w-28" value={String(valor(grupo, c)).replace('.', ',')} onChangeText={(v) => mudar(grupo, c, v)} keyboardType="decimal-pad" />
              )}
            </View>
          ))}
        </Cartao>
      )) : null}
      {dados ? <Botao titulo={salvando ? 'Salvando…' : 'Salvar critérios'} icone="save" onPress={salvar} disabled={salvando || !Object.keys(edicao).length} className="self-start" /> : null}
    </View>
  );
}

// ---------- Classificador ----------

function Modelo({ avisar }) {
  const { dados, erro, carregar } = useDados('/robo/autonomia/modelos');
  const [ocupado, setOcupado] = useState(false);

  async function executar(caminho, sucesso) {
    setOcupado(true);
    try {
      const r = await apiAdmin(caminho, { metodo: 'POST' });
      avisar(typeof sucesso === 'function' ? sucesso(r) : sucesso);
      carregar();
    } catch (e) {
      avisar(e.message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <View className="gap-4">
      <Cartao className="gap-3">
        <Titulo nota="Naive Bayes em JavaScript, sem serviço externo. Treina o tipo (saída/entrada/investimento) só com frases anonimizadas e sintéticas. A categoria usa um modelo individual de cada pessoa, que nunca sai da conta dela. As regras continuam mandando em valor, data, Pix, boleto, parcelas e comandos; se o classificador discordar forte, a WESIA pede confirmação. Liga/desliga em Critérios.">
          Classificador estatístico
        </Titulo>
        <Botao titulo={ocupado ? 'Treinando…' : 'Treinar nova versão'} icone="cpu" onPress={() => executar('/robo/autonomia/modelos/treinar', (r) => `Versão ${r.versao} treinada (acurácia ${pct(r.metricas.acuracia)})`)} disabled={ocupado} className="self-start" />
      </Cartao>
      <Estado erro={erro} carregando={!dados} />
      {dados && !dados.length ? <Vazio icone="cpu" texto="Nenhuma versão treinada: a WESIA usa o modelo inicial, só com as frases sintéticas." /> : null}
      {dados?.map((m) => (
        <Cartao key={m.versao} className="gap-2">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text className="text-base font-bold text-tinta">Versão {m.versao}</Text>
            {m.ativo ? <Text className="rounded-full bg-entrada-fundo px-2 py-0.5 text-[11px] font-semibold text-entrada-texto">Ativa</Text> : null}
            <Text className="text-xs text-tinta-mudo">{dataHora(m.criado_em)} · {m.criado_por}</Text>
          </View>
          <Text className="text-sm text-tinta-2">
            Acurácia no teste {pct(m.metricas?.acuracia)} · cobertura {pct(m.metricas?.cobertura)} · {m.metricas?.exemplos} exemplos ({m.metricas?.historicas} históricos) · treino {m.metricas?.treino} / teste {m.metricas?.teste}
          </Text>
          {m.metricas?.classes ? <Text className="text-xs text-tinta-mudo">Por tipo: {Object.entries(m.metricas.classes).map(([k, n]) => `${TIPO[k] ?? k} ${n}`).join(' · ')}</Text> : null}
          {!m.ativo ? <BotaoMini titulo="Voltar para esta versão" icone="rotate-ccw" onPress={() => executar(`/robo/autonomia/modelos/${m.versao}/ativar`, `Versão ${m.versao} ativa`)} /> : null}
        </Cartao>
      ))}
    </View>
  );
}
