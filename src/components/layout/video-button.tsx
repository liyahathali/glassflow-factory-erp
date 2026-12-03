"use client";
import { PlayCircle } from "lucide-react";
import { useState } from "react";
import { Modal } from "@/components/ui";
import { tr } from "@/lib/i18n";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const DEMO_VIDEO = `${base}/videos/glassflow-demo-ta.mp4`;
export const DEMO_POSTER = `${base}/videos/glassflow-demo-ta.jpg`;

/** ▶ Video button: opens the Tamil app tour in a pop-up player. */
export function VideoButton({ compact }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={tr("Watch the app demo video")}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-molten-500/15 px-2.5 text-xs font-semibold text-molten-600 transition hover:bg-molten-500/25 dark:text-molten-400">
        <PlayCircle className="h-4 w-4" />
        {!compact && <span className="hidden sm:inline">{tr("Video")}</span>}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={tr("App demo video (Tamil)")} wide>
        {open && (
          <video className="aspect-video w-full rounded-xl bg-black" controls autoPlay playsInline preload="metadata" poster={DEMO_POSTER}>
            <source src={DEMO_VIDEO} type="video/mp4" />
            {tr("Your browser cannot play this video.")}
          </video>
        )}
        <p className="muted mt-3 text-xs">{tr("The video uses sample data to show every feature. Your own app shows your real factory data.")}</p>
      </Modal>
    </>
  );
}
