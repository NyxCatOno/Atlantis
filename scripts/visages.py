"""以 MakeHuman CC0 原始資料重建 48 款臉型位移。
用法見專案現況。--check 模式只比對檔案。
"""
import functools
import io
from pathlib import Path
import struct
import sys
import numpy as np
source = Path(sys.argv[1])
mesh = source / '3dobjs' / 'base.obj'
if not mesh.exists():
    mesh = source / 'base.obj'
targets = {p.stem: p for p in source.rglob('*.target')}
from collections import defaultdict
V = []
UV = []
f = defaultdict(list)
for l in mesh.open():
    if l.startswith('g '):
        g = l[2:].strip()
    if l.startswith('v '):
        V.append(list(map(float, l.split()[1:])))
    if l.startswith('vt '):
        UV.append(list(map(float, l.split()[1:])))
    if l.startswith('f '):
        f[g].append([(int(i.split('/')[0]) - 1, int(i.split('/')[1]) - 1) for i in l.split()[1:]])
V = np.array(V)
UV = np.array(UV)

@functools.cache
def target(name):
    t = np.loadtxt(targets[name])
    a = np.zeros_like(V)
    a[t[:, 0].astype(int)] = t[:, 1:]
    return a

def shape(sex, age=0, blend=0):
    v = V + target('caucasian-' + sex + '-young') * (1 - age - blend) + target('caucasian-' + sex + '-old') * age + target('african-' + sex + '-young') * blend
    joints = {k[6:]: v[np.array(l)[:, :, 0]].mean(axis=(0, 1)) for k, l in f.items() if k.startswith('joint-')}
    return (v, joints)

def smooth(a, b, x):
    q = np.clip((x - a) / (b - a), 0, 1)
    return q * q * (3 - 2 * q)
B = Path(__file__).resolve().parents[1] / 'src'
face = np.array(f['body'])
r = np.random.default_rng(56187)
delta = target
outlines = []
file = io.BytesIO((B / 'people.bin').read_bytes())
for sex, age, blend in [('male', 0.04, 0.09), ('female', 0.12, 0.08), ('male', 0.84, 0.08), ('female', 0.12, 0.59), ('male', 0.12, 0.58), ('female', 0.6, 0.17)]:
    v, j = shape(sex, age, blend)
    h = face[:, :, 0]
    uv = UV[face[:, :, 1]]
    p = v[h].mean(axis=1)
    fuv = uv.mean(axis=1)
    eyes = j['l-eye']
    sel = (p[:, 1] > eyes[1] - 1.96) & (abs(p[:, 0]) < 1.62) & (fuv[:, 0] > 0.21) & ~((fuv[:, 0] > 0.65) & (fuv[:, 1] < 0.115))
    tri = face[sel][:, [0, 1, 2, 2, 3, 0]].reshape(-1, 2)
    ix, k = np.unique(tri, axis=0, return_inverse=True)
    idx = ix[:, 0]
    eye, top = struct.unpack('<ff', file.read(8))
    for a in range(3):
        n, nk = struct.unpack('<HH', file.read(4))
        q = np.frombuffer(file.read(20 * n), '<u2').reshape(n, 10)
        file.read(nk * 2)
        if a == 0:
            assert n == len(idx)
            pos = q[:, :3] / 25000 - 0.5
            assert np.max(np.abs(pos[:, 0] - v[idx, 0] * 0.101)) < 3e-05
            outlines.append((sex, age, blend, idx, pos, eye))
output = bytearray()
for k in range(8):
    for sex, age, blend, idx, pos, eye in outlines:
        d = np.zeros_like(V)

        def mix(name, amount):
            d[:] += delta(name) * amount

        def bipolar(name, amp=0.44, l='decr', h='incr'):
            w = r.uniform(-amp, amp)
            mix(name + '-' + (l if w < 0 else h), abs(w))
        mix('head-' + r.choice(['diamond', 'oval', 'round', 'square', 'invertedtriangular', 'triangular', 'rectangular']), r.uniform(0.2, 0.67))
        bipolar('head-fat', 0.51)
        bipolar('chin-width', 0.58)
        bipolar('chin-height', 0.33)
        mix('chin-bones-incr', r.uniform(-0.28, 0.34))
        mix('chin-cleft-incr', r.uniform(0.02, 0.35))
        mix('chin-prominent-incr', r.uniform(-0.26, 0.39))
        mix('chin-triangle', r.uniform(-0.21, 0.24))
        mix('nose-greek-incr', r.uniform(-0.18, 0.43))
        mix('nose-hump-incr', r.uniform(-0.13, 0.39))
        bipolar('nose-curve', 0.5, 'concave', 'convex')
        bipolar('nose-point', 0.5, 'down', 'up')
        bipolar('nose-scale-horiz', 0.43)
        bipolar('nose-nostrils-width', 0.4)
        mix('nose-point-width-incr', r.uniform(-0.25, 0.4))
        mix('nose-base-up', r.uniform(-0.21, 0.35))
        bipolar('mouth-angles', 0.26, 'down', 'up')
        bipolar('mouth-scale-horiz', 0.52)
        mix('mouth-cupidsbow-incr', r.uniform(-0.15, 0.58))
        mix('mouth-upperlip-volume-incr', r.uniform(-0.2, 0.65))
        mix('mouth-lowerlip-volume-incr', r.uniform(-0.27, 0.46))
        mix('mouth-dimples-in', r.uniform(-0.07, 0.38))
        mix('mouth-laugh-lines-out', r.uniform(0.02, 0.29))
        mix('forehead-temple-incr', r.uniform(-0.2, 0.2))
        height = r.uniform(-0.25, 0.51)
        size = r.uniform(-0.62, 0.58)
        for side in ['l', 'r']:
            mix(side + '-cheek-bones-incr', height + r.uniform(-0.065, 0.065))
            mix(side + '-cheek-volume-' + ('incr' if size > 0 else 'decr'), abs(size) + r.uniform(-0.02, 0.04))
        # 先以眼關節為原點，去除體型高度差造成的額骨位移。
        for family, coefficient in [('asian', r.uniform(0.05, 0.31)), ('african', r.uniform(-0.06, 0.18))]:
            src = delta(family + '-' + sex + '-young') - delta('caucasian-' + sex + '-young')
            center = src[np.array(f['joint-l-eye'])[:, :, 0]].mean(axis=(0, 1))
            center[0] = 0
            d[:] += (src - center) * coefficient
        disp = d[idx] * 0.101
        x, y, z = pos.T
        # 固定眼窩、髮際與頸部接縫。
        lock = smooth(0.013, 0.029, np.hypot(abs(x) - eye, (y - 1.626) * 1.76))
        disp *= ((0.045 + 0.955 * lock) * smooth(1.47, 1.533, y) * smooth(1.741, 1.668, y) * smooth(-0.06, 0.046, z))[:, None]
        disp = np.tanh(disp / np.array([0.013, 0.008, 0.011])) * np.array([0.013, 0.008, 0.011])
        output.extend(np.rint(disp / 0.0002).astype(np.int8).tobytes())
if '--check' in sys.argv:
    assert bytes(output) == (B / 'visages.bin').read_bytes(), 'Geometry mismatch'
else:
    (B / 'visages.bin').write_bytes(output)
print('48 morphs', len(output))
