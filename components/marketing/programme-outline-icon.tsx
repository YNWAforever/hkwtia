import type {SVGProps} from 'react';

// 19 Nov outline icons (site-graphics audit §5). Decorative recognition beside the
// full programme title: never a replacement for that title, and never a logo.
// CPAI's open book and InsidW's publication are the tentative metaphors from that
// list. They are included only where the list places them, and they are not credentials.
export type ProgrammeOutlineId = 'cpai' | 'hkict' | 'tct' | 'asa' | 'insidw';

const outline: SVGProps<SVGSVGElement> = {
  viewBox: '0 0 64 64',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 3.4,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
};

function CpaiOpenBook() {
  return (
    <svg {...outline}>
      <path d="M32 19.5 C27 15.5 20.5 12.8 13.5 11.6 C9.8 11 6.6 11 4 11.6 L4 45.6 C6.6 45 9.8 45 13.5 45.6 C20.5 46.8 27 50 32 54.5 C37 50 43.5 46.8 50.5 45.6 C54.2 45 57.4 45 60 45.6 L60 11.6 C57.4 11 54.2 11 50.5 11.6 C43.5 12.8 37 15.5 32 19.5 Z" />
      <path d="M32 19.5 L32 54.5" />
    </svg>
  );
}

function IctTrophy() {
  return (
    <svg {...outline}>
      <path d="M15.5 6.5 L48.5 6.5 L48.5 18 C48.5 29.5 41.6 36.5 32 36.5 C22.4 36.5 15.5 29.5 15.5 18 Z" />
      <path d="M15.5 11 C8.2 10.5 4 13.8 4 19 C4 24.8 8.8 28.2 16 27.2" />
      <path d="M48.5 11 C55.8 10.5 60 13.8 60 19 C60 24.8 55.2 28.2 48 27.2" />
      <path d="M32 36.5 L32 52" />
      <path d="M18 53.5 L46 53.5" />
    </svg>
  );
}

function LinkedRings() {
  return (
    <svg {...outline}>
      <circle cx="23.5" cy="32" r="15.5" />
      <circle cx="40.5" cy="32" r="15.5" />
    </svg>
  );
}

function NodeCross() {
  return (
    <svg {...outline}>
      <path d="M13.5 13.5 L50.5 50.5" />
      <path d="M50.5 13.5 L13.5 50.5" />
      <circle cx="10" cy="10" r="5" />
      <circle cx="54" cy="10" r="5" />
      <circle cx="10" cy="54" r="5" />
      <circle cx="54" cy="54" r="5" />
      <rect x="27.3" y="27.3" width="9.4" height="9.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

function InsidwPublication() {
  return (
    <svg {...outline}>
      <rect x="5.5" y="5.5" width="53" height="53" />
      <path d="M16.5 20.5 L47.5 20.5" />
      <path d="M16.5 32 L47.5 32" />
      <path d="M16.5 43.5 L37.5 43.5" />
    </svg>
  );
}

const icons = {
  cpai: CpaiOpenBook,
  hkict: IctTrophy,
  tct: LinkedRings,
  asa: NodeCross,
  insidw: InsidwPublication,
} as const;

export function ProgrammeOutlineIcon({id}: Readonly<{id: ProgrammeOutlineId}>) {
  const Icon = icons[id];
  return (
    <span className="programme-outline-icon" data-graphic={id} aria-hidden="true">
      <Icon />
    </span>
  );
}
