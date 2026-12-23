"""Render every scene with Manim, lay the narration under it, write captions.

Usage: python tools/build.py [-q l|m|h] [--only S1Case ...] [--no-render]
Output: out/showswap-explainer.mp4 and out/captions.srt
"""
import argparse
import json
import pathlib
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCENES = [("S1Case", "s1_case"), ("S2Floor", "s2_floor"), ("S3Apps", "s3_apps"), ("S4Import", "s4_import"),
          ("S5Where", "s5_where"), ("S6Intent", "s6_intent"), ("S7Search", "s7_search"),
          ("S8Reserve", "s8_reserve"), ("S9Close", "s9_close")]
QDIR = {"l": "480p15", "m": "720p30", "h": "1080p30"}
LEAD = 0.6  # must match showswap.py

ap = argparse.ArgumentParser()
ap.add_argument("-q", default="h", choices=QDIR)
ap.add_argument("--only", nargs="*")
ap.add_argument("--no-render", action="store_true")
ap.add_argument("--jobs", type=int, default=4)
args = ap.parse_args()


def run(cmd, **kw):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, **kw)
    if r.returncode:
        sys.exit(f"FAILED: {' '.join(map(str, cmd))}\n{r.stdout[-3000:]}\n{r.stderr[-3000:]}")
    return r.stdout + r.stderr


def probe(path):
    return float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)]))


def render(cls):
    out = run([sys.executable, "-m", "manim", "render", f"-q{args.q}", "--fps", "30" if args.q != "l" else "15",
               "--disable_caching", "--media_dir", "media", "showswap.py", cls])
    for line in out.splitlines():
        if line.startswith("!!"):
            print(line)
    print("rendered", cls)


if not args.no_render:
    todo = [c for c, _ in SCENES if not args.only or c in args.only]
    with ThreadPoolExecutor(args.jobs) as ex:
        list(ex.map(render, todo))

vdir = ROOT / "media" / "videos" / "showswap" / QDIR[args.q]
clips = [vdir / f"{c}.mp4" for c, _ in SCENES]
timings = json.loads((ROOT / "audio" / "timings.json").read_text())
out = ROOT / "out"
out.mkdir(exist_ok=True)

# Scene start times come from the rendered clips, so audio follows the picture exactly.
starts, t = [], 0.0
for c in clips:
    starts.append(t)
    t += probe(c)
total = t

# 1) picture: concat the scene clips
lst = ROOT / "media" / "concat.txt"
lst.write_text("".join(f"file '{c}'\n" for c in clips))
silent = ROOT / "media" / "picture.mp4"
run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", silent])

# 2) narration: each clip delayed to its scene start (+LEAD for the first)
cmd, filt, labels = ["ffmpeg", "-y"], [], []
offsets = {}
for i, (_, sid) in enumerate(SCENES):
    off = starts[i] + (LEAD if i == 0 else 0.0)
    offsets[sid] = off
    cmd += ["-i", ROOT / "audio" / f"{sid}.wav"]
    filt.append(f"[{i}:a]adelay={int(round(off * 1000))}:all=1[a{i}]")
    labels.append(f"[a{i}]")
filt.append(f"{''.join(labels)}amix=inputs={len(SCENES)}:normalize=0,apad=whole_dur={total:.3f},"
            f"loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[a]")
narr = ROOT / "media" / "narration.wav"
run(cmd + ["-filter_complex", ";".join(filt), "-map", "[a]", "-t", f"{total:.3f}", narr])

# 3) mux
final = out / "showswap-explainer.mp4"
run(["ffmpeg", "-y", "-i", silent, "-i", narr, "-map", "0:v", "-map", "1:a",
     "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "30",
     "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-t", f"{total:.3f}", final])


# 4) captions: one cue per sentence
def ts(x):
    ms = int(round(x * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


cues = []
for _, sid in SCENES:
    for s in timings[sid]["sentences"]:
        cues.append((offsets[sid] + s["start"], offsets[sid] + s["end"], s["text"]))
srt = "".join(f"{i}\n{ts(a)} --> {ts(b)}\n{txt}\n\n" for i, (a, b, txt) in enumerate(cues, 1))
(out / "captions.srt").write_text(srt)

print(f"wrote {final} ({probe(final):.2f}s) and captions.srt ({len(cues)} cues)")
for (c, sid), s in zip(SCENES, starts):
    print(f"  {s:7.2f}  {c}")
