import type { ComponentChildren } from 'preact';

/** A small block with a picture on it and its name underneath. A few sit side by side in a `.shelf`. */
export function ShelfButton({
  icon,
  label,
  onClick,
  children,
}: {
  icon: ComponentChildren;
  /** Said in place of the name, when the name alone is too short. It has to include it. */
  label?: string | undefined;
  onClick: () => void;
  children: ComponentChildren;
}) {
  return (
    <button type="button" class="shelf-button" aria-label={label} onClick={onClick}>
      <span class="shelf-block" aria-hidden="true">
        {icon}
      </span>
      <span>{children}</span>
    </button>
  );
}

const line = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
} as const;

export const PhoneIcon = () => (
  <svg {...line}>
    <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
    <path d="M11 18.2h2" />
  </svg>
);

/** An arrow going in through a door. */
export const JoinIcon = () => (
  <svg {...line}>
    <path d="M13.5 4H18a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4.5M4 12h11M11 8l4 4-4 4" />
  </svg>
);
