/**
 * Prints the link to the private metrics page (see apps/server/src/metrics.ts).
 * Needs the admin token the site was deployed with, in PRACTICE_ADMIN_TOKEN.
 *
 *   pnpm metrics:link
 *
 * --url points it at another deploy, such as a PR preview or local dev
 * (default https://2down.mikekeegan.com).
 */

import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: { url: { type: 'string', default: 'https://2down.mikekeegan.com' } },
});

const token = process.env.PRACTICE_ADMIN_TOKEN;
if (!token) {
  console.error('Set PRACTICE_ADMIN_TOKEN to the admin token the site was deployed with.');
  process.exit(1);
}
const base = values.url.replace(/\/+$/, '');

const res = await fetch(`${base}/api/metrics/link`, {
  headers: { authorization: `Bearer ${token}` },
});
if (!res.ok) {
  console.error(`${base} answered ${res.status}. Check PRACTICE_ADMIN_TOKEN and --url.`);
  process.exit(1);
}
const { path } = (await res.json()) as { path: string };
console.log(base + path);
