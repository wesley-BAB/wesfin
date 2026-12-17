import { router, usePathname } from 'expo-router';
import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../contexto/AppContexto';
import { temNotificacoes } from '../lib/notificacoes';
import { Marca, NomeMarca } from './Marca';
import { Icone } from './ui';

export const MENU = [
  { rota: '/', titulo: 'Início', icone: 'home' },
  { rota: '/painel', titulo: 'Registros', icone: 'mci:swap-vertical' },
  { rota: '/importar', titulo: 'Importar e ler', icone: 'upload' },
  { rota: '/previsao', titulo: 'Previsão e alertas', icone: 'compass' },
  { rota: '/aprendizado', titulo: 'O que a WESIA aprendeu', icone: 'book-open' },
  { rota: '/graficos', titulo: 'Gráficos', icone: 'bar-chart-2' },
  { rota: '/fixas', titulo: 'Contas mensais', icone: 'repeat' },
  { rota: '/cartoes', titulo: 'Cartões', icone: 'credit-card' },
  { rota: '/metas', titulo: 'Metas', icone: 'target' },
  { rota: '/cambio', titulo: 'Câmbio', icone: 'dollar-sign' },
  { rota: '/categorias', titulo: 'Minhas categorias', icone: 'tag' },
  { rota: '/compartilhar', titulo: 'Compartilhar conta', icone: 'users', plus: true },
  { rota: '/historico', titulo: 'Histórico', icone: 'clock' },
  { rota: '/exportar', titulo: 'Baixar lançamentos', icone: 'download' },
  { rota: '/assinatura', titulo: 'Minha assinatura', icone: 'star' },
];

// Faixa do plano no menu: no grátis, convite para o Plus com os comandos que restam.
function FaixaPlano({ plano, aoTocar }) {
  if (plano?.plus) {
    return (
      <Pressable onPress={aoTocar} className="mx-1 flex-row items-center gap-2 rounded-2xl bg-marca-claro px-3 py-2.5 active:opacity-80">
        <Icone nome="star" tamanho={15} cor="marcaTexto" />
        <Text className="flex-1 text-sm font-semibold text-marca-texto">WESIA Plus ativo</Text>
        <Icone nome="chevron-right" tamanho={15} cor="marcaTexto" />
      </Pressable>
    );
  }
  const restam = plano?.uso ? Math.max(0, plano.uso.limite - plano.uso.usados) : null;
  return (
    <Pressable onPress={aoTocar} className="mx-1 gap-0.5 rounded-2xl bg-marca px-3.5 py-3 active:bg-marca-escuro">
      <View className="flex-row items-center gap-2">
        <Icone nome="zap" tamanho={15} cor="#ffffff" />
        <Text className="flex-1 text-sm font-bold text-white">Seja WESIA Plus</Text>
      </View>
      <Text className="text-xs font-semibold text-white/90">A partir de R$ 9,99/mês no anual</Text>
      <Text className="text-xs text-white/85">
        {restam === null ? 'WESIA ilimitada e conta compartilhada.' : `Restam ${restam} de ${plano.uso.limite} comandos da WESIA este mês. No Plus é ilimitado.`}
      </Text>
    </Pressable>
  );
}


