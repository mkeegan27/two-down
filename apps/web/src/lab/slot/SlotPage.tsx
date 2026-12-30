import { partnerOf } from '@two-down/pair';
import { BackButton } from '@two-down/ui';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { TeamInfo } from '@two-down/game';
import { WaitingPage } from '../../components/Waiting';
import { checkWords, fetchTeams } from '../../lib/api';
import { tryAgain } from '../../lib/describe';
import { useFocusOnMount } from '../../lib/focus';
import { go, goHome, path } from '../path';
import { BadLink } from '../solo/BadLink';
import { bothSides, hearFrames, sideOf, SIDES } from './both';
import type { LabGame } from './game';
import { Table } from './Table';
import './slot.css';

/**
 * Every page of a game for two in the lab, by its address:
 *
 * - /lab/<game> picks who to play with
 * - /lab/<game>/<team> is the game with a partner
 * - /lab/<game>/both is both players' phones, side by side
 * - /lab/<game>/left and /right are those two phones
 */
export function SlotPage({ game }: { game: LabGame }) {
  const [, , , where, more] = path.value.split('/');
  if (more) return <BadLink again={`/lab/${game.slug}`} />;
  if (!where) return <Choose game={game} />;
  if (where === 'both') return <Both game={game} />;
  const side = sideOf(where);
  // On its own, one of the two phones has nobody to play with.
  if (side && window.parent === window) return <BadLink again={`/lab/${game.slug}/both`} />;
  return <Table game={game} at={side ? { side } : { team: where }} />;
}

/** The teams on this phone that have both players. */
type Teams = readonly { id: string; partner: string }[];

const withPartners = (teams: readonly TeamInfo[]): Teams =>
  teams.flatMap(({ id, seat, names }) => {
    const partner = names[partnerOf(seat)];
    return partner === null ? [] : [{ id, partner }];
  });

function Choose({ game }: { game: LabGame }) {
  const [teams, setTeams] = useState<Teams | 'failed' | null>(null);
  useEffect(() => {
    let gone = false;
    fetchTeams().then(
      (all) => {
        if (!gone) setTeams(withPartners(all));
      },
      () => {
        if (!gone) setTeams('failed');
      },
    );
    return () => {
      gone = true;
    };
  }, []);
  if (teams === null) return <WaitingPage>Looking for your partners…</WaitingPage>;
  return <Choices game={game} teams={teams} />;
}

function Choices({ game, teams }: { game: LabGame; teams: Teams | 'failed' }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const partners = teams === 'failed' ? [] : teams;
  return (
    <main class="screen">
      <BackButton
        onClick={() => {
          go('/lab');
        }}
      />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {game.name}
      </h1>
      <p class="muted">{game.about}</p>
      {partners.map(({ id, partner }) => (
        <button
          key={id}
          type="button"
          class="button button--primary button--wide"
          onClick={() => {
            go(`/lab/${game.slug}/${id}`);
          }}
        >
          Play with {partner}
        </button>
      ))}
      {teams === 'failed' ? (
        <p class="muted small">Couldn’t find your partners. {tryAgain()}</p>
      ) : (
        partners.length === 0 && (
          <>
            <p class="muted small">
              To play with someone, start a game of 2 Down with them first. The lab uses the same
              team.
            </p>
            <button type="button" class="button button--wide" onClick={goHome}>
              Go to 2 Down
            </button>
          </>
        )
      )}
      <button
        type="button"
        class="button button--wide"
        onClick={() => {
          go(`/lab/${game.slug}/both`);
        }}
      >
        Play both sides
      </button>
      <p class="muted small">Both players’ phones on one page. It’s best on a computer.</p>
    </main>
  );
}

function Both({ game }: { game: LabGame }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const leftRef = useRef<HTMLIFrameElement>(null);
  const rightRef = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const frames = { 1: leftRef.current, 2: rightRef.current };
    const { 1: left, 2: right } = frames;
    if (!left || !right) return;
    const room = bothSides({
      name: game.slug,
      rules: game.rules,
      seed: String(Math.random()),
      look: checkWords,
      send: (seat, reply) => frames[seat]?.contentWindow?.postMessage(reply, location.origin),
    });
    return hearFrames({ 1: left, 2: right }, room);
  }, [game]);
  return (
    <main class="both">
      <BackButton
        onClick={() => {
          go(`/lab/${game.slug}`);
        }}
      />
      <h1 ref={headingRef} tabIndex={-1} class="screen-title">
        {game.name}, both sides
      </h1>
      <div class="both-phones">
        {(['left', 'right'] as const).map((side) => (
          <iframe
            key={side}
            ref={SIDES[side] === 1 ? leftRef : rightRef}
            class="both-phone"
            title={side === 'left' ? 'Left player’s phone' : 'Right player’s phone'}
            src={`/lab/${game.slug}/${side}`}
          />
        ))}
      </div>
    </main>
  );
}
