import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountPasswordForm } from '@/components/account-password-form';
import { OpeningSettings } from '@/components/opening-settings';
import { AppDialog } from '@/components/app-dialog';
import { AppHeader } from '@/components/app-header';
import { RadioOption } from '@/components/radio-option';
import { ProfileSettings } from '@/components/profile-settings';
import { Button, Card, Eyebrow, Screen } from '@/components/ui';
import { colors, type } from '@/constants/theme';
import { AccountError } from '@/lib/account-client';
import { LINK_FAILURE, SYNC_TEXT, describeGoals } from '@/lib/account-copy';
import {
  leaveAccount,
  eraseAccount,
  settleChoice,
  syncAccount,
  useAccountSync,
} from '@/lib/account-sync';
import { hapticDestructive } from '@/lib/haptics';
import { noticeDate } from '@/lib/notices';
import { useStore } from '@/lib/store';

// Le compte facultatif (Patrick, 28/12/2026) : garder ses projets ailleurs que sur ce
// téléphone. Qui n'en veut pas ne le rencontre que dans le menu, et l'app reste la même.

type Asking = 'account' | 'phone' | 'disconnect' | 'erase' | null;

const QUESTIONS = {
  account: {
    title: 'Reprendre les projets du compte ?',
    message:
      'Les projets de ce téléphone seront remplacés par ceux de ton compte. Cette action est définitive.',
    confirm: 'Remplacer',
    danger: true,
  },
  phone: {
    title: 'Garder ceux du téléphone ?',
    message:
      'Les projets gardés dans ton compte seront remplacés par ceux de ce téléphone. Cette action est définitive.',
    confirm: 'Remplacer',
    danger: true,
  },
  disconnect: {
    title: 'Te déconnecter ?',
    message:
      'Tes projets ne seront plus visibles sur ce téléphone. Ils restent dans ton compte : reconnecte-toi avec la même adresse pour les retrouver.',
    confirm: 'Me déconnecter',
    danger: false,
  },
  erase: {
    title: 'Supprimer ton compte ?',
    message:
      'Ton adresse et la copie de tes projets sont effacées de notre serveur, définitivement. Tes projets restent sur ce téléphone.',
    confirm: 'Supprimer',
    danger: true,
  },
} as const;

