/** The app's symbol: one line of the home ridgeline, also drawn in public/icon.svg. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path
        d="M3 25L5.2 23.7L7.3 20.6L9.5 18.2L11.7 21.1L13.8 16.1L16 7L18.2 16.1L20.3 13.8L22.5 19.7L24.7 22.8L26.8 24.4L29 25"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
