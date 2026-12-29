"""Two diffuse bounces at fixed locations, independent of the viewer and camera.
Run on the packed triangle stream exported by transport.mjs. Linear HDR irradiance
is square-root encoded for trilinear filtering in WebGL, with sky reach in alpha.
"""
import sys
import time
from pathlib import Path

import numpy as np
from embreex import mesh_construction, rtcore_scene

F = np.float32
start = time.perf_counter()
rng = np.random.default_rng(24585)
data = np.fromfile(sys.argv[1], dtype=F).reshape(-1, 12)
scene = rtcore_scene.EmbreeScene()
mesh = mesh_construction.TriangleMesh(scene, data[:, :9].reshape(-1, 3).copy(),
                                      np.arange(data.shape[0] * 3, dtype=np.int32).reshape(-1, 3))
color = data[:, 9:].copy()


def dot(a, b):
    return np.einsum('ij,ij->i', a, b)


def unit(d):
    return d / np.maximum(.00001, np.sqrt(dot(d, d)))[:, None]


suns = unit(np.array([[.808, .486, .33], [.918, .145, -.37]], dtype=F))
energy = np.array([[1.24, 1., .7], [1.43, .74, .27]], dtype=F)
sky = np.array([[.315, .385, .49], [.24, .252, .34]], dtype=F)


def scatter(origin, direction):
    hit = scene.run(origin, direction, output=1)
    ids = hit['primID']
    active = ids >= 0
    distance = hit['tfar'][active, None]
    normal = unit(hit['Ng'][active])
    ray = direction[active]
    normal[dot(ray, normal) > 0] *= -1
    p = origin[active] + ray * distance + normal * .006
    pigment = color[ids[active]]
    out = np.zeros((2, len(p), 3), dtype=F)
    for i, sun in enumerate(suns):
        cosine = np.maximum(0, np.einsum('ij,j->i', normal, sun))
        lit = cosine > .001
        L = np.tile(sun, (lit.sum(), 1))
        cosine[lit] *= scene.run(p[lit], L, query='OCCLUDED') < 0
        out[i] = pigment * energy[i] * cosine[:, None]
    # Cosine-weighted secondary path. A missed secondary ray sees the sky.
    scattered = unit(normal + unit(rng.standard_normal(normal.shape, dtype=F)))
    return active, p, scattered, pigment, out


def integrate(centres, count):
    # Equal-area Fibonacci directions with a distinct azimuth at each point.
    i = np.arange(count)
    phi = (i * 2.39996323 + rng.random((len(centres), 1)) * np.pi * 2).ravel()
    h = np.tile(2 * (i + .5) / count - 1, len(centres))
    r = np.sqrt(1 - h * h)
    rays = np.stack((r * np.sin(phi), h, r * np.cos(phi)), axis=-1).astype(F)
    sources = np.repeat(centres, count, axis=0)
    first, p, d, pigment, light = scatter(sources, rays)
    second, _, _, tint, indirect = scatter(p, d)
    indirect += tint[None, :, :] * sky[:, None, :] * .34
    light[:, second] += pigment[second] * indirect
    light[:, ~second] += pigment[~second] * sky[:, None, :]
    sample = np.zeros((2, len(rays), 4), dtype=F)
    sample[:, first, :3] = light
    sample[:, ~first, 3] = np.maximum(0, h[~first]) * 4
    return sample.reshape(2, len(centres), count, 4).mean(axis=2)


def bake(name, origin, spacing, dimensions, samples):
    x, y, z = dimensions
    grid = np.indices((z, y, x), dtype=F)
    points = grid[::-1].reshape(3, -1).T * spacing + origin
    result = np.empty((2, len(points), 4), dtype=F)
    for i in range(0, len(points), 1536):
        result[:, i:i+1536] = integrate(points[i:i+1536].astype(F), samples)
    result[:, :, :3] = np.sqrt(result[:, :, :3] * 1.6)
    output = Path('public/light') / (name + '.bin')
    np.round(np.clip(result, 0., 1.) * 255).astype(np.uint8).tofile(output)
    print(name, dimensions, result.mean(axis=1), round(time.perf_counter() - start, 1), flush=True)


bake('hall', [-18.5, 50.54, -60.5], [1, 1, 1], [38, 20, 80], 96)
bake('island', [-267.5, 12.65, -267.5], [5, 4.5, 5], [108, 15, 108], 56)
bake('rings', [-1738.5, 13.07, -1738.5], [19, 6.5, 19], [184, 6, 184], 32)
