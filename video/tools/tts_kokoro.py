"""Generate one narration clip per scene with Kokoro-82M v1.0 (local neural TTS, ONNX).

Usage: python tools/tts_kokoro.py --models DIR [--voice af_heart] [--speed 1.0]
DIR must hold kokoro-v1.0.onnx and voices-v1.0.bin (see README.md).
Writes audio/<scene id>.wav (24 kHz mono) and audio/timings.json (per-sentence start/end).
"""
import argparse, json, pathlib, re
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = pathlib.Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser()
ap.add_argument("--models", required=True)
ap.add_argument("--voice", default="af_heart")
ap.add_argument("--speed", type=float, default=1.0)
args = ap.parse_args()

m = pathlib.Path(args.models)
kokoro = Kokoro(str(m / "kokoro-v1.0.onnx"), str(m / "voices-v1.0.bin"))
scenes = json.loads((ROOT / "scenes.json").read_text())
out = ROOT / "audio"
out.mkdir(exist_ok=True)


def trim(a, sr, thresh=0.004, pad=0.06):
    """Cut leading/trailing near-silence so clip length == speech length."""
    idx = np.where(np.abs(a) > thresh)[0]
    if len(idx) == 0:
        return a
    p = int(pad * sr)
    return a[max(idx[0] - p, 0): idx[-1] + p]


GAP = 0.28  # pause between sentences, seconds
timings = {}
for sc in scenes:
    # One synthesis per sentence, so every sentence start is known exactly
    # and the animation can cue on it.
    spoken = re.split(r"(?<=[.?!])\s+", sc.get("tts", sc["text"]).strip())
    shown = re.split(r"(?<=[.?!])\s+", sc["text"].strip())
    assert len(spoken) == len(shown), sc["id"]
    chunks, cues, t = [], [], 0.0
    for i, (say, show) in enumerate(zip(spoken, shown)):
        audio, sr = kokoro.create(say, voice=args.voice, speed=args.speed, lang="en-us")
        audio = trim(audio, sr)
        cues.append({"text": show, "start": round(t, 3), "end": round(t + len(audio) / sr, 3)})
        chunks.append(audio)
        t += len(audio) / sr
        if i < len(spoken) - 1:
            chunks.append(np.zeros(int(GAP * sr), dtype=audio.dtype))
            t += GAP
    audio = np.concatenate(chunks)
    sf.write(out / f"{sc['id']}.wav", audio, sr)
    timings[sc["id"]] = {"duration": round(len(audio) / sr, 3), "sentences": cues}
    print(sc["id"], timings[sc["id"]]["duration"], [c["start"] for c in cues])

(out / "timings.json").write_text(json.dumps(timings, indent=2) + "\n")
print("total", round(sum(v["duration"] for v in timings.values()), 2))
