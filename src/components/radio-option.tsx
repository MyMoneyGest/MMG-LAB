import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, type } from '@/constants/theme';

// Une réponse à une question posée dans une fenêtre (que devient l'argent d'un projet
// supprimé, où va l'argent en plus). Rien n'est coché d'avance : c'est la personne
// qui sait. À placer dans un groupe `accessibilityRole="radiogroup"`.

export function RadioOption({
  title,
  body,
  checked,
  disabled = false,
  onPress,
}: {
  title: string;
  body: string;
  checked: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={`${title}. ${body}`}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.option, checked && styles.optionOn, pressed && styles.pressed]}>
      <View style={[styles.radio, checked && styles.radioOn]}>
        {checked ? <View style={styles.radioDot} /> : null}
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    padding: 11,
  },
  optionOn: { borderColor: colors.accent, backgroundColor: colors.cardSoft },
  copy: { flex: 1, gap: 2 },
  title: { ...type.bodyStrong, color: colors.text },
  body: { ...type.label, color: colors.textSecondary },
  radio: {
    width: 21,
    height: 21,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.accent },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.accent },
});
