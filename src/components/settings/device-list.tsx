"use client";

import { useEffect, useRef, useState, useTransition, ViewTransition } from "react";
import { Laptop, MonitorSmartphone, Smartphone } from "lucide-react";
import {
  signOutDeviceAction,
  signOutOtherDevicesAction,
  type DeviceAnswer,
} from "@/actions/devices";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LocalTime } from "@/components/ui/local-time";
import { useToast } from "@/components/ui/toast";

export interface DeviceListProps {
  devices: {
    id: string;
    name: string;
    signedInAt: string;
    /** Such as "2 hours ago". */
    lastUsed: string;
    isCurrent: boolean;
  }[];
}

const EVERY_OTHER = "every-other";

export function DeviceList({ devices }: DeviceListProps) {
  const { showToast } = useToast();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [signOuts, setSignOuts] = useState(0);
  const [isPending, startTransition] = useTransition();
  const [task, setTask] = useState("");
  const [isConfirming, setIsConfirming] = useState(false);
  const others = devices.filter((device) => !device.isCurrent);

  // The button that was pressed is gone. An effect, because closing the dialog returns the focus
  // to that button first.
  useEffect(() => {
    if (signOuts > 0) headingRef.current?.focus();
  }, [signOuts]);

  const run = (id: string, action: () => Promise<DeviceAnswer>, success: string) => {
    setTask(id);
    startTransition(async () => {
      const { error } = await action();
      setIsConfirming(false);
      if (!error) setSignOuts((count) => count + 1);
      showToast(error ? { type: "error", message: error } : { type: "success", message: success });
    });
  };

  return (
    <section className="panel space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-accent">
          <MonitorSmartphone className="h-5 w-5" aria-hidden="true" />
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-lg font-bold text-ink outline-none"
          >
            Where you are signed in
          </h2>
        </div>
        {others.length > 0 && (
          <Button variant="secondary" onClick={() => setIsConfirming(true)}>
            Sign out all others
          </Button>
        )}
      </div>

      <ul className="space-y-2.5">
        {devices.map(({ id, name, signedInAt, lastUsed, isCurrent }) => {
          const Icon = /iPhone|iPad|Android/.test(name) ? Smartphone : Laptop;
          return (
            <ViewTransition key={id} update="card-shift" exit="card-out" default="none">
              <li className="glass-1 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-divider p-4">
                <Icon className="h-5 w-5 shrink-0 text-ink-soft" aria-hidden="true" />
                <div className="min-w-0 flex-1 basis-48 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                    {name}
                    {isCurrent && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] text-status-watched-text">
                        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                        This device
                      </span>
                    )}
                  </p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    {isCurrent ? "In use now" : `Last used ${lastUsed}`}
                    {" · Signed in "}
                    <LocalTime iso={signedInAt} />
                  </p>
                </div>
                {!isCurrent && (
                  <Button
                    variant="secondary"
                    aria-label={`Sign out ${name}, last used ${lastUsed}`}
                    disabled={isPending}
                    isLoading={isPending && task === id}
                    onClick={() =>
                      run(id, () => signOutDeviceAction(id), `${name} has been signed out.`)
                    }
                  >
                    Sign out
                  </Button>
                )}
              </li>
            </ViewTransition>
          );
        })}
      </ul>

      <p className="max-w-xl text-xs leading-relaxed text-ink-muted">
        {others.length > 0
          ? "Do you see a device that is not yours? Sign it out, then change your password in Settings."
          : "No other device is signed in."}
      </p>

      <Dialog open={isConfirming} onOpenChange={setIsConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sign out all other devices?</DialogTitle>
            <DialogDescription>
              They need your password to sign in again. This device stays signed in.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose className={buttonVariants({ variant: "secondary" })}>Cancel</DialogClose>
            <Button
              isLoading={isPending && task === EVERY_OTHER}
              onClick={() =>
                run(
                  EVERY_OTHER,
                  signOutOtherDevicesAction,
                  "Every other device has been signed out.",
                )
              }
            >
              Sign out
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
