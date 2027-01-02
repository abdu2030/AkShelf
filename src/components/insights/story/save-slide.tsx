"use client";

import React, { useEffect, useRef, useState } from "react";
import { Download, Share2 } from "lucide-react";
import { FilmReel } from "@/components/insights/film-reel";
import { buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { tellSlide } from "@/lib/insights/describe";
import type { Review, Slide } from "@/lib/insights/review";

interface SaveSlideProps {
  slide: Slide;
  review: Review;
}

function Preview({ slide, review }: SaveSlideProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let isOpen = true;
    let url: string | undefined;
    // Only who saves a slide needs the code that draws it.
    import("./slide-image")
      .then(({ makeSlideImage }) => makeSlideImage(slide, review, ref.current!))
      .then((file) => {
        if (!isOpen) return;
        url = URL.createObjectURL(file);
        setImage({ file, url });
      })
      .catch(() => {
        if (isOpen) setProblem("The image could not be made. Close this and try again.");
      });
    return () => {
      isOpen = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [slide, review]);

  const canShare = image && navigator.canShare?.({ files: [image.file] });
  const share = async () => {
    try {
      await navigator.share({ files: [image!.file] });
    } catch (error) {
      // Who closes the list of apps has changed their mind, and that is no problem.
      if ((error as Error).name !== "AbortError")
        setProblem("This device did not share the image. Save it instead.");
    }
  };

  const { headline, detail } = tellSlide(slide, review);
  return (
    <div ref={ref} className="story-save">
      <div className="story-save-image">
        {image ? (
          // The image is in memory, so there is nothing to optimize.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image.url} alt={`${headline}. ${detail}`.trim()} />
        ) : (
          !problem && <FilmReel />
        )}
      </div>
      <div className="story-save-side">
        <DialogTitle>Save this slide</DialogTitle>
        <DialogDescription>
          The image is made on this device. Nothing is uploaded.
        </DialogDescription>
        <p role="status" className={problem ? "text-sm text-ink" : "sr-only"}>
          {problem ?? (image ? "The image is ready." : "The image is being made.")}
        </p>
        {/* As high as its buttons before they are there, so that nothing jumps */}
        <div className="flex min-h-11 gap-3">
          {image && (
            <a
              href={image.url}
              download={image.file.name}
              className={buttonVariants({
                pill: true,
                className: "flex-1 gap-2 whitespace-nowrap px-3",
              })}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Save image
            </a>
          )}
          {canShare && (
            <button
              type="button"
              onClick={share}
              className={buttonVariants({
                variant: "secondary",
                pill: true,
                className: "flex-1 gap-2 whitespace-nowrap px-3",
              })}
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              Share
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Shows the slide as an image, which can be saved or given to another app. */
export const SaveSlide = ({
  open,
  onOpenChange,
  ...props
}: SaveSlideProps & { open: boolean; onOpenChange: (open: boolean) => void }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent data-theme="dark" className="text-ink">
      <Preview {...props} />
    </DialogContent>
  </Dialog>
);
