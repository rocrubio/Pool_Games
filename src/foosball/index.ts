/*
 * Foosball without a screen: the table's physics, the keys on the bars, the rules and the
 * regulars. Nothing here touches the DOM or the renderer.
 */

/** Dimensions and physical values. x along the table, y across it, z up from the playing floor. */
export * from './config';
/** The state, the key changes and the events of the table. All plain data. */
export * from './types';
/** The shape of a player (for drawing it), where each stands on its bar, and the floor's height. */
export { floorHeight, OFFSETS, PLAYER, type Part } from './geometry';
/** The hand on a bar: how far a wind-up is after holding shoot so long, and letting go of all. */
export { powerOf, releaseAll } from './control';
/** The table alone: create, copy, queue key changes, step. A guest predicts with these. */
export { advanceSim, copySim, createSim, queueInput, simTime, stepSim } from './sim';
/** The table as bytes, about 30 times a second over the network. */
export { PACKED_BYTES, packSim, unpackSim } from './pack';
/** Which `KeyboardEvent.code` works which bar. Shift is not in it: send it as `fine`. */
export { FOOSBALL_KEYS, type KeyBinding } from './keys';
/** The match: the authority the host runs. */
export * from './match';
/** The five regulars, playing through the same key changes as people. */
export { createFoosBot, FOOSBALL_SKILL, playFoos, thinkFoos, type FoosBot } from './bot';
