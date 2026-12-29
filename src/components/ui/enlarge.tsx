"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { DialogClose, DialogOverlay, DialogPortal, DialogTitle, DialogTrigger, Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Longest side to ask for: enough for a large screen. */
export const ENLARGED_PX = 1600;

/** Makes a picture open whole, over the page. Tapping anywhere closes it again. */
export function Enlarge({ src, title, className, children }: { src: string; title: string; className?: string; children: React.ReactNode }) {
  return (
    <Dialog>
      <DialogTrigger
        className={cn("block shrink-0 cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", className)}
        aria-label={`Enlarge ${title}`}
      >
        {children}
      </DialogTrigger>
      <DialogPortal>
        <DialogOverlay className="bg-black/80" />
        <DialogPrimitive.Popup
          // A key goes back to the picture, but after a tap it would leave Space opening it again
          finalFocus={(closedBy) => closedBy === "keyboard"}
          className="fixed inset-0 z-50 outline-none duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          <DialogTitle className="sr-only">{title}</DialogTitle>
          <DialogClose className="flex size-full cursor-zoom-out items-center justify-center p-4" aria-label="Close">
            <Picture key={src} src={src} title={title} />
          </DialogClose>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}

function Picture({ src, title }: { src: string; title: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <p className="text-sm text-white/80">The picture could not be loaded</p>;
  return (
    <>
      <Loader2 className="absolute size-6 animate-spin text-white/60" />
      <img
        src={src}
        alt={title}
        onError={() => setFailed(true)}
        className="relative max-h-full max-w-full rounded-lg object-contain shadow-2xl"
      />
    </>
  );
}
