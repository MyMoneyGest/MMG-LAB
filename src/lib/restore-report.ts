import { create } from 'zustand';

// Compte rendu d'une restauration, affiché par la racine de l'app.
//
// Il vivait dans le menu. Or restaurer remplace les projets : la fiche ouverte
// disparaît avec son projet, le menu qu'elle portait aussi, et le message ne
// s'affichait jamais (constaté sur iPhone le 25/12/2026). Même remède que
// `pending-feedback.ts` : un store à part, non persisté, qui ne dépend d'aucun
// écran.

interface RestoreReportState {
  message: string | null;
  show: (message: string) => void;
  clear: () => void;
}

export const useRestoreReport = create<RestoreReportState>()((set) => ({
  message: null,
  show: (message) => set({ message }),
  clear: () => set({ message: null }),
}));
