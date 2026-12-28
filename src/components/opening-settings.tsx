import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { colors, type } from '@/constants/theme';
import { AccountError, PASSWORD_MIN, setPassword } from '@/lib/account-client';
import { LINK_FAILURE } from '@/lib/account-copy';
import {
  biometricsName,
  biometricsReady,
  rememberPassword,
  setBiometrics,
  useAppLock,
} from '@/lib/app-lock';
import { Button, Card, Eyebrow, Field, dismissKeyboard } from './ui';

// Sur la page du compte : comment l'app s'ouvre. Un compte créé par lien, avant le
// 29/12/2026, n'a pas de mot de passe : il s'en choisit un ici, et c'est aussi là qu'on en
// change. L'empreinte ou le visage s'activent une fois le mot de passe posé.

export function OpeningSettings() {
  const hasLock = useAppLock((s) => s.state === 'open' || s.state === 'locked');
  const biometrics = useAppLock((s) => s.biometrics);
  const [changing, setChanging] = useState(false);
  const [password, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [finger, setFinger] = useState<string | null>(null);

  useEffect(() => {
    void (async () => setFinger((await biometricsReady()) ? await biometricsName() : null))();
  }, []);

  const save = async () => {
    dismissKeyboard();
    if (password.length < PASSWORD_MIN) return setError(LINK_FAILURE.weak);
    setBusy(true);
    try {
      await setPassword(password);
      await rememberPassword(password);
      setValue('');
      setChanging(false);
      setDone(true);
    } catch (cause) {
      setError(LINK_FAILURE[cause instanceof AccountError ? cause.kind : 'other']);
    } finally {
      setBusy(false);
    }
  };

  const form = !hasLock || changing;
  return (
    <Card>
      <Eyebrow>Ouverture de l&apos;app</Eyebrow>
      {done ? (
        <Text accessibilityLiveRegion="polite" style={styles.done}>
          Mot de passe enregistré.
        </Text>
      ) : null}
      {form ? (
        <>
          <Text style={styles.body}>
            {hasLock
              ? 'Choisis ton nouveau mot de passe.'
              : 'Choisis un mot de passe : il te sera demandé à chaque ouverture, et pour te connecter sur un autre téléphone.'}
          </Text>
          <Field
            label={hasLock ? 'Nouveau mot de passe' : 'Mot de passe'}
            value={password}
            onChangeText={(text) => {
              setValue(text);
              setError(null);
            }}
            placeholder="Huit caractères au moins"
            error={error}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            maxLength={72}
            returnKeyType="done"
            onSubmitEditing={() => void save()}
          />
          <Button
            label="Enregistrer"
            disabled={!password}
            loading={busy}
            loadingLabel="Enregistrement…"
            onPress={() => void save()}
            style={styles.button}
          />
        </>
      ) : (
        <>
          <Text style={styles.body}>
            {biometrics && finger
              ? `L'app s'ouvre avec ${finger}. Ton mot de passe reste en secours.`
              : 'Ton mot de passe est demandé à chaque ouverture.'}
          </Text>
          {finger ? (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Ouvrir avec {finger}</Text>
              <Switch
                accessibilityLabel={`Ouvrir avec ${finger}`}
                value={biometrics}
                onValueChange={(value) => void setBiometrics(value)}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={colors.card}
              />
            </View>
          ) : null}
          <Button
            variant="secondary"
            label="Changer de mot de passe"
            onPress={() => {
              setDone(false);
              setChanging(true);
            }}
            style={styles.button}
          />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { ...type.body, color: colors.textSecondary, marginBottom: 8 },
  done: { ...type.bodyStrong, color: colors.text, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  rowLabel: { ...type.body, color: colors.text, flex: 1 },
  button: { marginTop: 14 },
});
