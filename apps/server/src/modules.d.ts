// Wrangler bundles .txt imports as strings (its default Text module rule); so
// does the root vitest.config.ts for tests.
declare module '*.txt' {
  const text: string;
  export default text;
}

// Node's own SQLite, which only tests use. The Worker is typed for Cloudflare, not for Node.
declare module 'node:sqlite' {
  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): { all(...values: unknown[]): Record<string, unknown>[] };
  }
}
