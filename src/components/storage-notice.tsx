import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppDialog } from '@/components/app-dialog';
import { Button } from '@/components/ui';
import { colors, radius, type } from '@/constants/theme';
import { retryWrite, useStorageHealth } from '@/lib/safe-storage';
import type { ReadProblem } from '@/lib/safe-storage';
import { reopenStore } from '@/lib/store';

// Ce que la personne voit quand son téléphone refuse de lire ou d'écrire ses données
// (cf. safe-storage.ts). Avant, elle ne voyait rien : un écran vide, ou un « C'est noté »
// qui n'avait rien noté.

const READ_TEXT: Record<ReadProblem, { title: string; body: string }> = {
  refused: {
    title: "MMG n'arrive pas à lire tes données",
    body: "Ton téléphone ne les a pas rendues. Rien n'est effacé. Ferme complètement MMG, puis rouvre-la. Si ça continue, redémarre ton téléphone.",
  },
  unreadable: {
    title: "MMG n'arrive plus à relire tes données",
    body: "Elles sont abîmées sur ce téléphone, et il n'y a pas de copie. Elles restent gardées à part, rien n'est effacé. Tu peux repartir maintenant, puis reprendre un fichier de sauvegarde depuis le menu si tu en as un.",
  },
};

/** L'autre chemin, toujours confirmé : un seul toucher ne remplace pas des données. */
const OTHER_WAY = {
  refused: {
    from: 'copy',
    label: 'Reprendre ma dernière ouverture',
    title: 'Reprendre ta dernière ouverture ?',
    message:
      "Tu retrouves tes projets comme ils étaient la dernière fois que MMG s'est ouverte normalement. Ce que tu as noté depuis peut manquer. Essaie d'abord de redémarrer ton téléphone.",
    confirm: 'Reprendre',
  },
  unreadable: {
    from: 'fresh',
    label: 'Repartir sans ces données',
    title: 'Repartir de zéro ?',
    message:
      'MMG s’ouvre vide, comme au premier jour. Avec un fichier de sauvegarde, tu retrouves tes projets depuis le menu.',
    confirm: 'Repartir',
  },
} as const;

/** À la place de l'app, tant que les données n'ont pas pu être relues. */
export function StorageProblemScreen({ problem }: { problem: ReadProblem }) {
  const insets = useSafeAreaInsets();
  const copyAvailable = useStorageHealth((state) => state.copyAvailable);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const other = OTHER_WAY[problem];
  const reopen = async (from?: 'copy' | 'fresh') => {
    setAsking(false);
    setFailed(false);
    setBusy(true);
    // Un succès retire cet écran ; sinon on le dit, un bouton muet ferait croire à une panne.
    await reopenStore(from).catch(() => {});
    setBusy(false);
    setFailed(true);
  };
  // Le téléphone vient d'être déverrouillé : la lecture passe peut-être, sans rien demander.
  useEffect(() => {
    if (problem !== 'refused') return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reopenStore();
    });
    return () => subscription.remove();
  }, [problem]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom + 20 }]}>
      <View style={styles.copy} accessibilityLiveRegion="polite">
        <Text style={styles.title}>{READ_TEXT[problem].title}</Text>
        <Text style={styles.body}>{READ_TEXT[problem].body}</Text>
        {failed && !busy ? (
          <Text style={styles.failed}>Ça n&apos;a pas marché cette fois.</Text>
        ) : null}
        {busy ? <ActivityIndicator color={colors.accent} style={styles.busy} /> : null}
      </View>
      <Button label="Réessayer" onPress={() => void reopen()} disabled={busy} />
      {problem === 'unreadable' || copyAvailable ? (
        <Button
          label={other.label}
          variant="secondary"
          onPress={() => setAsking(true)}
          disabled={busy}
          style={styles.second}
        />
      ) : null}
      <AppDialog
        visible={asking}
        title={other.title}
        message={other.message}
        confirmLabel={other.confirm}
        cancelLabel="Annuler"
        onConfirm={() => void reopen(other.from)}
        onClose={() => setAsking(false)}
      />
    </View>
  );
}

/**
 * Posé sur l'app, sans fenêtre : iPhone n'en ouvre pas une par-dessus « C'est noté ». Il
 * reste là jusqu'à ce qu'un enregistrement passe.
 */
export function StorageNotices() {
  const insets = useSafeAreaInsets();
  const writeFailing = useStorageHealth((state) => state.writeFailing);
  const usedCopy = useStorageHealth((state) => state.usedCopy);
  return (
    <>
      {writeFailing ? (
        <View
          accessibilityLiveRegion="assertive"
          style={[styles.strip, { top: insets.top + 8 }]}>
          <View style={styles.stripCopy}>
            <Text style={styles.stripTitle}>Tes derniers changements ne sont pas enregistrés</Text>
            <Text style={styles.stripBody}>
              Libère un peu de place sur ton téléphone, puis réessaie.
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => void retryWrite()}
            style={({ pressed }) => pressed && styles.pressed}>
            <Text style={styles.stripAction}>Réessayer</Text>
          </Pressable>
        </View>
      ) : null}
      <AppDialog
        visible={usedCopy}
        title="Vérifie tes derniers versements"
        message="MMG n'a pas pu relire tes dernières données. Tu retrouves celles de ta dernière ouverture : ce que tu avais noté depuis peut manquer."
        onClose={() => useStorageHealth.setState({ usedCopy: false })}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 24 },
  copy: { flex: 1, justifyContent: 'center' },
  title: { ...type.question, color: colors.text, marginBottom: 12 },
  body: { ...type.body, color: colors.textSecondary },
  failed: { ...type.bodyStrong, color: colors.text, marginTop: 16 },
  busy: { marginTop: 20, alignSelf: 'flex-start' },
  second: { marginTop: 10 },
  // Le fond est requis par l'ombre d'Android.
  strip: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.cardSoft,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: radius.field,
    padding: 13,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  stripCopy: { flex: 1 },
  stripTitle: { ...type.bodyStrong, color: colors.text },
  stripBody: { ...type.label, color: colors.textSecondary, marginTop: 2 },
  stripAction: { ...type.bodyStrong, color: colors.accent },
  pressed: { opacity: 0.6 },
});
