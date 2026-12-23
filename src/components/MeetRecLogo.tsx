interface MeetRecLogoProps {
  className?: string;
  recording?: boolean;
  paused?: boolean;
}

export function MeetRecLogo({
  className = "h-8 w-8",
  recording = false,
  paused = false,
}: MeetRecLogoProps) {
  const dotColor = recording && !paused ? "#F43F5E" : "#F4C98E";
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
        fill={dotColor}
        className={recording && !paused ? "rec-dot-pulse" : undefined}
        opacity={recording && paused ? 0.7 : 1}
      />
    </svg>
  );
}
