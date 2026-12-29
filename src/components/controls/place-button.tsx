import { useRouter } from "next/navigation";

const MIDDLE_BUTTON = 1;

/**
 * Leads to a place as a link would. No link, because browsers show the address of one that is pointed at in the
 * window's bottom left corner, which is where the places are.
 */
export function PlaceButton({ href, onClick, ...props }: React.ComponentProps<"button"> & { href: string }) {
  const router = useRouter();
  const prefetch = () => router.prefetch(href);
  // The browser itself makes that a tab or a window, by the keys held
  const openApart = () => window.open(href, "_blank", "noopener");
  return (
    <button
      type="button"
      role="link"
      onMouseEnter={prefetch}
      onFocus={prefetch}
      onClick={(e) => {
        onClick?.(e);
        if (e.ctrlKey || e.metaKey || e.shiftKey) openApart();
        else router.push(href);
      }}
      // Or it would start scrolling by the pointer
      onMouseDown={(e) => { if (e.button === MIDDLE_BUTTON) e.preventDefault(); }}
      onAuxClick={(e) => { if (e.button === MIDDLE_BUTTON) openApart(); }}
      {...props}
    />
  );
}
