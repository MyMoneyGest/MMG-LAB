import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';

import { accountAvailable } from '@/lib/account-client';
import { useStore } from '@/lib/store';
import { welcomePassed } from '@/lib/welcome-gate';

// Aiguillage d'ouverture.
// 0. Pays pas encore choisi, donc premier lancement : l'écran d'accueil. Il revient aussi à
//    chaque ouverture tant qu'aucun compte n'est lié (cf. `welcome-gate`).
// 1. Au moins deux projets : l'écran d'ensemble (Patrick, 26/12/2026 : « cet
//    écran devrait devenir l'écran principal pour quelqu'un qui a au moins
//    2 projets, et l'autre, détaillé, quand on n'en a qu'un seul »). C'est lui
//    qui met en premier le projet dont le rappel attend.
// 2. Un seul projet : sa fiche, qui reste l'accueil détaillé.
// 3. Aucun : la création.

export default function Index() {
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  const goals = useStore((s) => s.goals);
  const country = useStore((s) => s.country);
  const linked = useStore((s) => Boolean(s.account?.email));

  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);

  if (!hydrated) return null;
  if (!country) return <Redirect href="/onboarding/welcome" />;
  if (accountAvailable && !linked && !welcomePassed()) return <Redirect href="/onboarding/welcome" />;

  if (goals.length >= 2) return <Redirect href="/projects" />;
  const target = goals[0];
  if (target) return <Redirect href={{ pathname: '/goal/[id]', params: { id: target.id } }} />;
  // Aucun projet : pas d'écran d'accueil ni de choix de mode intermédiaire,
  // on va droit à la création (le mode se choisit sur cet écran).
  return <Redirect href="/onboarding/new-goal" />;
}
