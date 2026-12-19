/* global document, matchMedia */
// Sets the light or dark theme before the page first paints, so a phone set to
// dark never flashes the light one. A plain file rather than an inline script,
// because the Content-Security-Policy allows scripts from this site only.
// apps/web/src/lib/theme.ts keeps the same rules once the app is running.
{
  let choice = null;
  try {
    choice = localStorage.getItem('2down:theme');
  } catch {
    // Storage blocked: follow the phone.
  }
  const dark =
    choice === 'dark' || (choice !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  // The browser's bar matches the page, whichever theme was picked.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.content = dark ? '#1a1917' : '#f7f3ea';
  }
}
