import { useNavStore, type Layers } from "@/stores/nav-store";

/** Going back takes a moment, in which the address is still the old one. */
let leaving = false;

const on = (layer: keyof Layers) => new URLSearchParams(window.location.search).has(layer);

/** Puts a layer on top of the page, in its address, so that going back takes it away and a link can lead to it. */
function enter(layer: keyof Layers) {
  if (on(layer)) return;
  const { search } = window.location;
  window.history.pushState({ [layer]: true }, "", search ? `${search}&${layer}` : `?${layer}`);
  useNavStore.getState().showLayers({ [layer]: true });
}

function leave(layer: keyof Layers) {
  if (!on(layer)) return;
  if (leaving) return window.addEventListener("popstate", () => leave(layer), { once: true });
  useNavStore.getState().showLayers({ [layer]: false });
  if (window.history.state?.[layer]) {
    leaving = true;
    window.addEventListener("popstate", () => { leaving = false; }, { once: true });
    window.history.back();
    return;
  }
  // Come to by its address: there is nothing of ours to go back to
  const params = new URLSearchParams(window.location.search);
  params.delete(layer);
  window.history.replaceState(null, "", params.size ? `?${params}` : window.location.pathname);
}

const open = () => enter("player");
const close = () => leave("player");
const setImmersive = (to: boolean) => (to ? enter : leave)("immersive");

/** The full player, a layer over whichever page is open: whether it is there, how to open it, and how to put it away. */
export function useFullPlayer() {
  const { player: isOpen, immersive } = useNavStore((s) => s.layers);
  return { isOpen, open, close, immersive, setImmersive };
}
