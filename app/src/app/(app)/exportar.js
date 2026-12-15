import { useState } from 'react';
import { Platform, Pressable, Share, Text, View } from 'react-native';
import { Surgir } from '../../components/Animacoes';
import { Botao, Cabecalho, Campo, Icone, Pagina } from '../../components/ui';
import { useApp } from '../../contexto/AppContexto';
import { apiTexto } from '../../lib/api';
import { lerCampoData } from '../../lib/formato';

// Baixar os lançamentos de um período em planilha (CSV que abre no Excel e no
// Google Planilhas). No celular, o arquivo vai pelo compartilhar do sistema.
const p2 = (n) => String(n).padStart(2, '0');
const campo = (d) => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`;
const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

function atalhos() {
  const hoje = new Date();
  const a = hoje.getFullYear();
  const m = hoje.getMonth();
  return [
    { rotulo: 'Este mês', de: new Date(a, m, 1), ate: new Date(a, m + 1, 0) },
    { rotulo: 'Mês passado', de: new Date(a, m - 1, 1), ate: new Date(a, m, 0) },
    { rotulo: 'Últimos 3 meses', de: new Date(a, m - 2, 1), ate: new Date(a, m + 1, 0) },
    { rotulo: 'Este ano', de: new Date(a, 0, 1), ate: new Date(a, 11, 31) },
    { rotulo: 'Ano passado', de: new Date(a - 1, 0, 1), ate: new Date(a - 1, 11, 31) },
  ];
}

const COLUNAS = 'Data, tipo, descrição, categoria, valor (e valor com sinal, para somar), situação, data do pagamento, cartão, fatura, parcela, meta, conta mensal e quem lançou.';

export default function Exportar() {
  const { conta, avisar } = useApp();
  const inicial = atalhos()[0];
  const [de, setDe] = useState(campo(inicial.de));
  const [ate, setAte] = useState(campo(inicial.ate));
  const [baixando, setBaixando] = useState(false);
  const [feito, setFeito] = useState(null);

  async function baixar() {
    const inicio = lerCampoData(de);
    const fim = lerCampoData(ate);
    if (!inicio || !fim) return avisar('Use datas no formato DD/MM/AAAA');
    if (fim < inicio) return avisar('A data final precisa ser igual ou depois da inicial');
    setBaixando(true);
    setFeito(null);
    try {
      // O navegador tira o BOM ao ler o texto; sem ele o Excel não reconhece UTF-8
      // e "Salário" vira "SalÃ¡rio". Recoloca antes de salvar o arquivo.
      const recebido = await apiTexto(`/transacoes/exportar?inicio=${iso(inicio)}&fim=${iso(fim)}`);
      const csv = recebido.startsWith('﻿') ? recebido : `﻿${recebido}`;
      const quantidade = Math.max(0, csv.trim().split(/\r\n/).length - 1);
      const nome = `lancamentos_${iso(inicio)}_a_${iso(fim)}.csv`;
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = nome;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        await Share.share({ title: nome, message: csv });
      }
      setFeito({ quantidade, nome });
    } catch (e) {
      avisar(e.message);
    } finally {
      setBaixando(false);
    }
  }

  return (
    <Pagina>
      <Cabecalho titulo="Baixar lançamentos" subtitulo={`Escolha o período e baixe tudo da conta ${conta?.nome ?? ''} em uma planilha.`} />

      <Surgir>
        <View className="gap-5 rounded-3xl border border-borda bg-cartao p-5">
          <View className="gap-2">
            <Text className="text-xs font-semibold text-tinta-2">Atalhos</Text>
            <View className="flex-row flex-wrap gap-2">
              {atalhos().map((a) => {
                const ativo = campo(a.de) === de && campo(a.ate) === ate;
                return (
                  <Pressable
                    key={a.rotulo}
                    onPress={() => { setDe(campo(a.de)); setAte(campo(a.ate)); }}
                    className={`rounded-full border px-3.5 py-1.5 ${ativo ? 'border-marca bg-marca-claro' : 'border-borda bg-cartao active:bg-fundo'}`}
                  >
                    <Text className={`text-sm ${ativo ? 'font-semibold text-marca-texto' : 'text-tinta-2'}`}>{a.rotulo}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View className="flex-row flex-wrap gap-3">
            <Campo className="min-w-[160px] flex-1" rotulo="De" value={de} onChangeText={setDe} placeholder="DD/MM/AAAA" maxLength={10} keyboardType="numbers-and-punctuation" />
            <Campo className="min-w-[160px] flex-1" rotulo="Até" value={ate} onChangeText={setAte} placeholder="DD/MM/AAAA" maxLength={10} keyboardType="numbers-and-punctuation" onSubmitEditing={baixar} />
          </View>

          <Botao titulo={baixando ? 'Preparando…' : 'Baixar planilha (CSV)'} icone="download" onPress={baixar} disabled={baixando} className="self-start" />

          {feito ? (
            <View className="flex-row items-center gap-2 rounded-2xl bg-entrada-fundo px-4 py-3">
              <Icone nome="check-circle" tamanho={16} cor="entrada" />
              <Text className="flex-1 text-sm text-entrada-texto">
                {feito.quantidade} lançamento{feito.quantidade === 1 ? '' : 's'} em {feito.nome}
              </Text>
            </View>
          ) : null}
        </View>
      </Surgir>

      <View className="flex-row gap-2 px-1">
        <Icone nome="info" tamanho={14} cor="mudo" />
        <Text className="flex-1 text-xs leading-5 text-tinta-mudo">
          A planilha tem: {COLUNAS} Abre direto no Excel e no Google Planilhas. As duas datas entram no período.
        </Text>
      </View>
    </Pagina>
  );
}
