"use client";

import { Settings as SettingsIcon } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { useSettingsStore, type Settings } from "@/stores/settings-store";
import { DESKTOP_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { useNavStore } from "@/stores/nav-store";

const themes: { value: Settings["theme"]; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
];

const reverbViews: { value: Settings["reverbView"]; label: string }[] = [
  { value: "scope", label: "Scope" },
  { value: "art", label: "Art" },
  { value: "both", label: "Both" },
];

const lyricsViews: { value: Settings["lyricsView"]; label: string }[] = [
  { value: "lines", label: "Lines" },
  { value: "scroll", label: "Scroll" },
  { value: "focus", label: "Focus" },
  { value: "side", label: "Side" },
  { value: "off", label: "Off" },
];

function ToggleGroup<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-md border border-border overflow-hidden">
      {options.map((opt) => (
        <button
          key={opt.value}
          onClick={() => onChange(opt.value)}
          className={`flex-1 px-3 py-1.5 text-xs font-medium transition-colors ${
            value === opt.value
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground hover:bg-accent"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 pointer-coarse:h-7 pointer-coarse:w-12 shrink-0 items-center rounded-full transition-colors ${
        checked ? "bg-primary" : "bg-muted-foreground/40"
      }`}
    >
      <span
        className={`block size-3.5 pointer-coarse:size-5 rounded-full bg-background transition-transform ${
          checked ? "translate-x-[18px] pointer-coarse:translate-x-6" : "translate-x-[3px] pointer-coarse:translate-x-1"
        }`}
      />
    </button>
  );
}

export function SettingsSheet() {
  const open = useNavStore((s) => s.settingsOpen);
  const close = useNavStore((s) => s.closeSettings);
  const settings = useSettingsStore();
  const set = settings.set;
  const desktop = useMediaQuery(DESKTOP_QUERY);

  return (
    <Sheet open={open} onOpenChange={(v) => !v && close()}>
      <SheetContent side="bottom" showCloseButton={false}>
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <SettingsIcon className="size-4" />
            Settings
          </SheetTitle>
          <SheetDescription>Configure Rig preferences</SheetDescription>
        </SheetHeader>

        <div className="px-4 pb-6 space-y-6">
          {/* General */}
          <section className="space-y-3">
            <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              General
            </h3>
            <div className="flex items-center justify-between">
              <span className="text-sm">Theme</span>
              <ToggleGroup
                options={themes}
                value={settings.theme}
                onChange={(v) => set("theme", v)}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm">Moving ridgeline on Home</span>
              <Toggle
                label="Moving ridgeline on Home"
                checked={settings.homeMotion}
                onChange={(v) => set("homeMotion", v)}
              />
            </div>
          </section>

          {/* Playback */}
          <section className="space-y-3">
            <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Playback
            </h3>
            <div className="flex items-center justify-between">
              <span className="text-sm">Volume normalization</span>
              <Toggle
                label="Volume normalization"
                checked={settings.normalizationEnabled}
                onChange={(v) => set("normalizationEnabled", v)}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm">Reverb display</span>
              <ToggleGroup
                options={reverbViews}
                value={settings.reverbView}
                onChange={(v) => set("reverbView", v)}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm">Lyrics display</span>
              <ToggleGroup
                options={lyricsViews.filter((o) => desktop || o.value !== "side")}
                value={settings.lyricsView}
                onChange={(v) => set("lyricsView", v)}
              />
            </div>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
