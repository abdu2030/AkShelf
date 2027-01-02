"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [isCopied, setIsCopied] = useState(false);
  const Icon = isCopied ? Check : Copy;
  return (
    <Button
      type="button"
      variant="secondary"
      className="gap-2"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setIsCopied(true),
          () => setIsCopied(false), // Not allowed by the browser. The text can be selected.
        )
      }
    >
      <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
      <span aria-live="polite">{isCopied ? "Copied" : label}</span>
    </Button>
  );
}
