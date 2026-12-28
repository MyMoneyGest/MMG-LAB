import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { colors, type } from '@/constants/theme';
import { EyeIcon } from './tab-icons';
import { AccountError, PASSWORD_MIN, sendPasswordReset } from '@/lib/account-client';
import { LINK_FAILURE, cleanEmail, emailSuggestion } from '@/lib/account-copy';
import { connectWithPassword } from '@/lib/account-sync';
import { rememberEmail, rememberPassword, rememberedEmail } from '@/lib/app-lock';
import { useStore } from '@/lib/store';
import { passWelcome } from '@/lib/welcome-gate';
import { Button, Field, dismissKeyboard } from './ui';

// La connexion comme partout ailleurs (Patrick, 29/12/2026) : une adresse, un mot de passe,
// « Se souvenir de moi ». On ne sort jamais de l'app : le seul e-mail est celui du mot de
// passe oublié.

export function AccountPasswordForm({
  knownEmail,
  onCreatingChange,
}: {
  knownEmail?: string;
  /** La page qui porte le formulaire allège le reste quand on crée un compte. */
  onCreatingChange?: (creating: boolean) => void;
}) {
  const router = useRouter();
  const [email, setEmail] = useState(knownEmail ?? '');
  const [password, setPassword] = useState('');
  // Deux gestes distincts (Patrick, 29/12/2026) : se connecter, ou créer un compte sur sa
  // propre page, avec le mot de passe tapé deux fois. Jamais les deux boutons côte à côte.
  const [creating, setCreating] = useState(false);
  const [again, setAgain] = useState('');
  // Le prénom porte l'accueil et « Bon retour » : on le demande ici, sans l'imposer.
  const storedName = useStore((s) => s.userName);
  const setUserName = useStore((s) => s.setUserName);
  const [name, setName] = useState(storedName ?? '');
  const emailField = useRef<TextInput | null>(null);
  const [shown, setShown] = useState(false);
  // « Suivant » sur le clavier passe au champ d'après : on ne relève pas le pouce.
  const passwordField = useRef<TextInput | null>(null);
  const againField = useRef<TextInput | null>(null);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState<'in' | 'up' | 'reset' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetTo, setResetTo] = useState<string | null>(null);

  // L'adresse retenue la dernière fois : on ne la retape pas.
  useEffect(() => {
    if (knownEmail) return;
    void rememberedEmail().then((kept) => {
      if (kept) setEmail((current) => current || kept);
    });
  }, [knownEmail]);

  const suggestion = emailSuggestion(email);
  const [checked, setChecked] = useState<string | null>(null);

  // L'œil dans le champ, à droite (Patrick, 29/12/2026), comme partout ailleurs.
  const eye = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={shown ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
      hitSlop={10}
      onPress={() => setShown(!shown)}
      style={({ pressed }) => [styles.eye, pressed && styles.pressed]}>
      <EyeIcon color={colors.textSecondary} crossed={shown} />
    </Pressable>
  );

  const connect = async (create: boolean) => {
    dismissKeyboard();
    const address = cleanEmail(email);
    if (!address) return setError(LINK_FAILURE.email);
    // À la création seulement : une adresse qui ressemble à une faute de frappe arrête une
    // fois, le temps de la relire. Un second appui la confirme telle quelle.
    if (create && suggestion && checked !== address) {
      setChecked(address);
      return setError(`Vérifie ton adresse : tu voulais peut-être dire ${suggestion}.`);
    }
    if (create && password.length < PASSWORD_MIN) return setError(LINK_FAILURE.weak);
    if (create && again !== password) return setError('Les deux mots de passe ne sont pas les mêmes.');
    setError(null);
    setBusy(create ? 'up' : 'in');
    try {
      // Avant la connexion : le prénom part avec la première sauvegarde du compte.
      if (create && name.trim()) setUserName(name);
      await connectWithPassword(address, password, create);
      // Le compte est lié : si le téléphone refuse de garder le verrou, on avance quand même
      // (il se choisit ensuite dans « Ouverture de l'app »).
      try {
        await rememberPassword(password);
        await rememberEmail(remember || create ? address : null);
      } catch {}
      onCreatingChange?.(false);
      passWelcome();
      router.push({ pathname: '/connexion', params: { done: '1' } });
    } catch (cause) {
      setError(LINK_FAILURE[cause instanceof AccountError ? cause.kind : 'other']);
    } finally {
      setBusy(null);
    }
  };

  const forgot = async () => {
    dismissKeyboard();
    const address = cleanEmail(email);
    if (!address) return setError('Écris d’abord ton adresse e-mail, juste au-dessus.');
    setError(null);
    setBusy('reset');
    try {
      await sendPasswordReset(address);
      setResetTo(address);
    } catch (cause) {
      setError(LINK_FAILURE[cause instanceof AccountError ? cause.kind : 'other']);
    } finally {
      setBusy(null);
    }
  };

  if (resetTo) {
    return (
      <View accessibilityLiveRegion="polite">
        <Text style={styles.title}>Regarde tes e-mails</Text>
        <Text style={styles.body}>
          Un lien vient de partir à <Text style={styles.strong}>{resetTo}</Text>. Ouvre-le sur ce
          téléphone : tu choisiras un nouveau mot de passe.
        </Text>
        <Text style={styles.note}>Rien reçu ? Regarde dans les indésirables.</Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => setResetTo(null)}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
          <Text style={styles.linkLabel}>Revenir à la connexion</Text>
        </Pressable>
      </View>
    );
  }

  const swap = () => {
    setCreating(!creating);
    onCreatingChange?.(!creating);
    setAgain('');
    setError(null);
  };

  return (
    <View>
      <Text style={styles.heading}>{creating ? 'Créer mon compte' : 'Connexion'}</Text>
      {creating ? (
        <Field
          label="Ton prénom (facultatif)"
          value={name}
          onChangeText={setName}
          placeholder="Comment on t'appelle ?"
          autoCapitalize="words"
          autoCorrect={false}
          autoComplete="given-name"
          textContentType="givenName"
          maxLength={30}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => emailField.current?.focus()}
        />
      ) : null}
      <Field
        label="Ton adresse e-mail"
        inputRef={emailField}
        value={email}
        onChangeText={(text) => {
          setEmail(text);
          setError(null);
        }}
        placeholder="prenom@exemple.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
        maxLength={254}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordField.current?.focus()}
      />
      {suggestion ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Corriger en ${suggestion}`}
          hitSlop={6}
          onPress={() => {
            setEmail(suggestion);
            setError(null);
          }}
          style={({ pressed }) => [styles.suggest, pressed && styles.pressed]}>
          <Text style={styles.suggestText}>
            Tu voulais dire <Text style={styles.linkLabel}>{suggestion}</Text> ?
          </Text>
        </Pressable>
      ) : null}
      <Field
        label={creating ? 'Choisis un mot de passe (8 caractères au moins)' : 'Ton mot de passe'}
        inputRef={passwordField}
        trailing={eye}
        value={password}
        onChangeText={(text) => {
          setPassword(text);
          setError(null);
        }}
        error={creating ? null : error}
        secureTextEntry={!shown}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={creating ? 'new-password' : 'password'}
        textContentType={creating ? 'newPassword' : 'password'}
        maxLength={72}
        returnKeyType={creating ? 'next' : 'go'}
        submitBehavior={creating ? 'submit' : 'blurAndSubmit'}
        onSubmitEditing={creating ? () => againField.current?.focus() : () => void connect(false)}
      />
      {creating ? (
        <Field
          label="Retape-le"
          inputRef={againField}
          trailing={eye}
          value={again}
          onChangeText={(text) => {
            setAgain(text);
            setError(null);
          }}
          error={error}
          secureTextEntry={!shown}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          maxLength={72}
          returnKeyType="go"
          onSubmitEditing={() => void connect(true)}
        />
      ) : null}
      {/* Sous le champ, à droite : le mot de passe oublié. L'œil est dans le champ. */}
      <View style={styles.under}>
        {creating ? null : (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            disabled={busy !== null}
            onPress={() => void forgot()}
            style={({ pressed }) => pressed && styles.pressed}>
            <Text style={styles.linkLabel}>
              {busy === 'reset' ? 'Envoi…' : 'Mot de passe oublié ?'}
            </Text>
          </Pressable>
        )}
      </View>
      {/* À la création, pas d'interrupteur : qui crée son compte veut qu'on se souvienne
          de lui (Patrick, 29/12/2026). */}
      {creating ? null : (
        <View style={styles.remember}>
          <Text style={styles.rememberLabel}>Se souvenir de moi</Text>
          <Switch
            accessibilityLabel="Se souvenir de mon adresse"
            value={remember}
            onValueChange={setRemember}
            trackColor={{ false: colors.border, true: colors.accent }}
            thumbColor={colors.card}
          />
        </View>
      )}
      {creating ? (
        <Button
          label="Créer mon compte"
          disabled={!email.trim() || !password || !again || busy !== null}
          loading={busy === 'up'}
          loadingLabel="Création…"
          onPress={() => void connect(true)}
          style={styles.button}
        />
      ) : (
        <Button
          label="Se connecter"
          disabled={!email.trim() || !password || busy !== null}
          loading={busy === 'in'}
          loadingLabel="Connexion…"
          onPress={() => void connect(false)}
          style={styles.button}
        />
      )}
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        disabled={busy !== null}
        onPress={swap}
        style={({ pressed }) => [styles.swap, pressed && styles.pressed]}>
        <Text style={styles.swapLabel}>
          {creating ? 'Déjà un compte ? ' : 'Pas encore de compte ? '}
          <Text style={styles.linkLabel}>{creating ? 'Me connecter' : 'Créer un compte'}</Text>
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  suggest: { marginTop: -4, marginBottom: 8 },
  suggestText: { ...type.label, color: colors.textSecondary },
  title: { ...type.question, color: colors.text, marginBottom: 8 },
  body: { ...type.body, color: colors.textSecondary },
  strong: { ...type.bodyStrong, color: colors.text },
  note: { ...type.label, color: colors.textSecondary, marginTop: 12 },
  remember: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  rememberLabel: { ...type.body, color: colors.text },
  under: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 10,
  },
  eye: { paddingLeft: 10, paddingVertical: 6 },
  heading: { ...type.heading, color: colors.text, marginBottom: 10 },
  button: { marginTop: 14 },
  link: { alignSelf: 'center', paddingVertical: 12, marginTop: 2 },
  swap: { alignSelf: 'center', paddingVertical: 10 },
  swapLabel: { ...type.body, color: colors.textSecondary },
  linkLabel: { ...type.bodyStrong, color: colors.accent },
  pressed: { opacity: 0.6 },
});
