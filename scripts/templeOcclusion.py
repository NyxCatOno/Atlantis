"""內殿銅燈遮蔽場。使用與 irradiance.py 相同的 NumPy 和 embreex。"""
import json
import sys
from pathlib import Path

import numpy as np
from embreex import mesh_construction, rtcore_scene

scene = rtcore_scene.EmbreeScene()
data = np.fromfile(sys.argv[1], dtype=np.float32).reshape(-1, 3)
mesh = mesh_construction.TriangleMesh(scene, data,
                                      np.arange(len(data), dtype=np.int32).reshape(-1, 3))
lamps = np.array(json.loads(Path(sys.argv[1] + '.json').read_text()), dtype=np.float32)
assert lamps.shape == (10, 3)


def grid(scale):
    z, y, x = np.indices((80 * scale, 20 * scale, 38 * scale), dtype=np.float32)
    offset = np.array([-19, 50, -61], dtype=np.float32)
    return ((np.stack((x, y, z), -1) + .5) / scale + offset).reshape(-1, 3)


def distance(p, target):
    delta = target - p
    rays = scene.run(p, delta, output=1)
    # 方向保留原長度，t=1 是燈芯。略過受光點本身貼著表面時的交點。
    return rays['tfar']


def visibility(points, lights):
    # 每軸的奇偶燈位分開存放，在兩盞之間走動時可對各自的遮蔽做三線性插值。
    values = np.empty((len(points), 4), dtype=np.uint8)
    for channel, row in enumerate(lights):
        z = row[:, 2]
        nearest = np.argmin(np.abs(points[:, 2, None] - z), axis=1)
        centers = row[nearest]
        reached = np.zeros(len(points), dtype=np.float32)
        for i in range(5):
            phi = i * 2.39996323
            r = .36 * np.sqrt(i / 4)
            jitter = np.array([r * np.cos(phi), .16 * np.sin(2 * phi), r * np.sin(phi)],
                              dtype=np.float32)
            d = distance(points, centers + jitter)
            reached += (d >= .997) | (d < .004)
        values[:, channel] = (reached * 51).astype(np.uint8)
    return values


def access(points):
    # 近牆與龕內只有部分方向能接到漫反射，短距離碰撞的權重較高。
    count = 48
    channels = np.zeros((len(points), 4), dtype=np.float32)
    for i in range(count):
        phi = i * 2.39996323
        y = 2 * (i + .5) / count - 1.
        r = np.sqrt(1. - y * y)
        direction = np.array([r * np.cos(phi), y, r * np.sin(phi)], dtype=np.float32)
        d = distance(points, points + direction)
        channels[:, :3] += np.minimum(1., d / 3)[:, None] * direction
        channels[:, 3] += np.minimum(1., d / 3)
    channels /= count
    channels[:, :3] += .5
    return np.round(np.clip(channels, 0, 1) * 255).astype(np.uint8)


hi = grid(2)
low = grid(1)
upper = visibility(hi, [lamps[:5:2], lamps[1:5:2], lamps[5::2], lamps[6::2]])
oils = np.array([[s * 5.53, 53.18, z] for s in [-1, 1] for z in [-49.4, -24.15, -12, -1]],
                dtype=np.float32)
lower = visibility(low, [oils[:4:2], oils[1:4:2], oils[4::2], oils[5::2]])
facing = access(low)
print('upper / lower / ambient', upper.mean(axis=0), lower.mean(axis=0), facing.mean(axis=0))
dest = Path(__file__).resolve().parent.parent / 'public' / 'light' / 'temple.bin'
np.concatenate((upper, lower, facing), axis=0).tofile(dest)
