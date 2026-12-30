/**
 * Playing as a pair: the parts of a two-player daily game that don't depend on
 * which game it is. Nothing here may import a game (ESLint checks).
 *
 * This entry is plain functions, for the browser and the server alike. What
 * only a server needs is in `@two-down/pair/server`, and its Durable Objects
 * are in `@two-down/pair/objects`.
 */

export * from './dates.ts';
export * from './room.ts';
export * from './seat.ts';
export * from './slot.ts';
