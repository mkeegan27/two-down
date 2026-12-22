/**
 * Runs `task` without holding up the players. If it fails, that's logged as
 * `problem` and play goes on.
 */
export function inBackground(
  ctx: DurableObjectState,
  problem: string,
  task: () => Promise<unknown>,
): void {
  ctx.waitUntil(
    task().catch((error: unknown) => {
      console.error(problem, error);
    }),
  );
}
