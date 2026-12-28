import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, type } from '@/constants/theme';
import { AccountError, forgetPendingLink, pendingLink, sendLink } from '@/lib/account-client';
import { LINK_FAILURE, cleanEmail } from '@/lib/account-copy';
import { Button, Field, dismissKeyboard } from './ui';

// Demander le lien de connexion : une adresse, un e-mail, un toucher. Pas de mot de passe
// (Patrick, 28/12/2026 : « pour l'instant, on reste juste sur le lien »).

/** Le serveur refuse un second e-mail à la même adresse avant une minute. */
const RESEND_SECONDS = 60;

const secondsLeft = (at: number) =>
  Math.max(0, RESEND_SECONDS - Math.floor((Date.now() - at) / 1000));

export function AccountLinkForm({ knownEmail }: { knownEmail?: string }) {
  // Le lien demandé avant de partir lire ses e-mails, s'il n'a pas encore servi.
  const [waiting] = useState(pendingLink);
  const [email, setEmail] = useState(knownEmail ?? '');
  const [sentTo, setSentTo] = useState<string | null>(waiting?.email ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(waiting ? secondsLeft(waiting.at) : 0);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  const send = async () => {
    dismissKeyboard();
    const address = cleanEmail(sentTo ?? email);
    if (!address) {
      setError(LINK_FAILURE.email);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await sendLink(address);
      setSentTo(address);
      setLeft(RESEND_SECONDS);
    } catch (cause) {
      setError(LINK_FAILURE[cause instanceof AccountError ? cause.kind : 'other']);
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <View accessibilityLiveRegion="polite">
        <Text style={styles.title}>Regarde tes e-mails</Text>
        <Text style={styles.body}>
          Un lien vient de partir à <Text style={styles.strong}>{sentTo}</Text>. Ouvre-le sur ce
          téléphone : il te ramène ici, connecté.
        </Text>
        <Text style={styles.note}>
          Rien reçu ? Regarde dans les indésirables. Si tu en as demandé plusieurs, seul le dernier
          marche.
        </Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button
          variant="secondary"
          label={left > 0 ? `Renvoyer le lien (${left} s)` : 'Renvoyer le lien'}
          disabled={left > 0}
          loading={busy}
          loadingLabel="Envoi…"
          onPress={() => void send()}
          style={styles.button}
        />
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            forgetPendingLink();
            setEmail(sentTo ?? '');
            setSentTo(null);
            setError(null);
          }}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
          <Text style={styles.linkLabel}>Changer d&apos;adresse</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View>
      <Field
        label="Ton adresse e-mail"
        value={email}
        onChangeText={(text) => {
          setEmail(text);
          setError(null);
        }}
        placeholder="prenom@exemple.com"
        error={error}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        maxLength={254}
        returnKeyType="send"
        onSubmitEditing={() => void send()}
      />
      <Button
        label="Recevoir mon lien"
        disabled={!email.trim()}
        loading={busy}
        loadingLabel="Envoi…"
        onPress={() => void send()}
        style={styles.button}
      />
      <Text style={styles.note}>
        Pas de mot de passe : tu touches le lien reçu, et c&apos;est fait.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { ...type.question, color: colors.text, marginBottom: 8 },
  body: { ...type.body, color: colors.textSecondary },
  strong: { ...type.bodyStrong, color: colors.text },
  note: { ...type.label, color: colors.textSecondary, marginTop: 12 },
  error: { ...type.bodyStrong, color: colors.text, marginTop: 12 },
  button: { marginTop: 14 },
  link: { alignSelf: 'center', paddingVertical: 12, marginTop: 4 },
  linkLabel: { ...type.bodyStrong, color: colors.accent },
  pressed: { opacity: 0.6 },
});
