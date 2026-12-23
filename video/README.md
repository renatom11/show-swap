# ShowSwap explainer video

`out/showswap-explainer.mp4` (1920x1080, 30 fps, H.264 + AAC, about 98 s) and `out/captions.srt`.

| File | What it is |
| --- | --- |
| `scenes.json` | Narration, one entry per scene (`text` = captions, optional `tts` = spelling for the voice) |
| `script.md` | The same script, readable |
| `showswap.py` | Manim Community scenes, one class per narration clip |
| `audio/*.wav`, `audio/timings.json` | Narration clips and per-sentence start/end times |
| `tools/tts_kokoro.py` | Generates the narration (Kokoro-82M v1.0, voice `af_heart`) |
| `tools/build.py` | Renders all scenes, lays the audio under them, writes the mp4 and the srt |
| `tools/shots.sh` | Pulls exact frames into 2x2 contact sheets for review |

## How sync works

The narration is synthesised one sentence at a time, so `audio/timings.json` knows when every sentence
starts. Each scene class in `showswap.py` cues its animations on those times (`self.cue(i, frac)`) and
holds until clip length + 0.7 s. `tools/build.py` then measures each rendered scene and delays its audio
clip to that scene's start, so picture and voice cannot drift.

## Re-render

System packages (Debian/Ubuntu): `apt-get install -y ffmpeg libcairo2-dev libpango1.0-dev pkg-config fonts-inter`

```sh
cd video

# 1. animation env
python3 -m venv .venv && .venv/bin/pip install -U pip setuptools wheel && .venv/bin/pip install manim==0.22.1

# 2. render + assemble (about 2 minutes on 4 cores)
.venv/bin/python tools/build.py -q h          # -q l for a fast 480p preview
.venv/bin/python tools/build.py -q h --only S7Search   # re-render one scene, then re-assemble
.venv/bin/python tools/build.py -q h --no-render       # re-assemble only

# 3. review frames
tools/shots.sh /tmp/shots 4 12 20 30 40 50 60 70 80 90 97
```

## Re-generate the narration (only if the script changes)

Kokoro needs Python <= 3.12, so it gets its own env. Model files come from the kokoro-onnx GitHub release.

```sh
uv venv --python 3.12 .tts && uv pip install --python .tts/bin/python kokoro-onnx soundfile
mkdir -p models && cd models
curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
cd .. && .tts/bin/python tools/tts_kokoro.py --models models --voice af_heart
```

Then run `tools/build.py` again; animation timing follows the new clips automatically. Scene durations
change with the audio, so check the cue fractions (`self.cue(i, 0.4)` style) in any scene whose wording changed.

To swap in a different voice (for example a hosted TTS), write one wav per scene to `audio/<id>.wav` and
update `audio/timings.json` with the same shape: `duration` and a `sentences` list of `{text, start, end}`.