export default function AccountScreen() {
  const router = useRouter();
  const account = useStore((s) => s.account);
  const goals = useStore((s) => s.goals);
  const hasBudget = useStore((s) => Boolean(s.budget));
  const hasCountry = useStore((s) => Boolean(s.country));
  const status = useAccountSync((s) => s.status);
  const choice = useAccountSync((s) => s.choice);
  const [picked, setPicked] = useState<'account' | 'phone' | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Ce qui vient d'être fait, dit une fois : sans cela, la page change sans un mot. */
  const [done, setDone] = useState<string | null>(null);
  /** Le dernier changement n'a pas pu partir : se déconnecter le perdrait. */
  const [unsaved, setUnsaved] = useState(false);

  const confirm = async () => {
    if (!asking) return;
    setBusy(true);
    setError(null);
    let keepOpen = false;
    try {
      if (asking === 'disconnect') {
        // `unsaved` : rien n'a été vidé, la question revient avec l'avertissement.
        if ((await leaveAccount(unsaved)) === 'unsaved') {
          // La question reste ouverte, avec l'avertissement et « quand même ».
          keepOpen = true;
          setUnsaved(true);
          return;
        }
        // Rien ne doit rester sous la page de connexion.
        if (router.canDismiss()) router.dismissAll();
        router.replace('/');
        return;
      } else if (asking === 'erase') await eraseAccount();
      else if ((await settleChoice(asking)) === 'changed') {
        setPicked(null);
        setError('Ton compte vient de changer. Regarde à nouveau avant de choisir.');
        return;
      }
      if (QUESTIONS[asking].danger) hapticDestructive();
      setPicked(null);
      if (asking === 'erase') {
        setDone('Ton compte est supprimé. Tes projets sont toujours sur ce téléphone.');
      }
      // Les projets viennent d'être remplacés : rien ne doit rester dessous, ni l'accueil,
      // ni un formulaire commencé avec les anciens.
      if (asking === 'account') {
        if (router.canDismiss()) router.dismissAll();
        router.replace('/');
      }
    } catch (cause) {
      const kind = cause instanceof AccountError ? cause.kind : 'other';
      setError(LINK_FAILURE[kind]);
    } finally {
      setBusy(false);
      if (!keepOpen) setAsking(null);
    }
  };

  if (!account) {
    return (
      <Screen>
        <AppHeader showBack />
        {/* Sans compte, les réglages d'abord, l'invitation au compte ensuite. */}
        {hasCountry ? <ProfileSettings /> : null}
        <Card>
          <Eyebrow>{hasCountry ? 'Facultatif' : 'Mon compte'}</Eyebrow>
          {done ? (
            <Text accessibilityLiveRegion="polite" style={styles.done}>
              {done}
            </Text>
          ) : null}
          <Text style={styles.title}>
            {hasCountry ? 'Garde tes projets, même sans ce téléphone' : 'Retrouve tes projets'}
          </Text>
          <Text style={styles.body}>
            {hasCountry
              ? 'Avec un compte, MMG garde une copie de tes projets à chaque changement. Téléphone perdu, cassé ou changé : tu te connectes, et tout revient.'
              : 'Entre l’adresse et le mot de passe de ton compte : tes projets reviennent sur ce téléphone.'}
          </Text>
          <View style={styles.form}>
            <AccountPasswordForm />
          </View>
        </Card>
        {hasCountry ? (
          <Card>
            <Text style={styles.body}>
              Sans compte, MMG marche exactement pareil : tes projets restent seulement sur ce
              téléphone.
            </Text>
            <LegalLink onPress={() => router.push('/legal')} />
          </Card>
        ) : null}
      </Screen>
    );
  }

  const shown = status === 'idle' ? (account.saved ? 'saved' : 'saving') : status;
  return (
    <Screen>
      <AppHeader showBack />
      <ProfileSettings />
      <Card>
        <Eyebrow>Mon compte</Eyebrow>
        <Text accessibilityLiveRegion="polite" style={styles.title}>
          {SYNC_TEXT[shown].title}
        </Text>
        <Text style={styles.body}>{SYNC_TEXT[shown].body}</Text>
        {error ? (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {error}
          </Text>
        ) : null}

        {shown === 'choice' && choice ? (
          <View style={styles.choices}>
            <View accessibilityRole="radiogroup" style={styles.options}>
              <RadioOption
                title="Ceux de mon compte"
                body={`${describeGoals(choice.backup.data.goals, Boolean(choice.backup.data.budget))} ${savedLine(choice.updatedAt)}`}
                checked={picked === 'account'}
                onPress={() => setPicked('account')}
              />
              <RadioOption
                title="Ceux de ce téléphone"
                body={describeGoals(goals, hasBudget)}
                checked={picked === 'phone'}
                onPress={() => setPicked('phone')}
              />
            </View>
            <Button
              label="Garder ces projets"
              disabled={!picked}
              onPress={() => setAsking(picked)}
              style={styles.button}
            />
            <Text style={styles.note}>
              Tu hésites ? Crée d&apos;abord un fichier avec les projets de ce téléphone : Menu, Mes
              données, Sauvegarder mes données.
            </Text>
          </View>
        ) : null}

        {shown === 'expired' ? (
          <View style={styles.form}>
            <AccountPasswordForm knownEmail={account.email} />
          </View>
        ) : null}

        {shown === 'failed' || shown === 'waiting' ? (
          <Button
            variant="secondary"
            label="Réessayer"
            onPress={() => void syncAccount({ check: true })}
            style={styles.button}
          />
        ) : null}

        <View style={styles.identity}>
          <Text selectable style={styles.email}>
            {account.email}
          </Text>
          {account.savedAt ? <Text style={styles.note}>{savedLine(account.savedAt)}</Text> : null}
        </View>
      </Card>

      <OpeningSettings />

      <Card>
        <Button variant="secondary" label="Me déconnecter" onPress={() => {
            setUnsaved(false);
            setAsking('disconnect');
          }} />
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => setAsking('erase')}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
          <Text style={styles.erase}>Supprimer mon compte</Text>
        </Pressable>
        <LegalLink onPress={() => router.push('/legal')} />
      </Card>

      <AppDialog
        visible={asking !== null}
        eyebrow={asking && QUESTIONS[asking].danger ? 'Action sensible' : 'Mon compte'}
        title={asking ? QUESTIONS[asking].title : ''}
        message={
          asking === 'disconnect' && unsaved
            ? 'Tes derniers changements ne sont pas encore dans ton compte. Si tu te déconnectes maintenant, ils seront perdus. Vérifie ta connexion à Internet et réessaie, ou déconnecte-toi quand même.'
            : asking
              ? QUESTIONS[asking].message
              : ''
        }
        tone={asking && QUESTIONS[asking].danger ? 'danger' : 'info'}
        cancelLabel="Annuler"
        confirmLabel={
          asking === 'disconnect' && unsaved
            ? 'Me déconnecter quand même'
            : asking
              ? QUESTIONS[asking].confirm
              : ''
        }
        loading={busy}
        loadingLabel="Un instant…"
        onConfirm={() => void confirm()}
        onClose={() => setAsking(null)}
      />
    </Screen>
  );
}

function savedLine(at: string): string {
  const when = noticeDate(at);
  return `Dernière sauvegarde : ${when.charAt(0).toLowerCase()}${when.slice(1)}.`;
}

function LegalLink({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Text style={styles.linkLabel}>Ce que MMG garde, et où ›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: { ...type.heading, color: colors.text, marginBottom: 8 },
  body: { ...type.body, color: colors.textSecondary },
  form: { marginTop: 18 },
  choices: { marginTop: 16 },
  options: { gap: 10 },
  button: { marginTop: 14 },
  note: { ...type.label, color: colors.textSecondary, marginTop: 8 },
  identity: { marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border },
  email: { ...type.bodyStrong, color: colors.text },
  error: { ...type.bodyStrong, color: colors.text, marginTop: 12 },
  done: { ...type.bodyStrong, color: colors.text, marginBottom: 12 },
  link: { alignSelf: 'flex-start', paddingVertical: 10, marginTop: 6 },
  linkLabel: { ...type.bodyStrong, color: colors.accent },
  erase: { ...type.bodyStrong, color: colors.textSecondary },
  pressed: { opacity: 0.6 },
});
