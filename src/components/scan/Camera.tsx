"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/components/cx";
import { ScanIcon, TorchIcon } from "@/components/icons";
import type { RawCode } from "@/lib/scan/cert";
import { openReader, type QrState, type Reader } from "./reader";

/** Time between the end of one look and the next: the phone stays cool, and the screen quick. */
const REST_MS = 70;
/** The camera eats the battery: after this long without a slab it waits for a tap. */
const IDLE_MS = 3 * 60_000;
/** Of the picture somebody sees, the part inside the frame is read, so the slab next to it is not. */
const FRAME = { w: 0.88, h: 0.64 };
const MOST_PIXELS = 1280;

/** They said yes since this page was loaded, so coming back to a scanning screen starts it without another tap. */
let allowed = false;

export interface Flash { /** A new one each time. */ id: number; tone: "good" | "again" | "stop"; title: string; text?: string }
const VIBRATE: Record<Flash["tone"], number[]> = { good: [70], again: [25], stop: [50, 60, 50] };
/** Android only: an iPhone does not let a web page vibrate, so the flash has to say it all. */
export function buzz(tone: Flash["tone"]): void {
  try { navigator.vibrate?.(VIBRATE[tone]); } catch {}
}

export interface CameraProps {
  /** What the codes of one look said. Called several times a second. */
  onCodes: (codes: RawCode[], now: number) => void;
  flash: Flash | null;
  /** Before the camera is on: what will happen, in one sentence. */
  why: string;
  children?: ReactNode;
}

type State = "off" | "asking" | "on" | "idle" | { problem: string };

function problemOf(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "The camera is not allowed for this site. You can allow it in your browser’s settings for this page, or type the number below.";
  if (name === "NotSupportedError" || name === "NotFoundError" || name === "OverconstrainedError") return "This device has no camera we can use. Type the number below.";
  if (name === "NotReadableError" || name === "AbortError") return "Another app is using the camera. Close it and try again, or type the number below.";
  return "The camera did not start. Try again, or type the number below.";
}

