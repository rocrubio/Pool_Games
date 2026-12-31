/** Everything a player can choose about their cue. Colours are hex. */
export const SHAFTS = {
  maple: '#e6cb9a',
  honey: '#cf9f62',
  smoke: '#8d6b4c',
  carbon: '#23262b',
} as const;
export const BUTTS = {
  walnut: '#4a2817',
  ebony: '#17120f',
  cherry: '#6e2016',
  oxblood: '#5a0f1b',
  navy: '#16264d',
  forest: '#12402c',
  petrol: '#12525f',
  plum: '#43205c',
} as const;
export const INLAYS = [
  'plain',
  'points',
  'bands',
  'diamonds',
  'chevrons',
  'waves',
  'checks',
] as const;
export const INLAY_COLOURS = {
  ivory: '#f0e6cf',
  gold: '#d9a441',
  red: '#b32a2a',
  teal: '#2f9e97',
  sky: '#6aa9d8',
  black: '#101010',
} as const;
export const WRAPS = {
  oxblood: '#5c1620',
  black: '#17181a',
  tan: '#94633a',
  green: '#1d4a35',
  linen: '#cfc3a8',
  none: '',
} as const;
export const RINGS = { brass: '#c9974e', silver: '#c9ced3', copper: '#c06f45' } as const;

export interface CueDesign {
  shaft: keyof typeof SHAFTS;
  butt: keyof typeof BUTTS;
  inlay: (typeof INLAYS)[number];
  inlayColour: keyof typeof INLAY_COLOURS;
  wrap: keyof typeof WRAPS;
  rings: keyof typeof RINGS;
}

export const DEFAULT_CUE: CueDesign = {
  shaft: 'maple',
  butt: 'walnut',
  inlay: 'points',
  inlayColour: 'ivory',
  wrap: 'oxblood',
  rings: 'brass',
};
