/** Places the camera can glide to while no game is being played. */
export const STATIONS = [
  'hub',
  '8-ball',
  '9-ball',
  'cutthroat',
  'snooker',
  'online',
  'jukebox',
  'cue',
  'stats',
  'bar',
  'you',
  'notice',
] as const;
export type Station = (typeof STATIONS)[number];
