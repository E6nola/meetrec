interface MeetRecLogoProps {
  className?: string;
  recording?: boolean;
  paused?: boolean;
}

export function MeetRecLogo({
  className = "h-5 w-5",
  recording = false,
  paused = false,
}: MeetRecLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="8" y="8" width="48" height="48" stroke="#E8E8EC" strokeWidth="6" />
      <rect
        x="21"
        y="21"
        width="22"
        height="22"
        fill="#E8E8EC"
        className={recording && !paused ? "rec-pulse" : undefined}
        opacity={recording && paused ? 0.4 : 1}
      />
    </svg>
  );
}
