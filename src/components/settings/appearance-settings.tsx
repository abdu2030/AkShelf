"use client";

import { Palette } from "lucide-react";
import { useTheme } from "@/components/layout/theme";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

export function AppearanceSettings() {
  const {
    theme,
    setTheme,
    reduceTransparency,
    setReduceTransparency,
    reduceMotion,
    setReduceMotion,
    mounted,
  } = useTheme();

  return (
    <section className="panel p-6 space-y-6">
      <div className="flex items-center gap-2.5 text-accent">
        <Palette className="h-5 w-5" aria-hidden="true" />
        <h2 className="text-lg font-bold font-display text-ink">Appearance</h2>
      </div>

      {/* Theme selector */}
      <div className="space-y-3">
        <label className="text-sm font-semibold text-ink block">Theme</label>
        <div className="flex items-center gap-2">
          <Button
            variant={mounted ? (theme === "system" ? "primary" : "secondary") : "primary"}
            size="medium"
            aria-pressed={mounted && theme === "system"}
            onClick={() => setTheme("system")}
          >
            System
          </Button>
          <Button
            variant={mounted && theme === "dark" ? "primary" : "secondary"}
            size="medium"
            aria-pressed={mounted && theme === "dark"}
            onClick={() => setTheme("dark")}
          >
            Dark
          </Button>
          <Button
            variant={mounted && theme === "light" ? "primary" : "secondary"}
            size="medium"
            aria-pressed={mounted && theme === "light"}
            onClick={() => setTheme("light")}
          >
            Light
          </Button>
        </div>
      </div>

      <div className="pt-2 border-t border-divider dark:border-divider space-y-4">
        <Switch
          checked={mounted ? reduceTransparency : false}
          onCheckedChange={setReduceTransparency}
          label="Reduce transparency"
          description="Keep artwork stages and overlays fully opaque"
        />

        <Switch
          checked={mounted ? reduceMotion : false}
          onCheckedChange={setReduceMotion}
          label="Reduce motion"
          description="Disable animated transforms, shimmers, and slide transitions"
        />
      </div>
    </section>
  );
}
