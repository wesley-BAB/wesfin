import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Text, TextInput, View } from 'react-native';
import { Surgir } from '../../components/Animacoes';
import { LeitorCamera, cameraDisponivel } from '../../components/LeitorCamera';
import { Revisao } from '../../components/Revisao';
import { Botao, Cabecalho, Icone, Opcoes, Pagina } from '../../components/ui';
import { useApp } from '../../contexto/AppContexto';
import { api } from '../../lib/api';
import { escolherArquivo } from '../../lib/arquivos';
import { pegarCompartilhado } from '../../lib/compartilhado';
import { ocrDisponivel, reconhecerTexto } from '../../lib/ocr';
import { useCores } from '../../lib/tema';

// Captura rápida: importar extrato/fatura (CSV, OFX, PDF), ler Pix copia e cola ou
// linha digitável de boleto (colando ou pela câmera) e foto de comprovante (OCR no
// próprio aparelho). Tudo cai na mesma revisão; nada é salvo sem a pessoa aprovar.

const TIPOS_ARQUIVO = ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/pdf', 'application/x-ofx', 'application/ofx', 'application/octet-stream', '.csv', '.ofx', '.pdf'];
const ROTULO_ORIGEM = { arquivo: 'Arquivo', pix: 'Pix', boleto: 'Boleto', ocr: 'Foto', texto: 'Texto' };

