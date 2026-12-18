import { announcement, screen } from './store';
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
      <Screen />
      {/* One polite live region for the whole app. It's always in the page, so changes are read. */}
      <p class="visually-hidden" role="status" aria-live="polite">
        {announcement.value}
      </p>
    </>
  );
}
