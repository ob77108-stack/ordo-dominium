"""Check the source and prepared Arrival WAV, including the loop boundary."""
from pathlib import Path
import hashlib, math, wave

source=Path('assets/music/arrival.wav')
loop=Path('assets/music/arrival-loop.wav')
assert hashlib.sha256(source.read_bytes()).hexdigest()=='8fcfddb9889f2b4a886e511a5fbaf1302eb4b1648af068fcff28e37f9238bd5e'

def sample(chunk):
    return int.from_bytes(chunk,'little',signed=True)/8388608

with wave.open(str(source),'rb') as original, wave.open(str(loop),'rb') as prepared:
    assert original.getparams()[:3]==prepared.getparams()[:3]==(2,3,44100)
    assert prepared.getnframes()==original.getnframes()-3*44100
    rate=prepared.getframerate()
    frames=prepared.getnframes()
    prepared.setpos(frames-1)
    ending=prepared.readframes(1)
    prepared.setpos(0)
    beginning=prepared.readframes(1)
    jump=max(abs(sample(ending[i:i+3])-sample(beginning[i:i+3])) for i in (0,3))
    assert jump<0.015,jump
    duration=frames/rate
    assert 120<duration<180
    print('Original',original.getnframes()/rate,'s')
    print('Loop',duration,'s; boundary jump',jump)
    print('SHA256',hashlib.sha256(loop.read_bytes()).hexdigest())
