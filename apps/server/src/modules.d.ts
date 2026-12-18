// Wrangler bundles .txt imports as strings (its default Text module rule); so
// does the root vitest.config.ts for tests.
declare module '*.txt' {
  const text: string;
  export default text;
}
