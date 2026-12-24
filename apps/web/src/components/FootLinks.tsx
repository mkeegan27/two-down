import { PageLink } from './PageLink';

/** The quiet links at the foot of the start screens. */
export function FootLinks() {
  return (
    <>
      <PageLink page="about" class="foot-link">
        About
      </PageLink>
      <PageLink page="privacy" class="foot-link">
        Privacy
      </PageLink>
    </>
  );
}
