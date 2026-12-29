/** Names a key. */
export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-block rounded-[4px] border border-input px-[5px] font-mono text-[10px] leading-4 font-medium tracking-[0.04em] whitespace-nowrap uppercase">
      {children}
    </kbd>
  );
}
