import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';

import { contributionsOfGesture } from '@/lib/plan';
import { useStore } from '@/lib/store';
import { useWithdrawNotice } from '@/lib/withdraw-notice';
import type { WithdrawNotice } from '@/lib/withdraw-notice';
import { AppDialog } from './app-dialog';

/** Le temps que la page finisse de revenir : iOS refuse une fenêtre pendant le glissement. */
const SHOW_DELAY_MS = 450;
/** Le temps que la fenêtre s'efface : l'anneau bouge ensuite, à découvert. */
const LEAVE_MS = 300;
/** L'anneau reçoit son point de départ avant de bouger. */
const HOLD_MS = 180;

/**
 * « C'est noté », au retour d'un imprévu. À poser sur les pages d'où il se note. Une fois
 * lue, les anneaux reculent sous les yeux de la personne, comme ils avancent après un
 * versement.
 */
export function WithdrawNoticeDialog({ onRead }: { onRead?: (notice: WithdrawNotice) => void }) {
  const focused = useIsFocused();
  const notice = useWithdrawNotice((state) => state.notice);
  const clear = useWithdrawNotice((state) => state.clear);
  const [open, setOpen] = useState(false);
  // Gardé à part : le texte ne doit pas disparaître pendant que la fenêtre s'efface.
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!focused || !notice) return;
    // Annulé entre-temps, ou projet supprimé : plus rien à annoncer.
    if (!contributionsOfGesture(useStore.getState().goals, notice.splitId).length) {
      clear();
      return;
    }
    const timer = setTimeout(() => {
      setMessage(notice.message);
      setOpen(true);
    }, SHOW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [focused, notice, clear]);

  return (
    <AppDialog
      visible={open}
      eyebrow="Imprévu"
      title="C'est noté"
      message={message}
      tone="success"
      onClose={() => {
        setOpen(false);
        setTimeout(() => {
          if (notice) onRead?.(notice);
          setTimeout(clear, HOLD_MS);
        }, LEAVE_MS);
      }}
    />
  );
}
