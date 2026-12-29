import { Modal as NativeModal } from 'react-native';
import type { ModalProps } from 'react-native';

import { useAppLock } from '@/lib/app-lock';

// Toutes les fenêtres de l'app passent par ici. Une fenêtre s'affiche au-dessus de tout, donc
// au-dessus de la porte : laissée ouverte, elle montrait ses montants par-dessus le verrou au
// retour d'un long passage en arrière-plan. Porte fermée, aucune fenêtre ne s'affiche ; elle
// revient telle quelle une fois la porte ouverte.

export function Modal({ visible = true, ...props }: ModalProps) {
  const doorClosed = useAppLock((lock) => lock.state === 'locked' || lock.state === 'unknown');
  return <NativeModal {...props} visible={visible && !doorClosed} />;
}
