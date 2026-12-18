import { Component, type ComponentChildren } from 'preact';
import { announcement, restart, screen } from './store';
import { HandoffScreen } from './screens/Handoff';
import { ResultsScreen } from './screens/Results';
import { SetupScreen } from './screens/Setup';
import { StartScreen } from './screens/Start';
import { TurnScreen } from './screens/Turn';

const SCREENS = {
  start: StartScreen,
  setup: SetupScreen,
  handoff: HandoffScreen,
  turn: TurnScreen,
  results: ResultsScreen,
};

export function App() {
  const Screen = SCREENS[screen.value];
  return (
    <>
      <Recover>
        <Screen />
      </Recover>
      {/* One polite live region for the whole app. It's always in the page, so changes are read. */}
      <p class="visually-hidden" role="status" aria-live="polite">
        {announcement.value}
      </p>
    </>
  );
}

/**
 * If a screen ever fails to draw, say so and offer a way out, rather than
 * leave a blank page. Starting over clears today's saved game.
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
        <p class="muted">Today’s saved game couldn’t be opened.</p>
        <button
          type="button"
          class="button button--primary button--wide"
          onClick={() => {
            this.setState({ failed: false });
            restart();
          }}
        >
          Start today’s game over
        </button>
      </main>
    );
  }
}
