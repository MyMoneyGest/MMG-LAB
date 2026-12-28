import Svg, { Circle, Path, Rect } from 'react-native-svg';

// Icônes de la barre d'onglets de la fiche projet. Tracés simples en SVG :
// le projet n'embarque pas de librairie d'icônes, et un glyphe texte ne
// donnerait pas le même rendu d'une plateforme à l'autre.

const SIZE = 22;
const STROKE = 1.8;

export function HomeIcon({ color }: { color: string }) {
  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"
        stroke={color}
        strokeWidth={STROKE}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CalendarIcon({ color }: { color: string }) {
  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
      <Rect
        x={3.5}
        y={5}
        width={17}
        height={15}
        rx={3}
        stroke={color}
        strokeWidth={STROKE}
      />
      <Path d="M3.5 9.5h17M8 3.5v3M16 3.5v3" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
    </Svg>
  );
}

/** Quatre carreaux : l'écran d'ensemble, tous les projets d'un coup d'œil. */
export function GridIcon({ color }: { color: string }) {
  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
      <Rect x={3.5} y={3.5} width={7} height={7} rx={2} stroke={color} strokeWidth={STROKE} />
      <Rect x={13.5} y={3.5} width={7} height={7} rx={2} stroke={color} strokeWidth={STROKE} />
      <Rect x={3.5} y={13.5} width={7} height={7} rx={2} stroke={color} strokeWidth={STROKE} />
      <Rect x={13.5} y={13.5} width={7} height={7} rx={2} stroke={color} strokeWidth={STROKE} />
    </Svg>
  );
}

/** Un portefeuille : la page « Mon budget ». */
export function WalletIcon({ color }: { color: string }) {
  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={6.5} width={18} height={13.5} rx={3} stroke={color} strokeWidth={STROKE} />
      <Path
        d="M6.5 6.5V5.3A1.8 1.8 0 0 1 8.3 3.5h8.4a1.8 1.8 0 0 1 1.8 1.8v1.2"
        stroke={color}
        strokeWidth={STROKE}
        strokeLinecap="round"
      />
      <Path d="M21 11h-4.5a2.25 2.25 0 0 0 0 4.5H21" stroke={color} strokeWidth={STROKE} />
      <Circle cx={16.5} cy={13.25} r={0.9} fill={color} />
    </Svg>
  );
}

/** Une cloche : les messages reçus. */
export function BellIcon({ color }: { color: string }) {
  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 10a6 6 0 0 1 12 0c0 4.5 1.8 6.2 1.8 6.2H4.2S6 14.5 6 10Z"
        stroke={color}
        strokeWidth={STROKE}
        strokeLinejoin="round"
      />
      <Path d="M10 19.5a2.2 2.2 0 0 0 4 0" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
    </Svg>
  );
}

export function ClockIcon({ color }: { color: string }) {
  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={8.5} stroke={color} strokeWidth={STROKE} />
      <Path d="M12 7.5V12l3 2" stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
