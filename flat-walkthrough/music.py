# Soft ambient piano + pad score for the walkthrough, synthesised from scratch (no samples).
# usage: python3 music.py <seconds> <out.wav>
import sys, wave
import numpy as np

SR = 44100
dur = float(sys.argv[1]) if len(sys.argv) > 1 else 116.0
out = sys.argv[2] if len(sys.argv) > 2 else 'out/music.wav'
N = int(SR * (dur + 1))
rng = np.random.default_rng(7)
L = np.zeros(N); R = np.zeros(N)

def hz(m): return 440.0 * 2 ** ((m - 69) / 12)

BPM = 66.0
beat = 60.0 / BPM
bar = 4 * beat
# D major: Dmaj9, Bm11, Gmaj7(#11), Asus4->A, Em9, Gmaj9, Dadd9/F#, Asus
prog = [
    (50, [62, 66, 69, 73, 76]),   # Dmaj9
    (47, [62, 66, 69, 71, 76]),   # Bm11
    (43, [62, 66, 69, 71, 74]),   # Gmaj7 colour
    (45, [61, 64, 69, 71, 76]),   # A sus / add9
    (40, [59, 62, 66, 67, 71]),   # Em9
    (43, [62, 66, 67, 71, 74]),   # Gmaj9
    (42, [62, 66, 69, 74, 76]),   # D/F#
    (45, [61, 64, 66, 69, 73]),   # A6
]
chord_len = 2 * bar

def add(sig, t0, pan=0.0, gain=1.0):
    i0 = int(t0 * SR)
    if i0 < 0: sig = sig[-i0:]; i0 = 0
    if i0 >= N: return
    n = min(len(sig), N - i0)
    l = np.cos((pan + 1) * np.pi / 4); r = np.sin((pan + 1) * np.pi / 4)
    L[i0:i0 + n] += sig[:n] * l * gain; R[i0:i0 + n] += sig[:n] * r * gain

def piano(m, vel, length=4.5):
    f = hz(m); n = int(length * SR); t = np.arange(n) / SR
    s = np.zeros(n)
    B = 0.0004
    for k in range(1, 9):
        fk = f * k * np.sqrt(1 + B * k * k)
        if fk > 12000: break
        amp = (1.0 / k ** 1.6) * (0.6 + 0.4 * vel)
        dec = 1.2 + 0.9 * k * (f / 300)
        s += amp * np.sin(2 * np.pi * fk * t + rng.random() * 6.28) * np.exp(-t * dec / 2.2)
    # two slightly detuned strings
    s2 = np.sin(2 * np.pi * f * 1.0012 * t) * np.exp(-t * 0.7) * 0.25
    s = (s + s2) * (1 - np.exp(-t * 400))
    s *= np.minimum(1, (length - t) / 0.4)
    return s * vel * 0.22

def pad(notes, length):
    n = int(length * SR); t = np.arange(n) / SR
    s = np.zeros(n)
    for m in notes:
        f = hz(m)
        for det in (-0.004, 0.0, 0.0045):
            ff = f * (1 + det)
            for k in range(1, 6):
                s += np.sin(2 * np.pi * ff * k * t + rng.random() * 6.28) / (k ** 2.2)
    env = np.minimum(1, t / 2.6) * np.minimum(1, (length - t) / 2.6)
    lfo = 0.85 + 0.15 * np.sin(2 * np.pi * 0.11 * t + rng.random() * 6.28)
    return s * env * lfo * 0.018

def bass(m, length):
    f = hz(m); n = int(length * SR); t = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t)
    env = np.minimum(1, t / 0.6) * np.exp(-t * 0.18) * np.minimum(1, (length - t) / 1.0)
    return s * env * 0.07

n_chords = int(np.ceil(dur / chord_len)) + 1
arp = [0, 2, 4, 1, 3, 2, 4, 1]
melody_pool = [74, 76, 78, 81, 83, 86]
for c in range(n_chords):
    t0 = c * chord_len
    if t0 > dur: break
    root, notes = prog[c % len(prog)]
    last = t0 + chord_len >= dur - 2
    plen = chord_len + 3.0
    add(pad(notes[:4], plen), t0 - 0.5, pan=-0.2, gain=1.0)
    add(pad([n + 12 for n in notes[2:4]], plen), t0 - 0.5, pan=0.3, gain=0.5)
    if c >= 1: add(bass(root, chord_len + 1.0), t0, pan=0.0)
    # arpeggio in eighths (sparser in the intro and at the end)
    density = 0.45 if c == 0 else (0.85 if c < n_chords - 2 else 0.5)
    for i in range(16):
        if rng.random() > density: continue
        m = notes[arp[i % 8]] + (12 if (i // 8) % 2 and c % 2 else 0)
        vel = 0.45 + 0.25 * rng.random() + (0.12 if i % 4 == 0 else 0)
        add(piano(m, vel), t0 + i * beat / 2 + rng.normal(0, 0.008), pan=(m - 66) / 30)
    # sparse melody from the third chord on
    if 2 <= c < n_chords - 1:
        for b in (0, 3, 5):
            if rng.random() < 0.6:
                m = melody_pool[rng.integers(len(melody_pool))]
                add(piano(m, 0.55 + 0.2 * rng.random(), 5.5), t0 + b * beat, pan=0.15)

# final ringing chord
root, notes = prog[0]
tf = max(0, dur - 7.5)
for k, m in enumerate([50, 57] + notes):
    add(piano(m, 0.5, 7.0), tf + k * 0.06, pan=(m - 62) / 30)

# reverb: stereo exponentially decaying filtered noise, FFT convolution
irn = int(3.2 * SR); ti = np.arange(irn) / SR
def ir():
    x = rng.normal(0, 1, irn) * np.exp(-ti * 2.2)
    # gentle lowpass via moving average
    k = 9; x = np.convolve(x, np.ones(k) / k, mode='same')
    x[:int(0.012 * SR)] = 0
    return x / np.sqrt(np.sum(x ** 2))
def conv(x, h):
    n = 1 << int(np.ceil(np.log2(len(x) + len(h))))
    y = np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(h, n), n)
    return y[:len(x)]
wetL, wetR = conv(L, ir()), conv(R, ir())
L2 = L * 0.75 + wetL * 0.55; R2 = R * 0.75 + wetR * 0.55

# fades + normalise (soft: peak -3 dBFS)
t = np.arange(N) / SR
fade = np.minimum(1, t / 3.0) * np.clip((dur - t) / 5.0, 0, 1)
L2 *= fade; R2 *= fade
peak = max(np.abs(L2).max(), np.abs(R2).max())
g = 10 ** (-3 / 20) / peak
st = np.stack([L2, R2], 1)[:int(dur * SR)] * g
pcm = (st * 32767).astype(np.int16)
with wave.open(out, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('wrote', out, f'{dur:.1f}s')
