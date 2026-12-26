import { partnerOf, type TeamInfo } from '@two-down/game';
import { BackButton } from '@two-down/ui';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { CodeTiles, useLiveCode } from '../components/CodeTiles';
import { GoButton } from '../components/GoButton';
import { InviteLink } from '../components/InviteLink';
import { FarSide, NearSide } from '../components/Table';
import { useFocusOnMount } from '../lib/focus';
import { HintWaiting } from './HintWaiting';
import { goToStart, makeInvite, makeShortCode, notice, team } from '../store';

/**
 * Waiting for the partner to open the link. This phone is already in today's
 * game room, so the moment they join, the game opens on its own.
 */
export function InviteScreen() {
  const t = team.value;
  if (!t) return null;
  return t.hint ? <HintWaiting t={t} hint={t.hint} /> : <LinkWaiting t={t} />;
}

function LinkWaiting({ t }: { t: TeamInfo }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const live = useLiveCode(t.shortCode ?? null);
  const [sameRoom, setSameRoom] = useState(false);
  const code = sameRoom && t.invite ? live : null;

  return (
    <main class="screen setup table">
      <BackButton onClick={goToStart} />
      <FarSide seat={partnerOf(t.seat)} rack="empty" />
      <div class="table-middle">
        <h1 ref={headingRef} tabIndex={-1} class="screen-title">
          {t.practice ? 'Invite someone to practice' : 'Invite your partner'}
        </h1>
        {code ? (
          <SameRoom code={code.code} />
        ) : (
          <p class="muted">
            {!t.invite
              ? 'They’ll need a new link to join.'
              : t.practice
                ? 'The link works once, for a day, and only for this game.'
                : 'The link works once, for a day.'}
          </p>
        )}
      </div>
      <NearSide seat={t.seat} rack="full" />
      <div class="table-actions">
        {notice.value && (
          <p class="status status--error" role="alert">
            {notice.value}
          </p>
        )}
        {t.invite ? (
          <>
            <InviteLink t={t} code={t.invite} />
            {!code && (
              <GoButton
                class="button button--text"
                doing="Making a code"
                onClick={() => {
                  setSameRoom(true);
                  if (!live) void makeShortCode();
                }}
              >
                Same room? Use a code
              </GoButton>
            )}
          </>
        ) : (
          <GoButton
            class="button button--primary button--big"
            doing="Making a link"
            onClick={() => void makeInvite()}
          >
            Make a new link
          </GoButton>
        )}
      </div>
    </main>
  );
}

/**
 * The open link's four-letter code, for a partner sitting next to you. It
 * works for 10 minutes; after that, the button that shows it is back.
 */
function SameRoom({ code }: { code: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // The button that opened this is gone, so the focus comes here, and it's read out.
  useLayoutEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div ref={ref} tabIndex={-1} class="short-code">
      <p class="muted">On their phone, tap Join with a code and type</p>
      <CodeTiles code={code} />
      <p class="muted small">Works for 10 minutes.</p>
    </div>
  );
}
