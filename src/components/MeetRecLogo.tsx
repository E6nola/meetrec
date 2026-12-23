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
  const dotColor = recording && paused ? "#F59E0B" : "#F43F5E";
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="32" cy="32" r="22" stroke="#F4F4F5" strokeWidth="6" />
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
