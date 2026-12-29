import { syncAccount, useAccountSync } from './account-sync';
import type { SyncStatus } from './account-sync';
import { renewReminders } from './reminder-sync';
import { useStore } from './store';

// Tirer la page vers le bas (Patrick, 29/12/2026) : le geste que tout le monde connaît fait ce
// qu'on attend de lui. Avec un compte, la sauvegarde est vérifiée, dans les deux sens ; dans tous
// les cas, les rappels sont remis d'aplomb. Une ligne dit où l'on en est.

const SAID: Record<SyncStatus, string> = {
  idle: 'À jour.',
  saving: 'Sauvegarde en cours…',
  saved: 'À jour. Tes projets sont sauvegardés.',
  waiting: 'Pas de réseau : tes changements partiront dès que possible.',
  expired: 'Reconnecte-toi pour reprendre la sauvegarde.',
  choice: 'Ton compte a d’autres projets : va dans ton compte pour choisir.',
  outdated: 'Mets MMG à jour pour reprendre la sauvegarde.',
  failed: 'La sauvegarde n’a pas abouti. Réessaie dans un moment.',
};

/** Ce que dit la ligne après le geste. Sans compte, seuls les rappels sont concernés. */
export function refreshSaid(linked: boolean, status: SyncStatus): string {
  return linked ? SAID[status] : 'Tes rappels sont à jour.';
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Ne lève jamais : un rafraîchissement raté se dit, il ne casse pas la page. */
export async function refreshEverything(): Promise<string> {
  const linked = Boolean(useStore.getState().account);
  // Le cercle tourne au moins un instant : un geste sans réponse visible paraît raté.
  await Promise.all([
    pause(600),
    renewReminders().catch(() => undefined),
    linked ? syncAccount({ check: true }).catch(() => undefined) : undefined,
  ]);
  return refreshSaid(Boolean(useStore.getState().account), useAccountSync.getState().status);
}