export default function Importar() {
  const { avisar, atualizarDados } = useApp();
  const parametros = useLocalSearchParams();
  const [cartoes, setCartoes] = useState([]);
  const [destino, setDestino] = useState(null);
  const [revisao, setRevisao] = useState(null);
  const [lendo, setLendo] = useState(null); // texto do que está sendo lido
  const [codigo, setCodigo] = useState('');
  const [camera, setCamera] = useState(false);
  const [concluido, setConcluido] = useState(null);
  const [historico, setHistorico] = useState(null);

  const carregar = useCallback(() => {
    api('/cartoes').then(setCartoes).catch(() => setCartoes([]));
    api('/importar/historico').then(setHistorico).catch(() => setHistorico([]));
  }, []);
  useEffect(carregar, [carregar]);

  const abrirRevisao = (dados) => { setConcluido(null); setRevisao(dados); };

  async function enviarArquivo(arquivo, cartaoId = destino) {
    setLendo(`Lendo ${arquivo.nome}…`);
    try {
      const r = await api('/importar/arquivo', { metodo: 'POST', corpo: { nome: arquivo.nome, conteudo: arquivo.base64, cartao_id: cartaoId } });
      abrirRevisao({ ...r, cartao_id: cartaoId });
    } catch (e) {
      avisar(e.message);
      carregar();
    } finally { setLendo(null); }
  }

  async function importarArquivo() {
    try {
      const arquivo = await escolherArquivo(TIPOS_ARQUIVO);
      if (arquivo) await enviarArquivo(arquivo);
    } catch (e) { avisar(e.message); }
  }

  async function lerCodigo(texto = codigo) {
    if (!texto.trim()) return avisar('Cole o código Pix ou a linha digitável do boleto.');
    setLendo('Lendo o código…');
    try {
      abrirRevisao(await api('/importar/codigo', { metodo: 'POST', corpo: { codigo: texto.trim() } }));
      setCodigo('');
    } catch (e) { avisar(e.message); } finally { setLendo(null); }
  }

  async function lerFoto(arquivo) {
    setLendo('Lendo a foto no seu aparelho…');
    try {
      const texto = await reconhecerTexto(arquivo.arquivo ?? arquivo, (p) => setLendo(`Lendo a foto no seu aparelho… ${Math.round(p * 100)}%`));
      if (!texto.trim()) throw new Error('Não encontrei texto nesta foto. Tente uma foto mais nítida, reta e com boa luz.');
      abrirRevisao(await api('/importar/texto', { metodo: 'POST', corpo: { texto: texto.slice(0, 8000), fonte: 'ocr' } }));
    } catch (e) { avisar(e.message); } finally { setLendo(null); }
  }

  async function escolherFoto() {
    try {
      const arquivo = await escolherArquivo(['image/*']);
      if (arquivo) await lerFoto(arquivo);
    } catch (e) { avisar(e.message); }
  }

  // Chegou pelo "Compartilhar" do celular (PWA): arquivo, foto ou texto.
  useEffect(() => {
    if (!parametros.compartilhado) return;
    (async () => {
      const recebido = await pegarCompartilhado();
      if (!recebido) return avisar('Não encontrei o que foi compartilhado. Tente de novo.');
      if (recebido.arquivo) {
        if (/^image\//.test(recebido.arquivo.tipo)) await lerFoto(recebido.arquivo);
        else await enviarArquivo(recebido.arquivo, null);
      } else if (recebido.texto) {
        setLendo('Lendo o texto compartilhado…');
        try {
          abrirRevisao(await api('/importar/texto', { metodo: 'POST', corpo: { texto: recebido.texto.slice(0, 8000), fonte: 'texto' } }));
        } catch (e) { avisar(e.message); } finally { setLendo(null); }
      }
      router.setParams({ compartilhado: undefined });
    })();
  }, [parametros.compartilhado]); // eslint-disable-line react-hooks/exhaustive-deps

  if (revisao) {
    return (
      <Pagina>
        <Cabecalho titulo="Revisar e salvar" subtitulo="Nada foi salvo ainda. Marque o que deve entrar, corrija o que precisar e salve." />
        <Revisao
          key={revisao.importacao_id}
          dados={revisao}
          cartoes={cartoes}
          aoCancelar={() => { setRevisao(null); carregar(); }}
          aoConcluir={(r) => { setRevisao(null); setConcluido(r); atualizarDados(); carregar(); }}
        />
      </Pagina>
    );
  }

  return (
    <Pagina>
      <Cabecalho titulo="Importar e ler" subtitulo="Traga lançamentos de extratos, faturas, Pix, boletos e fotos. Você revisa tudo antes de salvar." />

      {concluido ? <Concluido resumo={concluido} aoFechar={() => setConcluido(null)} /> : null}

      {lendo ? (
        <View className="flex-row items-center gap-3 rounded-3xl border border-borda bg-cartao p-5">
          <ActivityIndicator color="#1f7d3b" />
          <Text className="flex-1 text-sm text-tinta-2">{lendo}</Text>
        </View>
      ) : null}

      <Surgir>
        <Secao icone="file-text" titulo="Extrato ou fatura" texto="CSV, OFX ou PDF exportado do app ou site do banco. Reconhece Nubank, Inter e C6; outros bancos pelas colunas.">
          <Opcoes
            rotulo="Onde esses lançamentos aconteceram?"
            valor={destino}
            onChange={setDestino}
            opcoes={[{ valor: null, rotulo: 'Conta' }, ...cartoes.map((c) => ({ valor: c.id, rotulo: `Cartão ${c.nome}`, cor: c.cor }))]}
          />
          <Botao titulo="Escolher arquivo" icone="upload" grande onPress={importarArquivo} disabled={Boolean(lendo)} className="self-stretch sm:self-start" />
        </Secao>
      </Surgir>

      <Surgir atraso={80}>
        <Secao icone="maximize" titulo="Pix ou boleto" texto="Cole o Pix copia e cola ou a linha digitável. O WESFIN só lê e registra: não paga nada e não abre o banco.">
          <CampoCodigo valor={codigo} onChange={setCodigo} aoEnviar={() => lerCodigo()} />
          <View className="flex-row flex-wrap gap-2">
            <Botao titulo="Ler código" icone="check" grande onPress={() => lerCodigo()} disabled={Boolean(lendo)} className="flex-1 sm:flex-none" />
            {cameraDisponivel() ? (
              <Botao titulo="Usar a câmera" icone="camera" variante="contorno" grande onPress={() => setCamera(true)} disabled={Boolean(lendo)} className="flex-1 sm:flex-none" />
            ) : null}
          </View>
          {!cameraDisponivel() ? (
            <Text className="text-xs text-tinta-mudo">
              {Platform.OS === 'web' ? 'Leitura pela câmera: use o Chrome no Android. Neste navegador, cole o código.' : 'Leitura pela câmera: use o site (wesfin.com.br) no Chrome do Android. Aqui, cole o código.'}
            </Text>
          ) : null}
        </Secao>
      </Surgir>

      <Surgir atraso={160}>
        <Secao icone="camera" titulo="Foto de comprovante" texto="Cupom fiscal, comprovante de Pix ou print. O texto é lido no seu aparelho; a foto não é enviada nem guardada.">
          {ocrDisponivel() ? (
            <Botao titulo="Escolher foto" icone="image" grande onPress={escolherFoto} disabled={Boolean(lendo)} className="self-stretch sm:self-start" />
          ) : (
            <Text className="text-sm text-tinta-2">Disponível no site (wesfin.com.br), no celular ou no computador. No app instalado, a leitura de foto precisa de uma versão nativa que ainda não existe.</Text>
          )}
        </Secao>
      </Surgir>

      <Surgir atraso={240}>
        <View className="gap-3 rounded-3xl border border-borda bg-cartao p-5">
          <Text className="text-base font-bold text-tinta">Importações recentes</Text>
          {historico === null ? <ActivityIndicator color="#1f7d3b" /> : null}
          {historico?.length === 0 ? <Text className="text-sm text-tinta-mudo">Nenhuma ainda.</Text> : null}
          {historico?.map((h) => (
            <View key={h.id} className="flex-row items-center gap-3 border-t border-borda pt-3">
              <Icone nome={h.status === 'falhou' ? 'x-circle' : h.status === 'concluida' ? 'check-circle' : 'clock'} tamanho={16} cor={h.status === 'falhou' ? 'saida' : h.status === 'concluida' ? 'entrada' : 'mudo'} />
              <View className="flex-1">
                <Text className="text-sm font-semibold text-tinta">
                  {ROTULO_ORIGEM[h.origem]}{h.formato ? ` ${h.formato.toUpperCase()}` : ''} · {new Date(h.criado_em).toLocaleDateString('pt-BR')}
                </Text>
                <Text className="text-xs text-tinta-mudo">
                  {h.status === 'falhou' ? h.erro : h.status === 'concluida' ? `${h.criados} salvo${h.criados === 1 ? '' : 's'}${h.duplicados ? `, ${h.duplicados} repetido${h.duplicados === 1 ? '' : 's'} ignorado${h.duplicados === 1 ? '' : 's'}` : ''}` : `${h.itens_lidos} lido${h.itens_lidos === 1 ? '' : 's'}, não salvo`}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </Surgir>

      <View className="flex-row gap-2 px-1">
        <Icone nome="shield" tamanho={14} cor="mudo" />
        <Text className="flex-1 text-xs leading-5 text-tinta-mudo">
          O WESFIN não guarda o arquivo, a foto nem o texto lido: só quantos itens vieram e quantos foram salvos. Repetidos são avisados e ficam desmarcados.
        </Text>
      </View>

      {camera ? <LeitorCamera aoLer={(texto) => { setCamera(false); lerCodigo(texto); }} aoFechar={() => setCamera(false)} /> : null}
    </Pagina>
  );
}

function Secao({ icone, titulo, texto, children }) {
  return (
    <View className="gap-4 rounded-3xl border border-borda bg-cartao p-5">
      <View className="flex-row items-start gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-2xl bg-marca-claro">
          <Icone nome={icone} tamanho={20} cor="marca" />
        </View>
        <View className="flex-1 gap-1">
          <Text className="text-base font-bold text-tinta">{titulo}</Text>
          <Text className="text-sm leading-5 text-tinta-2">{texto}</Text>
        </View>
      </View>
      {children}
    </View>
  );
}

function CampoCodigo({ valor, onChange, aoEnviar }) {
  const cores = useCores();
  return (
    <TextInput
      value={valor}
      onChangeText={onChange}
      onSubmitEditing={aoEnviar}
      placeholder="00020126… ou 23793.38128 60000.000003 00000.000400 1 84340000010000"
      placeholderTextColor={cores.mudo}
      multiline
      autoCapitalize="none"
      autoCorrect={false}
      accessibilityLabel="Código Pix ou linha digitável do boleto"
      className="min-h-[88px] rounded-xl border border-borda bg-fundo px-3.5 py-3 font-mono text-[13px] text-tinta"
    />
  );
}

function Concluido({ resumo, aoFechar }) {
  return (
    <Surgir>
      <View className="gap-3 rounded-3xl border border-entrada/40 bg-entrada-fundo p-5">
        <View className="flex-row items-center gap-2">
          <Icone nome="check-circle" tamanho={20} cor="entrada" />
          <Text className="flex-1 text-base font-bold text-entrada-texto">
            {resumo.criados} lançamento{resumo.criados === 1 ? ' salvo' : 's salvos'}
          </Text>
        </View>
        <Text className="text-sm text-tinta-2">
          {[
            resumo.duplicados ? `${resumo.duplicados} repetido${resumo.duplicados === 1 ? '' : 's'} ignorado${resumo.duplicados === 1 ? '' : 's'}` : null,
            resumo.ignorados ? `${resumo.ignorados} desmarcado${resumo.ignorados === 1 ? '' : 's'}` : null,
            resumo.aprendidas ? `${resumo.aprendidas} categoria${resumo.aprendidas === 1 ? '' : 's'} aprendida${resumo.aprendidas === 1 ? '' : 's'} para as próximas vezes` : null,
          ].filter(Boolean).join(' · ') || 'Tudo certo.'}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          <Botao titulo="Ver registros" icone="list" onPress={() => router.push('/painel')} />
          <Botao titulo="Importar outro" variante="contorno" onPress={aoFechar} />
        </View>
      </View>
    </Surgir>
  );
}
