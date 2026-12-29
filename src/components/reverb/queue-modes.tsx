import { Repeat, Repeat1, Shuffle } from "lucide-react";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { cn } from "@/lib/utils";

const MODE = "size-11 rounded-full flex items-center justify-center transition-colors";
const tone = (on: boolean) => (on ? "text-foreground" : "text-muted-foreground hover:text-foreground");

export function ShuffleButton() {
  const { state, dispatch } = useReverbSession();
  const on = state.unshuffled !== null;
  return (
    <button onClick={() => dispatch({ type: "SHUFFLE" })} className={cn(MODE, tone(on))} aria-label="Shuffle" aria-pressed={on} title="Shuffle">
      <Shuffle className="size-4" />
    </button>
  );
}

export function RepeatButton() {
  const { state: { repeat }, dispatch } = useReverbSession();
  const Icon = repeat === "one" ? Repeat1 : Repeat;
  return (
    <button onClick={() => dispatch({ type: "REPEAT" })} className={cn(MODE, tone(repeat !== "off"))} aria-label={`Repeat: ${repeat}`} title={`Repeat: ${repeat}`}>
      <Icon className="size-4" />
    </button>
  );
}
