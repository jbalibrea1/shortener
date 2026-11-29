import { type AnimationEvent, type CSSProperties, useState } from 'react';
import { cn } from '@/lib/utils';

/** Sample 7-char codes from the link alphabet; none matches a reserved path. */
const SAMPLE_CODES = [
  'tWe5wRk',
  'bij-6cg',
  'zvf1nIg',
  'Ux1eW9q',
  'k8pQ2zL',
  'm3nX_7v',
  'aB4cD5e',
  'qR9tY1s',
  'lmn-8oP',
  's2T3uvQ',
  'Wxy4z_h',
  'h7J6klM',
] as const;

type LetterStyle = CSSProperties & { '--i': number };

// The cycle is driven by `animationend` of the hold animation, so there is no timer to manage:
// reduced motion disables the animations (static code) and hidden tabs stop firing them.
export function FlipCode({ className }: { className?: string }) {
  const [index, setIndex] = useState(0);
  const [previous, setPrevious] = useState<number | null>(null);
  const code = SAMPLE_CODES[index % SAMPLE_CODES.length] ?? '';
  const previousCode = previous === null ? null : SAMPLE_CODES[previous % SAMPLE_CODES.length];

  const advance = (event: AnimationEvent<HTMLSpanElement>) => {
    if (event.target !== event.currentTarget) return;
    setPrevious(index);
    setIndex(index + 1);
  };

  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex font-mono tracking-tighter text-primary-ink', className)}
    >
      <span>/</span>
      {/* Fixed 7ch box: the centred line keeps one width whatever the glyphs measure. */}
      <span className="inline-grid w-[7ch] text-left">
        {previousCode && (
          <span
            key={`out-${previous}`}
            className="flip-code-out col-start-1 row-start-1"
            onAnimationEnd={() => setPrevious(null)}
          >
            {previousCode}
          </span>
        )}
        <span
          key={`in-${index}`}
          className="flip-code-hold col-start-1 row-start-1 whitespace-pre"
          onAnimationEnd={advance}
        >
          {Array.from(code, (letter, i) => {
            const style: LetterStyle = { '--i': i };
            return (
              <span key={i} className="flip-code-letter inline-block" style={style}>
                {letter}
              </span>
            );
          })}
        </span>
      </span>
    </span>
  );
}
