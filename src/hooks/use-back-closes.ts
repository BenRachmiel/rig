import { useEffect, useEffectEvent } from "react";

/** While `open`, going back closes this before anything else, where the browser lets it. */
export function useBackCloses(open: boolean, close: () => void) {
  const onClose = useEffectEvent(close);
  useEffect(() => {
    if (!open || !("CloseWatcher" in window)) return;
    const back = new (window.CloseWatcher as new () => { onclose: () => void; destroy: () => void })();
    back.onclose = () => onClose();
    return () => back.destroy();
  }, [open]);
}
