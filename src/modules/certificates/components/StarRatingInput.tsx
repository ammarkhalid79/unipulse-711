import React, { useState } from 'react';
import { Star } from 'lucide-react';

const RATING_LABELS: Record<number, string> = {
  1: 'Needs Improvement',
  2: 'Below Expectations',
  3: 'Satisfactory',
  4: 'Very Good',
  5: 'Outstanding',
};

interface StarRatingInputProps {
  value: number;
  onChange: (rating: number) => void;
  disabled?: boolean;
}

export function StarRatingInput({ value, onChange, disabled }: StarRatingInputProps) {
  const [hovered, setHovered] = useState<number>(0);
  const active = hovered || value;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Event rating">
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= active;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${star} star${star === 1 ? '' : 's'} — ${RATING_LABELS[star]}`}
              disabled={disabled}
              onMouseEnter={() => setHovered(star)}
              onMouseLeave={() => setHovered(0)}
              onClick={() => onChange(star)}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white hover:border-amber-300 hover:bg-amber-50/50 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Star
                className={`h-5 w-5 transition-colors ${
                  filled ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                }`}
                aria-hidden="true"
              />
            </button>
          );
        })}
        <span className="ml-2 text-xs font-semibold text-slate-700 tabular-nums">
          {active > 0 ? `${active}/5 · ${RATING_LABELS[active]}` : 'Select rating'}
        </span>
      </div>
    </div>
  );
}

export function StarRatingDisplay({ rating }: { rating: number }) {
  const rounded = Math.round(rating);
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`h-3.5 w-3.5 ${
            star <= rounded ? 'fill-amber-400 text-amber-500' : 'text-slate-200'
          }`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}
