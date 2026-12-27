import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

import { recordThenClose } from '@/lib/crash-report';

/**
 * Note une erreur survenue en dessinant un écran, puis laisse l'app se fermer
 * comme avant. Ce n'est PAS un écran de secours : rien n'est proposé à la
 * personne, la note est seulement écrite pendant que l'écran s'efface.
 */
export class CrashBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    recordThenClose(error, info.componentStack);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
