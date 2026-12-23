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
  const dotColor = recording
    ? paused
      ? "#D97706"
      : "#C93B3B"
    : "#6F9E4A";
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="32" cy="32" r="22" stroke="#3B5F2A" strokeWidth="6" />
      <circle
        cx="32"
        cy="32"
        r="11"
        fill={dotColor}
        className={recording && !paused ? "rec-dot-pulse" : undefined}
      />
    </svg>
  );
}
