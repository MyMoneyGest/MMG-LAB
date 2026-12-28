import { useEffect, useState } from 'react';

import { BudgetHeader, BudgetPage } from '@/components/budget-page';
import { Screen } from '@/components/ui';
import { useStore } from '@/lib/store';

// « Mon budget », ouvert depuis le menu (28/12/2026) : la même page que le troisième onglet
// de l'écran d'ensemble. Le menu avait deux lignes, « Mon budget » et « Mon mois », pour deux
// formulaires que cette page réunit déjà ; elle n'était visible qu'à partir de deux projets.

export default function BudgetScreen() {
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);

  if (!hydrated) return null;

  return (
    <Screen>
      <BudgetHeader showBack />
      <BudgetPage />
    </Screen>
  );
}
