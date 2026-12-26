/** Small line icons. All are decoration, so the words beside them carry the meaning. */
interface IconProps {
  className?: string;
}

function Icon({ className = "h-5 w-5", children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      {children}
    </svg>
  );
}

export const ArrowIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4 12h15M13 6l6 6-6 6" />
  </Icon>
);

export const ChevronIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="m9 5 7 7-7 7" />
  </Icon>
);

export const CheckIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="m5 13 4.5 4.5L19 7" />
  </Icon>
);

export const CrossIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icon>
);

export const AlertIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 4 2.8 20h18.4L12 4ZM12 10v4M12 17.2v.1" />
  </Icon>
);

export const StopIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </Icon>
);

/** The two ends of a route: what happened, and the shop it may reach. */
export const EventIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 5v8.5M12 19v.1" strokeWidth={4} />
  </Icon>
);

export const ShopIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M5 11v8h14v-8M3.5 5h17l1 6h-19z" />
  </Icon>
);

/** The route from an event (circle) to a business (square). */
export function Logo({ className = "h-9 w-9" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" fill="none" className={`shrink-0 ${className}`}>
      <path
        d="M7 23h5l8-14h5"
        stroke="currentColor"
        strokeWidth={4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="7" cy="23" r="5" className="fill-signal" />
      <rect x="20.5" y="4.5" width="9" height="9" rx="2.5" fill="currentColor" />
    </svg>
  );
}
