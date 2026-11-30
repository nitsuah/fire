import json
import sys
import wave

import numpy as np

spot = json.load(open(sys.argv[1], encoding="utf-8"))
sample_rate = 44100
duration = float(spot["duration"])
count = int(sample_rate * duration)
t = np.arange(count) / sample_rate
beat = 0.5
chords = [(110, 164.81, 220), (87.31, 130.81, 174.61), (130.81, 196, 261.63), (98, 146.83, 196)]
music = np.zeros(count)

for bar, start in enumerate(np.arange(0, duration, 2.0)):
    mask = (t >= start) & (t < min(duration, start + 2.4))
    local = np.maximum(0, t[mask] - start)
    envelope = np.minimum(1, local / 0.35) * np.minimum(1, (2.4 - local) / 0.6)
    for frequency in chords[bar % len(chords)]:
        music[mask] += np.sin(2 * np.pi * frequency * t[mask]) * envelope * 0.025

for line in spot.get("narration", []):
    start = float(line["t"])
    i = int(start * sample_rate)
    length = min(int(0.22 * sample_rate), count - i)
    if length > 0:
        cue = np.arange(length) / sample_rate
        music[i : i + length] += 0.055 * np.sin(2 * np.pi * 880 * cue) * np.exp(-cue * 20)

fade = np.minimum(1, t / 0.5) * np.minimum(1, (duration - t) / 1.0)
stereo = np.stack([music * fade, music * fade], axis=1)
pcm = (np.clip(stereo, -0.95, 0.95) * 32767).astype(np.int16)
with wave.open(sys.argv[2], "wb") as output:
    output.setnchannels(2)
    output.setsampwidth(2)
    output.setframerate(sample_rate)
    output.writeframes(pcm.tobytes())
