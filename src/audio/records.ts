/** The records in the jukebox. */
export const RECORDS = [
  { id: 'slow-train', title: 'Slow Train Home', about: 'A lazy swing, late and unhurried' },
  { id: 'brass-rail', title: 'The Brass Rail', about: 'Blues with a walking bass' },
  { id: 'wet-streets', title: 'Wet Streets', about: 'Minor and quiet, for the last rack' },
] as const;
export type RecordId = (typeof RECORDS)[number]['id'];