/** The camera, with a frame to hold the slab in. Asked for only after a tap; let go when this leaves the screen or the phone is put away. */
export function Camera({ onCodes, flash, why, children }: CameraProps) {
  const [state, setState] = useState<State>("off");
  const [qr, setQr] = useState<QrState>("loading");
  const [torch, setTorch] = useState<boolean | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const run = useRef<{ stop: () => void } | null>(null);
  const tell = useRef(onCodes);
  useEffect(() => { tell.current = onCodes; }, [onCodes]);
  const active = useRef(0);

  const stop = useCallback(() => {
    run.current?.stop();
    run.current = null;
    setTorch(null);
  }, []);

  const start = useCallback(async () => {
    stop();
    if (!navigator.mediaDevices?.getUserMedia) {
      setState({ problem: "This browser does not let a page use the camera. Type the number below." });
      return;
    }
    setState("asking");
    let stopped = false;
    let stream: MediaStream | null = null;
    let reader: Reader | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lock: { release(): Promise<void> } | null = null;
    const mine = { stop: () => {
      stopped = true;
      clearTimeout(timer);
      reader?.close();
      stream?.getTracks().forEach((t) => t.stop());
      if (video.current) video.current.srcObject = null;
      void lock?.release();
    } };
    run.current = mine;
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      stream = got;
      // They left while the browser was asking.
      if (stopped || !video.current) { got.getTracks().forEach((t) => t.stop()); return; }
      allowed = true;
      const v = video.current;
      v.srcObject = got;
      await v.play();
      if (stopped) return;
      const track = got.getVideoTracks()[0];
      const can = (track.getCapabilities?.() ?? {}) as { torch?: boolean; focusMode?: string[] };
      if (can.focusMode?.includes("continuous")) track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
      setTorch(can.torch ? false : null);
      // Unplugged, or taken by a phone call.
      track.addEventListener("ended", () => { if (!stopped) { stop(); setState("idle"); } });
      navigator.wakeLock?.request("screen").then((l) => { if (stopped) void l.release(); else lock = l; }, () => {});
      reader = openReader((codes) => { if (stopped) return; active.current = Date.now(); tell.current(codes, Date.now()); }, setQr);
      active.current = Date.now();
      setState("on");
      const canvas = document.createElement("canvas");
      const pen = canvas.getContext("2d", { willReadFrequently: true })!;
      const look = () => {
        if (stopped) return;
        if (Date.now() - active.current > IDLE_MS) { stop(); setState("idle"); return; }
        if (v.videoWidth && v.clientWidth && v.readyState >= 2) {
          // The video fills its box and is cut off at the sides; only what is seen inside the frame counts.
          const scale = Math.max(v.clientWidth / v.videoWidth, v.clientHeight / v.videoHeight);
          const w = Math.min(v.videoWidth, (v.clientWidth * FRAME.w) / scale), h = Math.min(v.videoHeight, (v.clientHeight * FRAME.h) / scale);
          const small = Math.min(1, MOST_PIXELS / Math.max(w, h));
          canvas.width = Math.round(w * small);
          canvas.height = Math.round(h * small);
          pen.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
          reader!.look(canvas, pen.getImageData(0, 0, canvas.width, canvas.height));
        }
        timer = setTimeout(look, REST_MS);
      };
      look();
    } catch (e) {
      mine.stop();
      if (run.current === mine) { run.current = null; setState({ problem: problemOf(e) }); }
    }
  }, [stop]);

  useEffect(() => {
    // After this effect: starting sets state.
    const t = allowed ? setTimeout(() => void start(), 0) : undefined;
    let paused = false;
    const hide = () => {
      if (document.visibilityState === "hidden") { if (run.current) { paused = true; stop(); setState("idle"); } }
      else if (paused) { paused = false; void start(); }
    };
    document.addEventListener("visibilitychange", hide);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", hide); stop(); };
  }, [start, stop]);

  const light = async () => {
    const track = (video.current?.srcObject as MediaStream | null)?.getVideoTracks()[0];
    if (!track || torch === null) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  };

  const on = state === "on";
  const problem = typeof state === "object" ? state.problem : "";
  return (
    <div>
      <div className="relative h-[clamp(13rem,33dvh,22rem)] overflow-hidden rounded-xl border-2 border-ink bg-[#0b1310] text-white" data-camera={typeof state === "string" ? state : "problem"} data-qr={qr}>
        <video ref={video} playsInline muted aria-label="Camera" className={cx("size-full object-cover", !on && "invisible")} />
        {on ? (
          <>
            <div aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 -translate-1/2 rounded-xl border-3 border-[#ffe23d] shadow-[0_0_0_100vmax_rgb(0_0_0/0.45)]" style={{ width: `${FRAME.w * 100}%`, height: `${FRAME.h * 100}%` }} />
            {!flash && <p className="absolute inset-x-0 bottom-1.5 text-center text-sm font-bold">Fill the frame with the label’s code</p>}
            {torch !== null && (
              <button type="button" aria-pressed={torch} onClick={light} className={cx("absolute right-2 bottom-2 z-10 inline-flex min-h-12 items-center gap-2 rounded-lg px-4 font-bold", torch ? "bg-[#ffe23d] text-[#171500]" : "bg-black/70 text-white")}>
                <TorchIcon className="size-5" />{torch ? "Light off" : "Light"}
              </button>
            )}
          </>
        ) : (
          <div className="absolute inset-0 grid place-content-center gap-[min(0.75rem,12px)] px-[min(1.25rem,5vw)] text-center">
            <p className="max-w-sm text-[min(1rem,5.6vw)] leading-snug md:text-base" role={problem ? "alert" : undefined}>{problem || (state === "idle" ? "The camera is resting to save your battery." : why)}</p>
            <button type="button" disabled={state === "asking"} onClick={() => void start()} className="mx-auto inline-flex min-h-14 max-w-full items-center gap-2.5 rounded-lg bg-[#ffe23d] px-[min(1.5rem,6vw)] py-1 text-[min(1.125rem,6vw)] leading-tight font-bold text-[#171500] hover:bg-[#fff3a0] disabled:opacity-60">
              <ScanIcon className="size-6 shrink-0" />{state === "asking" ? "Waiting for the camera…" : problem ? "Try again" : state === "idle" ? "Go on" : "Turn on the camera"}
            </button>
          </div>
        )}
        {flash && (
          <div key={flash.id} aria-hidden="true" data-flash={flash.tone} className={cx("scan-flash pointer-events-none absolute inset-0 grid place-content-center px-4 text-center", flash.tone === "good" ? "bg-[#0f7a55]/92" : flash.tone === "again" ? "bg-[#33463c]/92" : "bg-[#9a1c27]/94")}>
            <span className="type-display text-heading leading-tight wrap-anywhere">{flash.tone === "good" && "✓ "}{flash.title}</span>
            {flash.text && <span className="mt-1 text-lg font-bold">{flash.text}</span>}
          </div>
        )}
      </div>
      {on && qr !== "ready" && (
        <p className="mt-1.5 text-sm text-muted" role="status">
          {qr === "loading" ? "Striped barcodes work already. QR codes in a moment." : "QR codes can’t be read right now: that part did not load. Striped barcodes and typing the number work."}
        </p>
      )}
      {children}
    </div>
  );
}
