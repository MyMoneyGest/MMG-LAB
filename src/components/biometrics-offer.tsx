import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { colors, type } from '@/constants/theme';
import { biometricsName, biometricsReady, setBiometrics, useAppLock } from '@/lib/app-lock';

// Proposée au moment où l'on vient de se connecter (Patrick, 29/12/2026) : c'est là qu'on
// vient de taper son mot de passe et qu'on aimerait ne plus avoir à le refaire. Rien ne
// s'affiche sur un téléphone sans empreinte ni visage enregistré, ou sans mot de passe posé.

export function BiometricsOffer() {
  const hasLock = useAppLock((s) => s.state === 'open' || s.state === 'locked');
  const enabled = useAppLock((s) => s.biometrics);
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    void (async () => setName((await biometricsReady()) ? await biometricsName() : null))();
  }, []);

  if (!hasLock || !name) return null;
  return (
    <View style={styles.row}>
      <View style={styles.copy}>
        <Text style={styles.label}>Ouvrir avec {name}</Text>
        <Text style={styles.note}>Sans retaper ton mot de passe à chaque fois.</Text>
      </View>
      <Switch
        accessibilityLabel={`Ouvrir avec ${name}`}
        value={enabled}
        onValueChange={(value) => void setBiometrics(value)}
        trackColor={{ false: colors.border, true: colors.accent }}
        thumbColor={colors.card}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  copy: { flex: 1 },
  label: { ...type.bodyStrong, color: colors.text },
  note: { ...type.label, color: colors.textSecondary, marginTop: 2 },
});
