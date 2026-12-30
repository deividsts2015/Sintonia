import type { Track } from "@/lib/music/types";

export function Cover({
  track,
  className = "",
}: {
  track: Track;
  className?: string;
}) {
  if (track.thumbnail) {
    return <img src={track.thumbnail} alt="" className={`scale-150 object-cover ${className}`} />;
  }
  const letter = (track.title || "?").slice(0, 1).toUpperCase();
  return (
    <span
      className={`grid place-items-center bg-surface-2 font-display text-primary ${className}`}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}
