"""Normalize original Sound WAV takes and export four offline PCM assets."""

from array import array
from math import sqrt
from pathlib import Path
import sys
import wave

RATE = 24000
OUTPUT = Path(__file__).resolve().parents[2] / "assets" / "original" / "runtime" / "audio"


def mono(path):
    with wave.open(path, "rb") as source:
        assert (source.getframerate(), source.getnchannels(), source.getsampwidth()) == (48000, 2, 2)
        stereo = array("h", source.readframes(source.getnframes()))
    # Average adjacent samples for downsampling, as well as the two stereo channels.
    return [sum(stereo[i:i + 4]) / 4 for i in range(0, len(stereo), 4)]


def export(name, samples, rms):
    gain = min(rms / sqrt(sum(x * x for x in samples) / len(samples)), 13000 / max(map(abs, samples)))
    pcm = array("h", (round(x * gain) for x in samples))
    with wave.open(str(OUTPUT / (name + ".wav")), "wb") as output:
        output.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        output.writeframes(pcm.tobytes())


if __name__ == "__main__":
    OUTPUT.mkdir(exist_ok=True)
    effects, forest = map(mono, sys.argv[1:])
    for name, begin, end in (("jump", .43, .97), ("land", 1.91, 2.37), ("cheer", 3.42, 4.85)):
        samples = effects[round(begin * RATE):round(end * RATE)]
        for i in range(RATE // 65):
            samples[i] *= i / (RATE // 65)
        for i in range(RATE // 12):
            samples[-1 - i] *= i / (RATE // 12)
        export(name, samples, 1550)

    # Crossfade the end into the start, then end immediately before the interior.
    overlap = RATE
    seam = [forest[-overlap + i] * (1 - i / overlap) + forest[i] * i / overlap for i in range(overlap)]
    export("ambience", forest[overlap:-overlap] + seam, 1050)
