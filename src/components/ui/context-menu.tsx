"use client"

import * as React from "react"
import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu"

/** Opens its menu at a right click or a long press. The content is made of the dropdown menu's parts. */
function ContextMenu({
  trigger,
  children,
}: {
  /** The element that is pressed. */
  trigger: React.ReactElement<{ className?: string }>
  children: React.ReactNode
}) {
  // Letting go of a long press can still count as a click on what is under the finger, even once the menu has closed
  const pressed = React.useRef(false)
  const pressAgain = () => { pressed.current = false }
  return (
    <ContextMenuPrimitive.Root data-slot="context-menu" onOpenChange={(open) => { if (open) pressed.current = true }}>
      <ContextMenuPrimitive.Trigger
        data-slot="context-menu-trigger"
        className="pointer-coarse:select-none"
        onPointerDownCapture={pressAgain}
        onKeyDownCapture={pressAgain}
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
      {children}
    </ContextMenuPrimitive.Root>
  )
}

export { ContextMenu }
