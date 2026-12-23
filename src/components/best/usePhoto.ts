"use client";
import { useCallback, useEffect, useState } from "react";
import { shrink } from "@/app/eyes/[id]/shrink";
import { dropPhoto, readPhoto, savePhoto, type PhotoSide } from "./kept";

/** One photo of one side of one copy. It is read from this phone and written to this phone, nowhere else. */
export function usePhoto(who: number, slug: string, id: number, side: PhotoSide) {
  const [url, setUrl] = useState<string | null>(null);
  const [trouble, setTrouble] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    void readPhoto(who, slug, id, side).then((b) => { if (alive) setUrl(b && URL.createObjectURL(b)); });
    return () => { alive = false; };
  }, [who, slug, id, side]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const take = useCallback(async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setTrouble("");
    try {
      // Drawn again at a size that is enough to measure on. That also leaves out the place and time the camera wrote in it.
      const small = await shrink(file);
      setUrl(URL.createObjectURL(small));
      await savePhoto(who, slug, id, side, small).catch(() => setTrouble("This phone has no room to keep the photo. You can use it until you leave this page."));
    } catch {
      setTrouble("This phone cannot read that picture. Take it with the camera, or carry on without one.");
    }
    setBusy(false);
  }, [who, slug, id, side]);
  const drop = useCallback(() => { setUrl(null); void dropPhoto(who, slug, id, side); }, [who, slug, id, side]);
  return { url, trouble, busy, take, drop };
}
