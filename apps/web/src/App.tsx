import { Component, type ComponentChildren } from 'preact';
import { announcement, goToStart, playMode, restart, screen, type Screen } from './store';
import { labPage } from './lib/lab';
import { AboutScreen } from './screens/About';
import { GamesScreen } from './screens/Games';
import { HandoffScreen } from './screens/Handoff';
import { CodeScreen } from './screens/Code';
import { FirstHintScreen } from './screens/FirstHint';
import { InviteScreen } from './screens/Invite';
import { JoinScreen } from './screens/Join';
import { FirstTurn } from './screens/FirstTurn';
import { MovedScreen } from './screens/Moved';
import { NotFoundScreen } from './screens/NotFound';
import { NotHereScreen } from './screens/NotHere';
import { PastGameScreen } from './screens/PastGame';
import { PracticeScreen } from './screens/Practice';
import { PracticeUnlockScreen } from './screens/PracticeUnlock';
import { PrivacyScreen } from './screens/Privacy';
import { ResultsScreen } from './screens/Results';
import { SendHintScreen } from './screens/SendHint';
import { SetupScreen } from './screens/Setup';
import { SignHintScreen } from './screens/SignHint';
import { SoloScreen } from './screens/Solo';
import { StatsScreen } from './screens/Stats';
import { StartScreen } from './screens/Start';
import { TeamSettingsScreen } from './screens/TeamSettings';
import { TeamStartScreen } from './screens/TeamStart';
import { TurnScreen } from './screens/Turn';
import { WinScreen } from './screens/Win';

const SCREENS: Record<Screen, () => preact.JSX.Element | null> = {
  start: StartScreen,
  solo: SoloScreen,
  setup: SetupScreen,
  handoff: HandoffScreen,
  'first-hint': FirstHintScreen,
  'send-hint': SendHintScreen,
  team: TeamStartScreen,
  invite: InviteScreen,
  join: JoinScreen,
  'invited-turn': FirstTurn,
  'sign-hint': SignHintScreen,
  code: CodeScreen,
  'team-settings': TeamSettingsScreen,
  stats: StatsScreen,
  games: GamesScreen,
  'past-game': PastGameScreen,
  'practice-unlock': PracticeUnlockScreen,
  practice: PracticeScreen,
  turn: TurnScreen,
  win: WinScreen,
  results: ResultsScreen,
  about: AboutScreen,
  privacy: PrivacyScreen,
  lab: LabScreen,
  moved: MovedScreen,
  'not-here': NotHereScreen,
  'not-found': NotFoundScreen,
};

/** The lab has its own live region, for when it's opened by its address. */
function LabScreen() {
  const Lab = labPage.value;
  return Lab && <Lab />;
}

export function App() {
  const Screen = SCREENS[screen.value];
  return (
    <>
      <Recover>
        <Screen />
      </Recover>
      {/* One polite live region for the whole app. It's always in the page, so changes are read. */}
      {screen.value !== 'lab' && (
        <p class="visually-hidden" role="status" aria-live="polite">
          {announcement.value}
        </p>
      )}
    </>
  );
}

/**
 * If a screen ever fails to draw, say so and offer a way out, rather than
 * leave a blank page. On one phone, starting over clears today's saved game;
 * otherwise there's no saved game to lose, so it just goes back to the start.
 */
class Recover extends Component<{ children: ComponentChildren }, { failed: boolean }> {
  override state = { failed: false };

  override componentDidCatch(error: unknown) {
    console.error(error);
    this.setState({ failed: true });
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main class="screen handoff">
        <h1 class="screen-title">Something went wrong</h1>
        <p class="muted">The game couldn’t be opened.</p>
        <button
          type="button"
          class="button button--primary button--wide"
          onClick={() => {
            this.setState({ failed: false });
            if (playMode.value === 'local') restart();
            else goToStart();
          }}
        >
          {playMode.value === 'local' ? 'Start the daily over' : 'Back to the start'}
        </button>
      </main>
    );
  }
}
