import { MutableRefObject, ReactElement, ReactNode, useEffect, useRef } from 'react';
import {
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing, type } from '@/constants/theme';
import { TipTarget } from './screen-tips';
import { KeyboardSafeScrollView, ScreenFooter } from './ui';

// Les onglets de MMG et le glissement entre eux (Patrick, 26/12/2026 : « il
// faudra permettre le swipe pour naviguer entre les écrans, le retour en
// arrière etc »). Le retour en arrière existe déjà : la pile native rend
// l'écran d'avant d'un glissement depuis le bord. Ce fichier apporte l'autre
// geste, entre des écrans de même niveau : la barre d'onglets de la fiche,
// partagée, et un écran à pages où glisser d'une page à l'autre revient à
// toucher l'onglet. Pas de librairie en plus : une liste horizontale qui
// s'arrête page par page, ce que les deux plateformes savent faire.

export interface TabDef<K extends string = string> {
  key: K;
  label: string;
  Icon: (props: { color: string }) => ReactElement;
}

/**
 * La barre d'onglets, celle de la fiche projet : une icône et un libellé par
 * onglet, le courant à l'accent. Le lecteur d'écran l'entend comme une barre
 * d'onglets, avec l'onglet sélectionné.
 */
export function TabBar<K extends string>({
  tabs,
  activeKey,
  onSelect,
}: {
  tabs: readonly TabDef<K>[];
  activeKey: K;
  onSelect: (key: K) => void;
}) {
  return (
    <View accessibilityRole="tablist" style={styles.tabs}>
      {tabs.map(({ key, label, Icon }) => {
        const active = key === activeKey;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(key)}
            style={styles.tab}>
            <Icon color={active ? colors.accent : colors.textSecondary} />
            <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Un écran à pages : une page par onglet, côte à côte, la barre d'onglets en
 * pied. Glisser latéralement change de page, et l'onglet suit ; toucher un
 * onglet fait glisser jusqu'à sa page, sans animation quand le téléphone
 * demande moins de mouvement. Chaque page défile verticalement pour son
 * compte, avec la même surface que `Screen` (toucher ailleurs termine la
 * saisie). Les pages hors écran sont effacées pour le lecteur d'écran, qui
 * change de page par la barre.
 */
export function PagedScreen<K extends string>({
  tabs,
  activeKey,
  onChange,
  pages,
  firstPageScrollRef,
}: {
  tabs: readonly TabDef<K>[];
  activeKey: K;
  onChange: (key: K) => void;
  /** Une page par onglet, dans le même ordre. */
  pages: readonly ReactNode[];
  /** Pour ramener la première page en haut avant d'en présenter les boutons. */
  firstPageScrollRef?: MutableRefObject<ScrollView | null>;
}) {
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const pagerRef = useRef<ScrollView>(null);
  const mounted = useRef(false);
  const index = Math.max(
    0,
    tabs.findIndex((tab) => tab.key === activeKey)
  );

  // L'onglet mène à sa page. Au premier rendu, sans animation : l'écran
  // s'ouvre directement sur la bonne page.
  useEffect(() => {
    const animated = mounted.current && !reduceMotion;
    mounted.current = true;
    pagerRef.current?.scrollTo({ x: index * width, y: 0, animated });
  }, [index, width, reduceMotion]);

  // La page où le glissement s'est arrêté devient l'onglet courant.
  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const landed = Math.round(event.nativeEvent.contentOffset.x / width);
    const tab = tabs[Math.min(tabs.length - 1, Math.max(0, landed))];
    if (tab && tab.key !== activeKey) onChange(tab.key);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          bounces={false}
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentOffset={{ x: index * width, y: 0 }}
          onMomentumScrollEnd={settle}
          style={styles.flex}>
          {pages.map((page, i) => (
            <View
              key={tabs[i]?.key ?? String(i)}
              accessibilityElementsHidden={i !== index}
              importantForAccessibility={i === index ? 'auto' : 'no-hide-descendants'}
              style={{ width }}>
              <KeyboardSafeScrollView
                scrollRef={i === 0 ? firstPageScrollRef : undefined}
                style={styles.flex}
                contentContainerStyle={styles.pageContent}
                contentInsetAdjustmentBehavior="automatic"
                automaticallyAdjustKeyboardInsets={process.env.EXPO_OS === 'ios'}
                keyboardDismissMode={process.env.EXPO_OS === 'ios' ? 'interactive' : 'on-drag'}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}>
                {page}
              </KeyboardSafeScrollView>
            </View>
          ))}
        </ScrollView>
        <ScreenFooter>
          <TipTarget tip="tabs">
            <TabBar tabs={tabs} activeKey={activeKey} onSelect={onChange} />
          </TipTarget>
        </ScreenFooter>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  pageContent: { padding: spacing.screen, paddingBottom: 40 },
  tabs: { flexDirection: 'row' },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', gap: 4 },
  tabLabel: { ...type.caption, color: colors.textSecondary },
  tabLabelActive: { color: colors.accent },
});
