interface MeetRecLogoProps {
  className?: string;
  recording?: boolean;
  paused?: boolean;
}

export function MeetRecLogo({
  className = "h-7 w-7",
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
      <circle cx="32" cy="32" r="22" stroke="#FFFFFF" strokeWidth="6" />
      <circle
        cx="32"
        cy="32"
        r="11"
        fill="#FFFFFF"
        className={recording && !paused ? "rec-dot-pulse" : undefined}
        opacity={recording && paused ? 0.65 : 1}
      />
    </svg>
  );
}
