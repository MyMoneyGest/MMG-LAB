import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { AppHeader } from '@/components/app-header';
import { HistoryList } from '@/components/history-list';
import { Screen } from '@/components/ui';
import { useStore } from '@/lib/store';

// L'écran de l'historique, ouvert depuis la fiche (« Tout l'historique ») :
// d'abord ce seul projet, avec les autres à portée. Depuis l'écran
// d'ensemble, l'historique est un onglet, à un glissement de « Mes projets »
// (structure à onglets du 26/12/2026) : la liste elle-même vit dans
// `HistoryList`, partagée par les deux.

export default function HistoryScreen() {
  const { goalId } = useLocalSearchParams<{ goalId?: string }>();
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  const goals = useStore((s) => s.goals);
  const [scope, setScope] = useState<'single' | 'all'>(goalId ? 'single' : 'all');

  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);

  if (!hydrated) return null;

  const filterGoal = scope === 'single' ? (goals.find((goal) => goal.id === goalId) ?? null) : null;

  return (
    <Screen>
      <AppHeader
        showBack
        title="Historique"
        subtitle={filterGoal ? filterGoal.name : 'Tous les projets'}
        fallbackHref="/"
      />
      <HistoryList goalId={filterGoal?.id} onShowAll={() => setScope('all')} />
    </Screen>
  );
}
