import { MutableRefObject, ReactElement, ReactNode, useContext, useEffect, useRef, useState } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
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
import { BarMenuContext } from '@/lib/bar-menu';
import { refreshEverything } from '@/lib/pull-refresh';
import { MenuModal } from './menu-modal';
import { TipTarget } from './screen-tips';
import { MenuIcon } from './tab-icons';
import { FOOT_ROOM, FootCompactContext, KeyboardSafeScrollView, ScreenFooter, takePinnedHeader } from './ui';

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
  menu,
}: {
  tabs: readonly TabDef<K>[];
  activeKey: K;
  onSelect: (key: K) => void;
  /** Le menu, en dernier dans la barre, sous le pouce (Patrick, 29/12/2026) : un bouton, pas un onglet. */
  menu?: { currentGoalId?: string; here?: string };
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // La pastille de l'onglet ouvert glisse jusqu'au nouvel onglet : on navigue, on n'appuie
  // pas sur un bouton (Patrick, 28/12/2026). Sans mouvement si le téléphone en demande moins.
  const [width, setWidth] = useState(0);
  const index = Math.max(0, tabs.findIndex((tab) => tab.key === activeKey));
  const tabWidth = width / tabs.length;
  const x = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (tabWidth === 0) return;
    // La première fois, la pastille est posée à sa place : elle ne glisse que d'un onglet à l'autre.
    if (placed.current) {
      x.value = withSpring(index * tabWidth, { damping: 22, stiffness: 240, mass: 0.9 });
    } else {
      placed.current = true;
      x.value = index * tabWidth;
    }
  }, [index, tabWidth, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  // Resserrée, la barre ne garde que ses icônes : les noms s'effacent et rendent leur hauteur.
  const compact = useContext(FootCompactContext);
  const name = useAnimatedStyle(() => {
    const c = compact ? compact.value : 0;
    return { opacity: 1 - c, height: 18 * (1 - c), marginTop: 4 * (1 - c) };
  });

  return (
    <View style={styles.bar}>
    <View
      accessibilityRole="tablist"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={styles.tabs}>
      {width > 0 ? (
        <Animated.View pointerEvents="none" style={[styles.tabPill, { width: tabWidth }, pill]} />
      ) : null}
      {tabs.map(({ key, label, Icon }) => {
        const active = key === activeKey;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(key)}
            style={styles.tab}>
            <Icon color={active ? colors.accent : colors.textSecondary} />
            <Animated.Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.1}
              style={[styles.tabLabel, active && styles.tabLabelActive, name]}>
              {label}
            </Animated.Text>
          </Pressable>
        );
      })}
    </View>
      {/* À part des onglets (Patrick, 29/12/2026) : un trait, un rond, pas de nom. On ne
          s'attend pas à y arriver en glissant, puisque ce n'est pas une page. */}
      {menu ? <View style={styles.menuRule} /> : null}
      {menu ? (
        <TipTarget tip="menu" style={styles.menuSlot}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ouvrir le menu"
            onPress={() => setMenuOpen(true)}
            style={styles.menuTab}>
            <MenuIcon color={colors.text} />
          </Pressable>
        </TipTarget>
      ) : null}
      {menu ? (
        <MenuModal
          visible={menuOpen}
          onClose={() => setMenuOpen(false)}
          onReopen={() => setMenuOpen(true)}
          currentGoalId={menu.currentGoalId}
          here={menu.here}
        />
      ) : null}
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
  menuHere,
}: {
  /** Où l'on est, pour le menu de la barre, quand la page a son propre nom. */
  menuHere?: string;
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
  const compact = useSharedValue(0);
  // Chaque page a son propre défilement : en changeant de page, la barre reprend sa taille.
  useEffect(() => {
    compact.value = withTiming(0, { duration: 180 });
  }, [activeKey, compact]);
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
      <BarMenuContext.Provider value>
      <FootCompactContext.Provider value={compact}>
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
                onPullRefresh={refreshEverything}
                style={styles.flex}
                contentContainerStyle={styles.pageContent}
                contentInsetAdjustmentBehavior="automatic"
                automaticallyAdjustKeyboardInsets={process.env.EXPO_OS === 'ios'}
                keyboardDismissMode={process.env.EXPO_OS === 'ios' ? 'interactive' : 'on-drag'}
                keyboardShouldPersistTaps="handled"
                pinnedHeader={takePinnedHeader(page)[0]}
                showsVerticalScrollIndicator={false}>
                {takePinnedHeader(page)[1]}
              </KeyboardSafeScrollView>
            </View>
          ))}
        </ScrollView>
        <View pointerEvents="box-none" style={styles.foot}>
          <ScreenFooter floating>
            <TipTarget tip="tabs">
              <TabBar tabs={tabs} activeKey={activeKey} onSelect={onChange} menu={{ here: menuHere }} />
            </TipTarget>
          </ScreenFooter>
        </View>
      </KeyboardAvoidingView>
      </FootCompactContext.Provider>
      </BarMenuContext.Provider>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  pageContent: { padding: spacing.screen, paddingBottom: FOOT_ROOM },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bar: { flexDirection: 'row', alignItems: 'center' },
  tabs: { flex: 1, flexDirection: 'row' },
  menuRule: { width: 1, height: 28, backgroundColor: colors.border, marginHorizontal: 8 },
  menuSlot: { paddingRight: 4 },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 24 },
  tabPill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: 24,
    backgroundColor: 'rgba(30, 22, 16, 0.06)',
  },
  menuTab: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(30, 22, 16, 0.06)',
  },
  tabLabel: { ...type.caption, color: colors.textSecondary },
  tabLabelActive: { color: colors.accent },
});
