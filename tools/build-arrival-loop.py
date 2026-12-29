"""Build a continuous 24-bit PCM loop from the user-provided Arrival WAV.

The last three seconds are crossfaded with the first three seconds. Playback
starts at the end of that opening section, so the file boundary joins adjacent
samples of the original recording. The CC0 original remains untouched.
"""
from pathlib import Path
import wave

source = Path('assets/music/arrival.wav')
target = Path('assets/music/arrival-loop.wav')
with wave.open(str(source), 'rb') as sound:
    channels, width, rate, frames, compression, _ = sound.getparams()
    if (channels, width, rate, compression) != (2, 3, 44100, 'NONE'):
        raise ValueError('Unexpected Arrival WAV format')
    overlap = 3 * rate
    if frames < overlap * 2:
        raise ValueError('Arrival is too short for the loop')
    data = sound.readframes(frames)

stride = channels * width
first = data[:overlap * stride]
last = data[(frames - overlap) * stride:]
result = bytearray(data[overlap * stride:(frames - overlap) * stride])
for i in range(overlap):
    fraction = (i + 1) / overlap
    for channel in range(channels):
        offset = i * stride + channel * width
        a = int.from_bytes(last[offset:offset + width], 'little', signed=True)
        b = int.from_bytes(first[offset:offset + width], 'little', signed=True)
        value = round(a * (1 - fraction) + b * fraction)
        result.extend(value.to_bytes(width, 'little', signed=True))
with wave.open(str(target), 'wb') as sound:
    sound.setnchannels(channels)
    sound.setsampwidth(width)
    sound.setframerate(rate)
    sound.writeframes(result)
print(target, len(result) // stride / rate)
