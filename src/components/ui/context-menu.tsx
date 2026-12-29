"use client"

import * as React from "react"
import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu"
import { DropdownMenuContent } from "@/components/ui/dropdown-menu"
import { COARSE_QUERY, PHONE_QUERY } from "@/hooks/use-media-query"
import { cn } from "@/lib/utils"
import { GAP_PX, placeOnPhone, visibleRect, type Held, type Place } from "@/lib/menu-place"

/** What is held on a phone. On a desktop the menu needs only the pointer. */
const HeldContext = React.createContext<Held | null>(null)

const isPhone = () => [PHONE_QUERY, COARSE_QUERY].every((q) => window.matchMedia(q).matches)

/** A page under a finger would still scroll. Returns what undoes it. */
function freeze(el: HTMLElement) {
  const frozen: [HTMLElement, string][] = []
  for (let at = el.parentElement; at; at = at.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(at).overflow)) continue
    frozen.push([at, at.style.overflow])
    at.style.overflow = "hidden"
  }
  return () => { for (const [at, was] of frozen) at.style.overflow = was }
}

/** Opens its menu at a right click or a long press. */
function ContextMenu({
  trigger,
  children,
}: {
  /** The element that is pressed. In something marked `data-thing`, all of that is what the menu is about. */
  trigger: React.ReactElement<{ className?: string }>
  /** A ContextMenuContent. */
  children: React.ReactNode
}) {
  const el = React.useRef<HTMLDivElement>(null)
  const [held, setHeld] = React.useState<Held | null>(null)
  // Letting go of a long press can still count as a click on what is under the finger, even once the menu has closed
  const pressed = React.useRef(false)
  const pressAgain = () => { pressed.current = false }
  // React hands on what happens in a menu or a dialog opened from within, which is not a press on this
  const ownOnly = (e: React.SyntheticEvent & { preventBaseUIHandler: () => void }) => {
    if (!e.currentTarget.contains(e.target as Node)) e.preventBaseUIHandler()
  }
  const thaw = React.useRef<() => void>(undefined)
  React.useEffect(() => () => thaw.current?.(), [])
  return (
    <ContextMenuPrimitive.Root
      data-slot="context-menu"
      onOpenChange={(open, { event }) => {
        thaw.current?.()
        thaw.current = undefined
        if (!open) return
        pressed.current = true
        const thing = el.current!.closest<HTMLElement>("[data-thing]") ?? el.current!
        const phone = isPhone()
        if (phone) thaw.current = freeze(thing)
        setHeld(phone ? visibleRect(thing, event) : null)
      }}
    >
      <ContextMenuPrimitive.Trigger
        ref={el}
        data-slot="context-menu-trigger"
        className={cn("pointer-coarse:select-none", !held && "data-popup-open:bg-foreground/8")}
        onPointerDownCapture={pressAgain}
        onKeyDownCapture={pressAgain}
        onTouchStart={ownOnly}
        onContextMenu={ownOnly}
        // The menu has come up under the finger, and an item there would get the click
        onTouchEnd={(e) => { if (pressed.current) e.preventDefault() }}
        onClickCapture={(e) => {
          if (!pressed.current) return
          pressed.current = false
          e.preventDefault()
          e.stopPropagation()
        }}
        render={trigger}
      />
      <HeldContext value={held}>{children}</HeldContext>
    </ContextMenuPrimitive.Root>
  )
}

type ContentProps = Omit<React.ComponentProps<typeof DropdownMenuContent>, "side" | "align" | "anchor" | "backdrop">

/** At the pointer; on a phone clear of what is held, which stays lit while the rest dims. */
function ContextMenuContent(props: ContentProps) {
  const held = React.use(HeldContext)
  if (held) return <PhoneContent held={held} {...props} />
  return <DropdownMenuContent sideOffset={4} alignOffset={4} collisionAvoidance={{ side: "flip", align: "flip" }} {...props} />
}

function PhoneContent({ held, ...props }: ContentProps & { held: Held }) {
  const [place, setPlace] = React.useState<Place>({ side: "top", y: held.top })
  // As high as it wants to be, before it is fitted in
  const measure = React.useCallback((popup: HTMLDivElement | null) => {
    if (popup) setPlace(placeOnPhone(held, popup.offsetHeight, window.innerHeight))
  }, [held])
  const anchor = React.useMemo(() => ({ getBoundingClientRect: () => new DOMRect(0, place.y, window.innerWidth, 0) }), [place])
  return (
    <DropdownMenuContent
      ref={measure}
      anchor={anchor}
      side={place.side}
      sideOffset={GAP_PX}
      align="center"
      collisionAvoidance={{ side: "none", align: "none" }}
      backdrop={
        <ContextMenuPrimitive.Backdrop
          className="pointer-events-none fixed z-50 shadow-[0_0_0_200vmax] shadow-background/60 duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
          style={{ top: held.top, left: held.left, width: held.width, height: held.bottom - held.top, borderRadius: held.radius }}
        />
      }
      {...props}
    />
  )
}

export { ContextMenu, ContextMenuContent }
