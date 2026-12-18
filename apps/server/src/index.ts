/**
 * The 2 Down Worker. Static files are served by Cloudflare before this runs;
 * only /api/* requests arrive here. Milestone 4 adds pairing and the GameRoom
 * Durable Object that referees each game.
 */
export function handle(request: Request): Response {
  const { pathname } = new URL(request.url);

  if (pathname === '/api/health') {
    return Response.json({ ok: true });
  }

  return Response.json({ error: 'Not found' }, { status: 404 });
}

export default {
  fetch: (request) => handle(request),
} satisfies ExportedHandler;
