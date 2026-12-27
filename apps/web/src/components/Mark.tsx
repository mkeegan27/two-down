/** The logo: DOWN in a stack of four blocks, with a small 2 on the first. Whoever shows it says the name. */
export function Mark() {
  return (
    <span class="mark" aria-hidden="true">
      {Array.from('DOWN', (letter, i) => (
        <span key={letter} class="mark-square">
          {i === 0 && <span class="mark-number">2</span>}
          <b>{letter}</b>
        </span>
      ))}
    </span>
  );
}

/** The logo of Down to one: a single block of 2 Down's, with a 1. Shown beside the name. */
export function SoloMark() {
  return (
    <span class="mark-square solo-mark" aria-hidden="true">
      <b>1</b>
    </span>
  );
}
