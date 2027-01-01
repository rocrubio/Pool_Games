/** The records in the jukebox. */
export const RECORDS = [
  { id: 'slow-train', title: 'Slow Train Home', about: 'A lazy swing, late and unhurried' },
  { id: 'brass-rail', title: 'The Brass Rail', about: 'Blues with a walking bass' },
  { id: 'wet-streets', title: 'Wet Streets', about: 'Minor and quiet, for the last rack' },
  { id: 'chrome-cherry', title: 'Chrome and Cherry', about: 'Rock and roll with a twang' },
  { id: 'paper-boats', title: 'Paper Boats', about: 'A bossa nova, easy and warm' },
  { id: 'orange-courtyard', title: 'The Orange Courtyard', about: 'A rumba with clapping hands' },
  { id: 'till-closing', title: 'Stay Till Closing', about: 'Slow soul, with the organ turning' },
] as const;
export type RecordId = (typeof RECORDS)[number]['id'];
