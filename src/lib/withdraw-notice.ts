import { create } from 'zustand';

import { formatMonth } from './format';
import type { WithdrawEffect } from './withdraw-goals';

// Le mot du retour, après un imprévu (Patrick, 28/12/2026) : la page du projet se
// rouvrait comme si de rien n'était. Une petite fenêtre dit que c'est noté, que ça
// arrive, et comment le projet continue.
//
// Le message vit dans un store à part, non persisté : l'écran qui l'écrit n'est
// plus là quand il s'affiche, et on peut revenir par le bouton, la flèche ou le
// glissement. Il porte l'identifiant du geste : un imprévu annulé entre-temps ne
// doit rien annoncer.

/** Un anneau tel qu'il était avant l'imprévu, et ce qui en est parti. */
export interface RingBefore {
  pct: number;
  text: string;
  saved: number;
  part: number;
}

export interface WithdrawNotice {
  splitId: string;
  message: string;
  /** Par projet servi : l'anneau garde ce niveau jusqu'à ce que la fenêtre soit lue. */
  rings: Record<string, RingBefore>;
}

interface WithdrawNoticeState {
  notice: WithdrawNotice | null;
  show: (notice: WithdrawNotice) => void;
  clear: () => void;
}

export const useWithdrawNotice = create<WithdrawNoticeState>()((set) => ({
  notice: null,
  show: (notice) => set({ notice }),
  clear: () => set({ notice: null }),
}));

/** « un imprévu, ça arrive » et non « ce n'est pas grave » : la dépense l'est peut-être. */
export function withdrawNoticeMessage(
  rows: readonly { name: string; effect: WithdrawEffect }[],
  total: number,
  money: (amount: number) => string
): string {
  const where = rows.length === 1 ? `sur « ${rows[0].name} »` : `sur ${rows.length} projets`;
  const next = rows.length === 1 ? nextLine(rows[0].effect, money) : 'Tes projets continuent.';
  return [
    `Ton imprévu de ${money(total)} est bien noté ${where}.`,
    `Ça arrive, et l'argent de côté sert aussi à ça.${next ? ` ${next}` : ''}`,
  ].join('\n\n');
}

function nextLine(effect: WithdrawEffect, money: (amount: number) => string): string {
  const until = (iso: string) => `jusqu'en ${formatMonth(iso)} ${new Date(iso).getFullYear()}`;
  // Un projet atteint qui ne l'est plus : ses rappels reviennent.
  const verb = (reopened: boolean) => (reopened ? 'Ton projet reprend' : 'Ton projet continue');
  switch (effect.kind) {
    case 'none':
      return '';
    case 'free':
      return 'Ton projet continue, à ton rythme.';
    case 'reached':
      return 'Ton objectif reste atteint.';
    case 'fixed':
      return `${verb(effect.reopened)} : ${money(effect.monthly)} par mois, ${until(effect.endAfter)}.`;
    case 'classic':
      return `${verb(effect.reopened)} : ${money(effect.monthlyAfter)} par mois, ${until(effect.end)}.`;
    case 'past_due':
      return 'La date prévue est passée : tu peux en choisir une autre dans « Ajuster le plan ».';
  }
}