// Foto do Google; se não houver (ou não carregar), a inicial do nome.
export function Avatar({ usuario, tamanho = 30 }) {
  const [falhou, setFalhou] = useState(false);
  const estilo = { width: tamanho, height: tamanho, borderRadius: tamanho / 2 };
  if (usuario?.foto_url && !falhou) {
    return <Image source={{ uri: usuario.foto_url }} style={estilo} referrerPolicy="no-referrer" onError={() => setFalhou(true)} />;
  }
  return (
    <View className="items-center justify-center bg-marca-claro" style={estilo}>
      <Text className="font-bold text-marca-texto" style={{ fontSize: tamanho * 0.42 }}>
        {(usuario?.nome || usuario?.email || '?').charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

// Barra do topo das telas internas: logo e um botão que abre o menu suspenso.
export function Topo() {
  const { usuario } = useApp();
  const [aberto, setAberto] = useState(false);
  const caminho = usePathname();
  const atual = MENU.find((m) => m.rota === caminho);
  const insets = useSafeAreaInsets();

  return (
    <View className="z-10 flex-row items-center gap-3 border-b border-borda bg-cartao px-4 pb-3" style={{ paddingTop: insets.top + 12 }}>
      <Pressable onPress={() => router.push('/')} className="flex-row items-center gap-2">
        <Marca altura={26} />
        <NomeMarca tamanho={15} />
      </Pressable>
      {atual ? <Text className="text-sm font-medium text-tinta-mudo">/ {atual.titulo}</Text> : null}

      <Pressable
        onPress={() => setAberto(true)}
        accessibilityLabel="Abrir menu"
        className="ml-auto flex-row items-center gap-2 rounded-full border border-borda bg-cartao py-1 pl-1 pr-3 active:bg-fundo"
      >
        <Avatar usuario={usuario} />
        <Icone nome="menu" />
      </Pressable>

      <MenuSuspenso aberto={aberto} aoFechar={() => setAberto(false)} lado="direita" />
    </View>
  );
}

function Chave({ icone, titulo, ligado, onPress, borda = true }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: ligado }}
      className={`flex-row items-center gap-3 rounded-2xl px-3 py-3 active:bg-fundo ${borda ? 'border-t border-borda' : ''}`}
    >
      <Icone nome={icone} tamanho={17} />
      <Text className="flex-1 text-[15px] text-tinta">{titulo}</Text>
      <View className={`h-6 w-11 justify-center rounded-full px-0.5 ${ligado ? 'items-end bg-marca' : 'items-start bg-tinta/20'}`}>
        <View className="h-5 w-5 rounded-full bg-white shadow-sm" />
      </View>
    </Pressable>
  );
}

