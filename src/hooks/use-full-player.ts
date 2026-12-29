import { useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useNavStore } from "@/stores/nav-store";

const PLAYER = "/reverb";

/** The full player: whether it is open, how to open it, and how to put it away. The one place that knows where it lives. */
export function useFullPlayer() {
  const router = useRouter();
  const isOpen = usePathname().startsWith(PLAYER);
  const open = useCallback(() => {
    useNavStore.getState().playerOpen(true);
    router.push(PLAYER);
  }, [router]);
  const close = useCallback(() => {
    const { playerOpened, playerOpen } = useNavStore.getState();
    if (!playerOpened) return router.push("/");
    playerOpen(false);
    router.back();
  }, [router]);
  return { isOpen, open, close };
}
