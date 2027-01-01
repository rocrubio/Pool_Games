/** The headless core of darts: no rendering, no network, time always given by the caller. */
export * from './config';
/** The board: which bed a point is in, and where the beds are. */
export { bed, bedAt, bedWords, onBoard, spotOf } from './board';
export type { Bed, Multiplier, Point } from './board';
/** The hand of a person: sway, Shift, the closing ring and what a release does. */
export { BEST_MOMENT, DRUNK_SWAY, Hand, MIN_PRESS, RECOVER_SECONDS, STEADY_SECONDS } from './throw';
export { releaseError, ringAt } from './throw';
/** Release data: what is sent over the network, and its check. */
export { landingOf, readRelease } from './release';
export type { Release } from './release';
/** The path of a dart, for drawing. */
export { flightOf } from './flight';
export type { DartPose, Flight } from './flight';
/** The suggested finish. */
export { checkout } from './checkout';
/** The match: rules, turns, legs, averages, saving and restoring. */
export * from './match';
/** The five regulars. */
export { botPlan, botThrow, SCATTER } from './bots';
export type { BotPlan } from './bots';
