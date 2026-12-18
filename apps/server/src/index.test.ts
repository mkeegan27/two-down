import { describe, expect, it } from 'vitest';
import { handle } from './index';

const get = (path: string) => handle(new Request(`https://two-down.test${path}`));

describe('worker', () => {
  it('reports health', async () => {
    const res = get('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('answers unknown API routes with a JSON 404', () => {
    const res = get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
  });
});
