import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { BiometricsOffer } from '@/components/biometrics-offer';
import { Button, Card, Eyebrow, Screen } from '@/components/ui';
import { colors, type } from '@/constants/theme';
import { AccountError, takeRecovery, type AccountFailure } from '@/lib/account-client';
import { forgetLock } from '@/lib/app-lock';
import { LINK_FAILURE, SYNC_TEXT, describeGoals } from '@/lib/account-copy';
import {
  compareForConnection,
  connectAccount,
  lastConnection,
  useAccountSync,
  type ConnectResult,
} from '@/lib/account-sync';
import { useStore } from '@/lib/store';

// Le lien de l'e-mail arrive ici : `mmg://connexion?code=…`. Un lien trop vieux arrive
// sans code. Le nom de ce fichier est l'adresse du lien, voir `ACCOUNT_LINK_URL`.

export default function ConnexionScreen() {
  const router = useRouter();
  // `done` : on arrive du formulaire, la connexion par mot de passe vient de réussir.
  const { code, done } = useLocalSearchParams<{ code?: string; done?: string }>();
  const [result, setResult] = useState<ConnectResult | null>(done ? lastConnection() : null);
  const [failure, setFailure] = useState<AccountFailure | null>(code || done ? null : 'link');
  const needsChoice = useAccountSync((s) => s.status === 'choice');
  const hasProjects = useStore((s) => s.goals.length > 0);
  // Un ancien lien touché une seconde fois, alors que tout va bien.
  const already = useStore((s) => s.account?.email);
  const status = useAccountSync((s) => s.status);
  const expired = status === 'expired';
  const [retrying, setRetrying] = useState(false);

  const connect = useCallback(async () => {
    if (!code) return;
    setFailure(null);
    try {
      const connected = await connectAccount(code);
      // Le lien d'un mot de passe oublié : l'ancien ne ferme plus l'app, on en choisit un
      // autre sur la page du compte, où l'on arrive connecté.
      if (await takeRecovery()) {
        await forgetLock();
        if (router.canDismiss()) router.dismissAll();
        router.replace('/account');
        return;
      }
      setResult(connected);
    } catch (cause) {
      setFailure(cause instanceof AccountError ? cause.kind : 'other');
    }
  }, [code]);
  useEffect(() => {
    void connect();
  }, [connect]);

  /** Rien ne doit rester sous l'écran suivant : ni cette page, ni celle de l'adresse. */
  const leave = (to: '/' | '/account') => {
    if (router.canDismiss()) router.dismissAll();
    router.replace(to);
  };

  if (failure === 'link' && already && !expired) {
    return (
      <Screen contentContainerStyle={styles.content}>
        <Card>
          <Eyebrow>Mon compte</Eyebrow>
          <Text style={styles.title}>Tu es déjà connecté</Text>
          <Text style={styles.body}>Ce lien a déjà servi. Ton compte est {already}.</Text>
          <Button label="Revenir à MMG" onPress={() => leave('/')} style={styles.button} />
        </Card>
      </Screen>
    );
  }

  if (failure) {
    return (
      <Screen contentContainerStyle={styles.content}>
        <Card>
          <Eyebrow>Mon compte</Eyebrow>
          <Text style={styles.title}>La connexion n&apos;a pas abouti</Text>
          <Text style={styles.body}>{LINK_FAILURE[failure]}</Text>
          {failure === 'offline' ? (
            <Button label="Réessayer" onPress={() => void connect()} style={styles.button} />
          ) : (
            <Button
              label="Revenir à la connexion"
              onPress={() => leave('/account')}
              style={styles.button}
            />
          )}
          <Button
            variant="secondary"
            label="Revenir à MMG"
            onPress={() => leave('/')}
            style={styles.second}
          />
        </Card>
      </Screen>
    );
  }

  if (!result) {
    return (
      <Screen contentContainerStyle={styles.content}>
        <View accessibilityLiveRegion="polite" style={styles.waiting}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.body}>Connexion…</Text>
        </View>
      </Screen>
    );
  }

  // Connecté ne veut pas dire sauvegardé : le réseau a pu tomber juste après le lien.
  const text = needsChoice
    ? {
        title: 'Tu es connecté, il reste un choix',
        body: 'Ton compte et ce téléphone n’ont pas les mêmes projets. Dis-nous lesquels garder.',
        label: 'Choisir',
      }
    : result.kind === 'restored'
      ? {
          title: 'Tes projets sont revenus',
          body: [
            describeGoals(result.backup.data.goals),
            result.reminders === 'blocked'
              ? 'Les notifications sont coupées pour MMG : autorise-les dans les réglages du téléphone pour recevoir tes rappels.'
              : '',
          ]
            .filter(Boolean)
            .join(' '),
          label: 'Voir mes projets',
        }
      : status === 'outdated'
        ? { title: 'Tu es connecté', body: SYNC_TEXT.outdated.body, label: 'Continuer' }
        : status !== 'saved'
          ? {
              title: 'Connecté, mais pas encore sauvegardé',
              body: hasProjects
                ? 'Tes projets n’ont pas encore pu partir dans ton compte. Vérifie ton réseau, puis réessaie.'
                : 'Ton compte n’a pas encore pu être lu. Vérifie ton réseau, puis réessaie avant de créer un projet.',
              label: 'Continuer',
              retry: true,
            }
          : hasProjects
            ? {
                title: 'Tu es connecté',
                body: 'À partir de maintenant, chaque changement est sauvegardé dans ton compte, tout seul.',
                label: 'Voir mes projets',
              }
            : {
                title: 'Tu es connecté',
                body: 'Ton compte ne contient pas encore de projet. Le premier que tu crées sera sauvegardé tout seul.',
                label: 'Commencer',
              };
  const retry = async () => {
    setRetrying(true);
    try {
      setResult(await compareForConnection());
    } finally {
      setRetrying(false);
    }
  };

  return (
    <Screen contentContainerStyle={styles.content}>
      <Card>
        <Eyebrow>Mon compte</Eyebrow>
        <Text accessibilityLiveRegion="polite" style={styles.title}>
          {text.title}
        </Text>
        <Text style={styles.body}>{text.body}</Text>
        <BiometricsOffer />
        {'retry' in text ? (
          <Button
            label="Réessayer"
            loading={retrying}
            loadingLabel="Un instant…"
            onPress={() => void retry()}
            style={styles.button}
          />
        ) : null}
        <Button
          variant={'retry' in text ? 'secondary' : 'primary'}
          label={text.label}
          onPress={() => leave(needsChoice ? '/account' : '/')}
          style={'retry' in text ? styles.second : styles.button}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center' },
  waiting: { alignItems: 'center', gap: 14 },
  title: { ...type.heading, color: colors.text, marginBottom: 8 },
  body: { ...type.body, color: colors.textSecondary },
  button: { marginTop: 18 },
  second: { marginTop: 10 },
});
