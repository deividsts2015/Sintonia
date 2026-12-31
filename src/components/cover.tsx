import type { Track } from "@/lib/music/types";

export function Cover({
  track,
  className = "",
}: {
  track: Track;
  className?: string;
}) {
  if (track.thumbnail) {
    const zoom = track.source === "youtube" ? "scale-150" : "";
    return <img src={track.thumbnail} alt="" loading="lazy" className={`${zoom} object-cover ${className}`} />;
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
