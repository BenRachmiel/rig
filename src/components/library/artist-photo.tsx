import { User } from "lucide-react";
import { FadeImage } from "@/components/ui/fade-image";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";

interface ArtistPhotoProps {
  /** Without one, an icon stands in. */
  coverArt?: string;
  /** Longest side to ask for. Photos are often wide, and cropped to a circle. */
  px: number;
  className: string;
}

/** An artist's round picture. Decorative: their name is always next to it. */
export function ArtistPhoto({ coverArt, px, className }: ArtistPhotoProps) {
  return (
    <div className={cn("relative shrink-0 rounded-full overflow-hidden bg-muted", className)}>
      <User className="absolute inset-0 m-auto size-1/2 text-muted-foreground/50" />
      {coverArt && (
        <FadeImage key={coverArt} src={reverbApi.coverArtUrl(coverArt, px)} loading="lazy" className="object-[center_25%]" />
      )}
    </div>
  );
}
