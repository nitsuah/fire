import json
import sys
import wave

import numpy as np


def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: synth.py SPOT_JSON OUTPUT_WAV")

    try:
        with open(sys.argv[1], encoding="utf-8") as source:
            spot = json.load(source)
        duration = float(spot["duration"])
        narration = spot.get("narration", [])
        if duration <= 0 or not isinstance(narration, list):
            raise ValueError("duration must be positive and narration must be a list")
        cue_times = [float(line["t"]) for line in narration]
    except (OSError, json.JSONDecodeError, KeyError, TypeError, ValueError) as error:
        raise SystemExit(f"invalid spot configuration: {error}") from error

    sample_rate = 44100
    count = int(sample_rate * duration)
    t = np.arange(count) / sample_rate
    chords = [
        (110, 164.81, 220),
        (87.31, 130.81, 174.61),
        (130.81, 196, 261.63),
        (98, 146.83, 196),
    ]
    music = np.zeros(count)

    for bar, start in enumerate(np.arange(0, duration, 2.0)):
        mask = (t >= start) & (t < min(duration, start + 2.4))
        local = np.maximum(0, t[mask] - start)
        envelope = np.minimum(1, local / 0.35) * np.minimum(
            1, (2.4 - local) / 0.6
        )
        for frequency in chords[bar % len(chords)]:
            music[mask] += (
                np.sin(2 * np.pi * frequency * t[mask]) * envelope * 0.025
            )

    for start in cue_times:
        if start < 0 or start >= duration:
            continue
        i = int(start * sample_rate)
        length = min(int(0.22 * sample_rate), count - i)
        if length > 0:
            cue = np.arange(length) / sample_rate
            music[i : i + length] += (
                0.055 * np.sin(2 * np.pi * 880 * cue) * np.exp(-cue * 20)
            )

    fade = np.minimum(1, t / 0.5) * np.minimum(1, (duration - t) / 1.0)
    stereo = np.stack([music * fade, music * fade], axis=1)
    pcm = (np.clip(stereo, -0.95, 0.95) * 32767).astype(np.int16)
    with wave.open(sys.argv[2], "wb") as output:
        output.setnchannels(2)
        output.setsampwidth(2)
        output.setframerate(sample_rate)
        output.writeframes(pcm.tobytes())


if __name__ == "__main__":
    main()
