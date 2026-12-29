import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Modal } from '@/components/app-modal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, radius } from '@/constants/theme';
import { formatDate, formatMonth } from '@/lib/format';

// Sélecteur de date en calendrier mensuel : on choisit un jour en le voyant
// dans son mois, au lieu de taper JJ/MM/AAAA. Écrit à la main plutôt qu'avec
// une librairie — le projet n'en embarque aucune pour les dates, et un mois
// de 42 cellules ne justifie pas une dépendance.
//
// Les jours hors bornes restent visibles mais inertes : masquer une semaine
// entière ferait perdre le repère visuel du mois.
//
// L'intitulé « Décembre 2026 » se touche : il ouvre le choix du mois et de
// l'année, où les flèches avancent d'un an. Sans lui, une date à trois ans
// coûtait trente-six touches de flèche (demande de Patrick, 26/12/2026).

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const MONTH_INDEXES = Array.from({ length: 12 }, (_, month) => month);

type Mode = 'days' | 'months';

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Grille de 6 semaines commençant un lundi, cases vides comprises. */
function monthGrid(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1);
  // getDay() renvoie 0 pour dimanche : on décale pour une semaine lundi→dimanche.
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(new Date(year, month, day));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** « décembre 2027 » → « Décembre 2027 » : les libellés lus par VoiceOver suivent l'affichage. */
function capitalize(label: string): string {
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Vrai quand aucun jour du mois ne tient dans les bornes (mois -1 et 12 acceptés). */
export function monthOutOfRange(
  year: number,
  month: number,
  min: Date | null,
  max: Date | null
): boolean {
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  return Boolean((min && last < min) || (max && first > max));
}

/** Vrai quand aucun jour de l'année ne tient dans les bornes. */
export function yearOutOfRange(year: number, min: Date | null, max: Date | null): boolean {
  return Boolean((min && new Date(year, 11, 31) < min) || (max && new Date(year, 0, 1) > max));
}

export function CalendarModal({
  visible,
  value,
  minDate,
  maxDate,
  title = 'Choisir une date',
  onSelect,
  onClose,
}: {
  visible: boolean;
  value: Date | null;
  /** Premier jour choisissable (inclus). */
  minDate?: Date;
  /** Dernier jour choisissable (inclus). */
  maxDate?: Date;
  title?: string;
  onSelect: (date: Date) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const initial = value ?? minDate ?? new Date();
  const [cursor, setCursor] = useState(
    () => new Date(initial.getFullYear(), initial.getMonth(), 1)
  );
  const [mode, setMode] = useState<Mode>('days');

  // Rouvrir la feuille repositionne le calendrier sur la date retenue, plutôt
  // que sur le mois consulté la fois précédente — et sur les jours, pas sur
  // le choix du mois laissé ouvert.
  useEffect(() => {
    if (!visible) return;
    const anchor = value ?? minDate ?? new Date();
    setCursor(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
    setMode('days');
  }, [visible, value, minDate]);

  const today = startOfDay(new Date());
  const min = minDate ? startOfDay(minDate) : null;
  const max = maxDate ? startOfDay(maxDate) : null;
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const monthsMode = mode === 'months';
  const cells = monthGrid(year, month);
  const outOfRange = (date: Date) =>
    Boolean((min && date < min) || (max && date > max));

  const shiftMonth = (delta: number) =>
    setCursor((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  const shiftYear = (delta: number) =>
    setCursor((current) => new Date(current.getFullYear() + delta, current.getMonth(), 1));

  // Une flèche est inerte quand tout le mois (ou toute l'année) visé sort des bornes.
  const prevBlocked = monthsMode
    ? yearOutOfRange(year - 1, min, max)
    : monthOutOfRange(year, month - 1, min, max);
  const nextBlocked = monthsMode
    ? yearOutOfRange(year + 1, min, max)
    : monthOutOfRange(year, month + 1, min, max);
  const periodLabel = monthsMode ? String(year) : `${capitalize(formatMonth(cursor))} ${year}`;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessible={false} style={styles.backdrop} onPress={onClose}>
        <Pressable
          accessible={false}
          accessibilityViewIsModal
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + 8, 20) }]}
          onPress={() => {}}>
          <View style={styles.grabber} />
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fermer"
              onPress={onClose}
              hitSlop={10}
              style={styles.closeButton}>
              <Text style={styles.closeLabel}>✕</Text>
            </Pressable>
          </View>

          <View style={styles.monthBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={monthsMode ? 'Année précédente' : 'Mois précédent'}
              disabled={prevBlocked}
              onPress={() => (monthsMode ? shiftYear(-1) : shiftMonth(-1))}
              hitSlop={8}
              style={({ pressed }) => [
                styles.monthArrow,
                prevBlocked && styles.monthArrowDisabled,
                pressed && styles.monthArrowPressed,
              ]}>
              <Text style={styles.monthArrowLabel}>‹</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={monthsMode ? `Année ${year}` : periodLabel}
              accessibilityHint={
                monthsMode ? 'Revient aux jours du mois' : 'Ouvre le choix du mois et de l’année'
              }
              onPress={() => setMode(monthsMode ? 'days' : 'months')}
              hitSlop={6}
              style={({ pressed }) => [styles.periodButton, pressed && styles.periodPressed]}>
              <Text style={styles.monthLabel}>{periodLabel}</Text>
              <Text style={styles.periodChevron}>{monthsMode ? '▴' : '▾'}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={monthsMode ? 'Année suivante' : 'Mois suivant'}
              disabled={nextBlocked}
              onPress={() => (monthsMode ? shiftYear(1) : shiftMonth(1))}
              hitSlop={8}
              style={({ pressed }) => [
                styles.monthArrow,
                nextBlocked && styles.monthArrowDisabled,
                pressed && styles.monthArrowPressed,
              ]}>
              <Text style={styles.monthArrowLabel}>›</Text>
            </Pressable>
          </View>

          {monthsMode ? (
            <View style={styles.monthsGrid}>
              {MONTH_INDEXES.map((candidate) => {
                const first = new Date(year, candidate, 1);
                const disabled = monthOutOfRange(year, candidate, min, max);
                const selected = value
                  ? value.getFullYear() === year && value.getMonth() === candidate
                  : false;
                const current = today.getFullYear() === year && today.getMonth() === candidate;
                return (
                  <Pressable
                    key={candidate}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled }}
                    accessibilityLabel={`${capitalize(formatMonth(first))} ${year}`}
                    disabled={disabled}
                    onPress={() => {
                      setCursor(first);
                      setMode('days');
                    }}
                    style={styles.monthCell}>
                    <View
                      style={[
                        styles.monthPill,
                        selected && styles.daySelected,
                        !selected && current && styles.dayToday,
                      ]}>
                      <Text
                        style={[
                          styles.monthName,
                          selected && styles.dayLabelSelected,
                          disabled && styles.dayLabelDisabled,
                        ]}>
                        {formatMonth(first)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <>
              <View style={styles.weekRow}>
                {WEEKDAYS.map((day, index) => (
                  <Text key={`${day}-${index}`} style={styles.weekday}>
                    {day}
                  </Text>
                ))}
              </View>

              <View style={styles.grid}>
                {cells.map((date, index) => {
                  if (!date) return <View key={`empty-${index}`} style={styles.cell} />;
                  const disabled = outOfRange(date);
                  const selected = value ? sameDay(date, value) : false;
                  return (
                    <Pressable
                      key={date.toISOString()}
                      accessibilityRole="button"
                      accessibilityState={{ selected, disabled }}
                      accessibilityLabel={formatDate(date)}
                      disabled={disabled}
                      onPress={() => onSelect(date)}
                      style={styles.cell}>
                      <View
                        style={[
                          styles.day,
                          selected && styles.daySelected,
                          !selected && sameDay(date, today) && styles.dayToday,
                        ]}>
                        <Text
                          style={[
                            styles.dayLabel,
                            selected && styles.dayLabelSelected,
                            disabled && styles.dayLabelDisabled,
                          ]}>
                          {date.getDate()}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(30, 22, 16, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  grabber: {
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  title: { fontFamily: fonts.sansBold, fontSize: 20, color: colors.text },
  closeButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.cardSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeLabel: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.textSecondary },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  monthArrow: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthArrowPressed: { backgroundColor: colors.cardSoft },
  monthArrowDisabled: { opacity: 0.35 },
  monthArrowLabel: { fontSize: 24, lineHeight: 26, fontWeight: '700', color: colors.text },
  periodButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  periodPressed: { opacity: 0.55 },
  monthLabel: {
    fontFamily: fonts.serifBold,
    fontSize: 19,
    color: colors.text,
    textTransform: 'capitalize',
  },
  periodChevron: { fontSize: 13, color: colors.textSecondary },
  weekRow: { flexDirection: 'row', marginTop: 4, marginBottom: 2 },
  weekday: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: colors.textSecondary,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  day: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySelected: { backgroundColor: colors.accent },
  dayToday: { borderWidth: 1, borderColor: colors.cardSoftBorder },
  dayLabel: { fontSize: 15, fontWeight: '700', color: colors.text },
  dayLabelSelected: { color: '#FFFFFF' },
  dayLabelDisabled: { color: colors.textSecondary, opacity: 0.4 },
  monthsGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 6 },
  monthCell: { width: '33.3333%', height: 62, alignItems: 'center', justifyContent: 'center' },
  monthPill: {
    minWidth: 96,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthName: { fontSize: 15, fontWeight: '700', color: colors.text, textTransform: 'capitalize' },
});
