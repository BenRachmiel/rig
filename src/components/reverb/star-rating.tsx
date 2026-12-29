"use client";

import { Star } from "lucide-react";

interface StarRatingProps {
  rating: number;
  onChange: (rating: number) => void;
}

export function StarRating({ rating, onChange }: StarRatingProps) {
  return (
    <div className="flex items-center">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          onClick={() => onChange(star === rating ? 0 : star)}
          className="flex size-8 items-center justify-center transition-colors pointer-coarse:size-11"
          aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
          aria-pressed={star === rating}
        >
          <Star
            className={`size-5 ${
              star <= rating
                ? "fill-foreground text-foreground"
                : "text-muted-foreground"
            }`}
          />
        </button>
      ))}
    </div>
  );
}