// Computador: barra lateral fixa com marca, contas, navegação, plano, tema e usuário.
export function BarraLateral() {
  const { usuario, contas, conta, trocarConta, sair, tema, setTema, plano, plus } = useApp();
  const caminho = usePathname();
  const escuro = tema === 'escuro';

  return (
    <View className="w-[264px] border-r border-borda bg-cartao">
      <Pressable onPress={() => router.push('/')} className="flex-row items-center gap-2.5 px-6 pb-5 pt-6">
        <Marca altura={30} />
        <NomeMarca tamanho={17} />
      </Pressable>

      <ScrollView className="flex-1" contentContainerClassName="gap-1 px-3 pb-4">
        {contas.length > 1 ? (
          <View className="mb-2 gap-1.5 rounded-2xl bg-fundo p-3">
            <Text className="text-[11px] font-semibold uppercase tracking-wider text-tinta-mudo">Conta</Text>
            <View className="flex-row flex-wrap gap-1.5">
              {contas.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => trocarConta(c.id)}
                  className={`rounded-full border px-3 py-1 ${c.id === conta?.id ? 'border-marca bg-marca-claro' : 'border-borda bg-cartao'}`}
                >
                  <Text className={`text-xs ${c.id === conta?.id ? 'font-semibold text-marca-texto' : 'text-tinta-2'}`}>{c.nome}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {MENU.map((m) => {
          const ativo = m.rota === caminho;
          return (
            <Pressable
              key={m.rota}
              onPress={() => router.push(m.rota)}
              className={`flex-row items-center gap-3 rounded-xl px-3 py-2.5 ${ativo ? 'bg-marca-claro' : 'hover:bg-fundo active:bg-fundo'}`}
            >
              <Icone nome={m.icone} tamanho={17} cor={ativo ? 'marcaTexto' : 'tinta2'} />
              <Text className={`flex-1 text-[14.5px] ${ativo ? 'font-semibold text-marca-texto' : 'text-tinta'}`}>{m.titulo}</Text>
              {m.plus && !plus ? <Text className="rounded-full bg-marca-claro px-2 py-0.5 text-[10px] font-bold text-marca-texto">PLUS</Text> : null}
            </Pressable>
          );
        })}

        <View className="mt-3">
          <FaixaPlano plano={plano} aoTocar={() => router.push('/assinatura')} />
        </View>
      </ScrollView>

      <View className="gap-1 border-t border-borda p-3">
        <Chave icone={escuro ? 'moon' : 'sun'} titulo="Modo escuro" ligado={escuro} onPress={() => setTema(escuro ? 'claro' : 'escuro')} borda={false} />
        <View className="flex-row items-center gap-3 rounded-2xl px-3 py-2">
          <Avatar usuario={usuario} tamanho={34} />
          <View className="min-w-0 flex-1">
            <Text className="text-sm font-semibold text-tinta" numberOfLines={1}>{usuario?.nome}</Text>
            <Text className="text-xs text-tinta-mudo" numberOfLines={1}>{usuario?.email}</Text>
          </View>
          <Pressable onPress={sair} accessibilityLabel="Sair" className="h-9 w-9 items-center justify-center rounded-full hover:bg-saida-fundo active:bg-saida-fundo">
            <Icone nome="log-out" tamanho={16} cor="saida" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

// Menu suspenso: usuário, troca de conta, navegação e sair.
export function MenuSuspenso({ aberto, aoFechar, lado = 'direita' }) {
  const { usuario, contas, conta, trocarConta, sair, tema, setTema, lembretes, setLembretes, plano, plus } = useApp();
  const caminho = usePathname();
  const insets = useSafeAreaInsets();
  const escuro = tema === 'escuro';

  const ir = (rota) => {
    aoFechar();
    router.push(rota);
  };

  return (
    <Modal visible={aberto} transparent animationType="fade" onRequestClose={aoFechar}>
      <Pressable className="flex-1 bg-black/20" onPress={aoFechar}>
        <Pressable
          onPress={() => {}}
          style={{ top: insets.top + 56 }}
          className={`absolute ${lado === 'esquerda' ? 'left-3' : 'right-3'} w-[300px] max-w-[92%] gap-1 rounded-3xl border border-borda bg-cartao p-2 shadow-xl`}
        >
          <View className="flex-row items-center gap-3 px-3 py-3">
            <Avatar usuario={usuario} tamanho={38} />
            <View className="flex-1">
              <Text className="font-semibold text-tinta" numberOfLines={1}>{usuario?.nome}</Text>
              <Text className="text-xs text-tinta-2" numberOfLines={1}>{usuario?.email}</Text>
            </View>
          </View>

          <FaixaPlano plano={plano} aoTocar={() => ir('/assinatura')} />

          {contas.length > 1 ? (
            <View className="gap-1.5 border-t border-borda px-3 py-3">
              <Text className="text-[11px] font-semibold uppercase tracking-wider text-tinta-mudo">Conta</Text>
              <View className="flex-row flex-wrap gap-1.5">
                {contas.map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => trocarConta(c.id)}
                    className={`rounded-full border px-3 py-1.5 ${c.id === conta?.id ? 'border-marca bg-marca-claro' : 'border-borda'}`}
                  >
                    <Text className={`text-xs ${c.id === conta?.id ? 'font-semibold text-marca-texto' : 'text-tinta-2'}`}>
                      {c.nome}{c.papel === 'dono' ? '' : ' · compartilhada'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <View className="border-t border-borda py-1">
            {MENU.map((m) => {
              const ativo = m.rota === caminho;
              return (
                <Pressable
                  key={m.rota}
                  onPress={() => ir(m.rota)}
                  className={`flex-row items-center gap-3 rounded-2xl px-3 py-2.5 ${ativo ? 'bg-marca-claro' : 'active:bg-fundo'}`}
                >
                  <Icone nome={m.icone} tamanho={17} cor={ativo ? 'marcaTexto' : 'tinta2'} />
                  <Text className={`flex-1 text-[15px] ${ativo ? 'font-semibold text-marca-texto' : 'text-tinta'}`}>{m.titulo}</Text>
                  {m.plus && !plus ? <Text className="rounded-full bg-marca-claro px-2 py-0.5 text-[10px] font-bold text-marca-texto">PLUS</Text> : null}
                </Pressable>
              );
            })}
          </View>

          <Chave icone={escuro ? 'moon' : 'sun'} titulo="Modo escuro" ligado={escuro} onPress={() => setTema(escuro ? 'claro' : 'escuro')} />
          {temNotificacoes ? (
            <Chave icone="bell" titulo="Avisar contas a vencer" ligado={lembretes} onPress={() => setLembretes(!lembretes)} />
          ) : null}

          <Pressable
            onPress={() => { aoFechar(); sair(); }}
            className="flex-row items-center gap-3 rounded-2xl border-t border-borda px-3 py-3 active:bg-saida-fundo"
          >
            <Icone nome="log-out" tamanho={17} cor="saida" />
            <Text className="text-[15px] text-saida-texto">Sair</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
