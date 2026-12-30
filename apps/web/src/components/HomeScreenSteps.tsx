import type { ComponentChildren, RefObject } from 'preact';
import { pushSupport } from '../lib/push';
import { shareButton, type ShareButton } from '../lib/share-button';
import { closeSheet, Sheet } from './Sheet';

/** How to allow notifications on an iPhone or iPad. Never rendered anywhere else. */
export function HomeScreenSteps({ dialogRef }: { dialogRef: RefObject<HTMLDialogElement | null> }) {
  if (pushSupport() !== 'install-first') return null;
  const steps = [
    <FindShare key="share" at={shareButton(navigator.userAgent)} />,
    <>
      <p>
        Tap <AddIcon /> <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
      </p>
      <p class="muted small">Not there? Tap View More, or scroll down.</p>
    </>,
    <p key="open">
      Open <strong>2 Down</strong> from your Home Screen and tap the bell there.
    </p>,
  ];
  return (
    <Sheet dialogRef={dialogRef} labelledBy="install-title">
      <h2 id="install-title" class="sheet-title">
        Know when it’s your turn
      </h2>
      <p>iPhones and iPads only allow this for apps on your Home Screen. You do it once.</p>
      <ol class="install-steps">
        {steps.map((step, i) => (
          <li key={i}>
            <span class="install-step-number" aria-hidden="true">
              {i + 1}
            </span>
            <div class="install-step">{step}</div>
          </li>
        ))}
      </ol>
      <button
        type="button"
        class="button button--wide"
        onClick={() => {
          closeSheet(dialogRef.current);
        }}
      >
        Close
      </button>
    </Sheet>
  );
}

/** The step people get stuck on: Share belongs to the browser, not to the game. */
function FindShare({ at }: { at: ShareButton }) {
  const share = (
    <span class="browser-button">
      <ShareIcon /> <strong>Share</strong>
    </span>
  );
  switch (at) {
    case 'page-menu':
    case 'more':
      return (
        <>
          <p>
            {at === 'more' ? (
              <>
                Beside Safari’s address bar, tap <MoreIcon label="More" />
              </>
            ) : (
              <>
                In Safari’s address bar, tap <PageMenuIcon label="Page Menu" />
              </>
            )}
            , then {share}.
          </p>
          <SafariBar at={at} />
          <p class="muted small">
            If you can already see <ShareIcon label="Share" />, tap that instead.
          </p>
        </>
      );
    case 'bottom':
      return <p>In the bar at the bottom of Safari, tap {share}.</p>;
    case 'top':
      return (
        <>
          <p>In the bar at the top of Safari, tap {share}.</p>
          <p class="muted small">
            Not there? Tap <PageMenuIcon label="Page Menu" /> or <MoreIcon label="More" /> by the
            address first.
          </p>
        </>
      );
    case 'address':
      return <p>At the right of the address bar, tap {share}.</p>;
    case 'menu':
      return <p>In your browser’s menu, tap {share}.</p>;
  }
}

/** The bar at the bottom of Safari, with an arrow to the button that has Share in it. */
function SafariBar({ at }: { at: 'page-menu' | 'more' }) {
  return (
    <div class="safari-bar" aria-hidden="true">
      <span class="safari-bar-button">
        <Icon>
          <path d="m14.5 5-7 7 7 7" />
        </Icon>
      </span>
      <span class="safari-bar-address">
        {at === 'page-menu' ? (
          <Pointed>
            <PageMenuIcon />
          </Pointed>
        ) : (
          <PageMenuIcon />
        )}
        <span class="safari-bar-site">{location.hostname}</span>
        <Icon>
          <path d="M18.5 12a6.5 6.5 0 1 1-2.2-4.9M16.8 3.2v4.2h-4.2" />
        </Icon>
      </span>
      <span class="safari-bar-button">
        {at === 'more' ? (
          <Pointed>
            <MoreIcon />
          </Pointed>
        ) : (
          <Icon>
            <path d="M9 9h11v11H9zM6 15H4V4h11v2" />
          </Icon>
        )}
      </span>
    </div>
  );
}

/** Ringed, with an arrow coming down to it. */
function Pointed({ children }: { children: ComponentChildren }) {
  return (
    <span class="safari-bar-pointed">
      <svg class="safari-bar-arrow" width="20" height="24" viewBox="0 0 20 24">
        <path d="M10 2v19M3 14l7 7 7-7" />
      </svg>
      {children}
    </span>
  );
}

/** An icon in a line of text. `label` is for one that stands in for its name. */
function Icon({ label, children }: { label?: string | undefined; children: ComponentChildren }) {
  return (
    <>
      <svg class="browser-icon" aria-hidden="true" viewBox="0 0 24 24">
        {children}
      </svg>
      {label && <span class="visually-hidden">{label}</span>}
    </>
  );
}

const ShareIcon = ({ label }: { label?: string | undefined }) => (
  <Icon label={label}>
    <path d="M8.5 9H5.500v12h13V9h-3M12 15V2.500M8 6l4-3.700L16 6" />
  </Icon>
);

const PageMenuIcon = ({ label }: { label?: string | undefined }) => (
  <Icon label={label}>
    <path d="M4 6.500h16M4 12h16M4 17.500h10" />
  </Icon>
);

const MoreIcon = ({ label }: { label?: string | undefined }) => (
  <Icon label={label}>
    <path class="browser-icon-dots" d="M5 12h.01M12 12h.01M19 12h.01" />
  </Icon>
);

const AddIcon = () => (
  <Icon>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    <path d="M12 8v8M8 12h8" />
  </Icon>
);
