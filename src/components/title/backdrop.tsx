import React from "react";
import { ArchiveImage } from "@/components/ui/archive-image";

/**
 * Decorative artwork behind a title. Titles without a backdrop use their own poster, blurred into
 * a wash of its colours, so the stage is never an empty black box.
 */
export function Backdrop({
  backdropUrl,
  posterUrl,
  sizes,
  priority,
}: {
  backdropUrl?: string | null;
  posterUrl?: string | null;
  sizes: string;
  priority?: boolean;
}) {
  return backdropUrl ? (
    <ArchiveImage
      src={backdropUrl}
      alt=""
      sizes={sizes}
      className="object-cover ken-burns"
      priority={priority}
      decorative
    />
  ) : (
    <ArchiveImage src={posterUrl} alt="" sizes="128px" className="poster-wash" decorative />
  );
}
