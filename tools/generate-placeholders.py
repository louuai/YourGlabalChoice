#!/usr/bin/env python3
"""
Brand surface generator — Your Choice Global.

These stand in for the client's own photography (campus, laboratories, student
life, the representation mandate). They are not decoration: each file is
rendered at the exact aspect ratio its container expects, so dropping in a real
photograph later is a file swap with zero layout change.

WHY MESH GRADIENTS AND NOT ILLUSTRATION
---------------------------------------
Procedural attempts at depicting architecture read as clip-art at this budget.
What premium products (Stripe, Linear, Vercel) actually put behind their
surfaces is a smooth multi-point colour field with grain — it looks composed
precisely because it does not attempt representation, and it never competes
with the type and glass laid on top of it.

So each image is:

  1. mesh      — N coloured light points blended by inverse-distance weighting
  2. sheen     — one broad directional falloff, so the field has a light source
  3. grain     — monochrome noise, strongest in the mid-tones, as on film
  4. vignette  — settles the frame and anchors it in its container

Every surface stays inside the brand: deep navy body, azure lift, and a single
restrained gold point. Gold never dominates — it is the accent, not the field.

Usage:  python tools/generate-placeholders.py
"""

from __future__ import annotations

import math
import os
from dataclasses import dataclass, field

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMAGES = os.path.join(ROOT, "public", "images")
OG = os.path.join(ROOT, "public", "og")

# ---------------------------------------------------------------- palette
INK = (5, 14, 28)          # near-black navy, the shadow end of every surface
NAVY_DEEP = (9, 32, 62)
NAVY = (11, 58, 111)       # #0B3A6F
NAVY_LIT = (26, 84, 152)
AZURE = (37, 99, 235)      # #2563EB
AZURE_LIFT = (86, 140, 240)
GOLD = (212, 175, 55)      # #D4AF37
GOLD_WARM = (198, 156, 70)
MIST = (170, 198, 240)


@dataclass
class Point:
    """A coloured light in the field."""
    x: float
    y: float
    color: tuple
    radius: float = 0.55
    weight: float = 1.0


@dataclass
class Spec:
    name: str
    size: tuple[int, int]
    base: tuple = NAVY_DEEP
    points: list[Point] = field(default_factory=list)
    sheen: tuple = (120.0, 0.12)   # angle, strength
    falloff: float = 2.5           # higher = tighter, more defined lights
    grain: float = 0.042
    vignette: float = 0.5
    out_dir: str = IMAGES


def render(spec: Spec):
    w, h = spec.size
    ys, xs = np.mgrid[0:h, 0:w]
    # Normalise to 0..1 on the long edge so radii behave the same at any ratio.
    aspect = w / h
    nx = xs / w
    ny = ys / h

    # Additive Gaussian lights over a near-black base.
    #
    # Averaging the points (inverse-distance) flattens everything toward a
    # mid-tone and turns gold-over-azure into mud. Adding light to a dark base
    # is how the physical thing works: unlit regions stay genuinely dark, which
    # is where the depth comes from, and each light keeps its own hue.
    field_rgb = np.tile(np.array(spec.base, dtype=np.float64), (h, w, 1))

    for p in spec.points:
        dx = (nx - p.x) * aspect
        dy = ny - p.y
        d2 = (dx * dx + dy * dy) / (p.radius * p.radius)
        falloff = np.exp(-d2 * spec.falloff)
        field_rgb += falloff[..., None] * np.array(p.color, dtype=np.float64) * p.weight

    # ---- sheen: one broad directional light across the whole frame ----------
    angle, strength = spec.sheen
    rad = math.radians(angle)
    proj = nx * math.cos(rad) + ny * math.sin(rad)
    proj = (proj - proj.min()) / (proj.max() - proj.min())
    field_rgb *= (1 - strength) + strength * 2 * proj[..., None]

    # ---- grain --------------------------------------------------------------
    if spec.grain:
        rng = np.random.default_rng(11)
        noise = rng.normal(0, 1, (h, w, 1))
        luma = field_rgb.mean(axis=2) / 255
        # Film grain is loudest in the mid-tones and falls away in the extremes.
        weight = np.clip(1 - np.abs(luma - 0.45) * 1.8, 0.2, 1)[..., None]
        field_rgb = field_rgb + noise * spec.grain * 255 * weight

    # ---- vignette -----------------------------------------------------------
    if spec.vignette:
        cx, cy = 0.5, 0.5
        d = np.sqrt(((nx - cx) * aspect) ** 2 + (ny - cy) ** 2) / 0.72
        v = np.clip(1 - spec.vignette * np.clip(d - 0.35, 0, None) ** 1.6, 0, 1)
        field_rgb *= v[..., None]

    out = Image.fromarray(np.clip(field_rgb, 0, 255).astype(np.uint8), mode="RGB")

    os.makedirs(spec.out_dir, exist_ok=True)
    path = os.path.join(spec.out_dir, spec.name)
    if spec.name.endswith(".png"):
        out.save(path, optimize=True)
    else:
        out.save(path, quality=88, optimize=True, subsampling=1, progressive=True)
    print(f"  {spec.name:<24} {w}×{h}  {os.path.getsize(path) // 1024} kB")


# ---------------------------------------------------------------- surfaces
SPECS = [
    # Hero, 4:5 — the most-seen surface. Azure lift upper left, gold warmth
    # lower right, deep ink corners so the glass cards on top stay legible.
    Spec(
        name="hero-portrait.jpg",
        size=(1200, 1500),
        base=INK,
        points=[
            Point(0.28, 0.2, AZURE, radius=0.34, weight=0.72),
            Point(0.58, 0.52, NAVY, radius=0.46, weight=0.42),
            Point(0.88, 0.9, GOLD, radius=0.15, weight=0.9),
        ],
        sheen=(118, 0.07),
        vignette=0.6,
    ),
    # Campus, 16:9 — wide and calm, light gathering right of centre.
    Spec(
        name="campus.jpg",
        size=(1600, 900),
        base=NAVY_DEEP,
        points=[
            Point(0.68, 0.26, AZURE, radius=0.3, weight=0.66),
            Point(0.3, 0.7, NAVY, radius=0.4, weight=0.42),
            Point(0.95, 0.9, GOLD, radius=0.13, weight=0.85),
        ],
        sheen=(100, 0.07),
        vignette=0.54,
    ),
    # Laboratory, 1:1 — cool, clinical, a single central light.
    Spec(
        name="laboratory.jpg",
        size=(1100, 1100),
        base=INK,
        points=[
            Point(0.48, 0.4, AZURE, radius=0.26, weight=0.78),
            Point(0.48, 0.4, MIST, radius=0.09, weight=0.42),
            Point(0.2, 0.9, NAVY, radius=0.3, weight=0.34),
        ],
        sheen=(135, 0.06),
        falloff=2.8,
        vignette=0.64,
    ),
    # Library, 3:4 — the warmest surface. Gold reads as reading light.
    Spec(
        name="library.jpg",
        size=(900, 1200),
        base=INK,
        points=[
            Point(0.62, 0.2, GOLD, radius=0.24, weight=0.9),
            Point(0.28, 0.62, NAVY, radius=0.4, weight=0.5),
            Point(0.86, 0.86, NAVY_LIT, radius=0.24, weight=0.3),
        ],
        sheen=(96, 0.07),
        vignette=0.6,
    ),
    # Student life, 4:3 — the most open and optimistic of the set.
    Spec(
        name="students.jpg",
        size=(1200, 900),
        base=NAVY_DEEP,
        points=[
            Point(0.3, 0.26, AZURE_LIFT, radius=0.3, weight=0.62),
            Point(0.76, 0.66, AZURE, radius=0.28, weight=0.55),
            Point(0.06, 0.92, NAVY, radius=0.28, weight=0.34),
        ],
        sheen=(112, 0.07),
        vignette=0.52,
    ),
    # Lecture hall, 3:2 — light from high and centre, dark flanks.
    Spec(
        name="lecture.jpg",
        size=(1200, 800),
        base=INK,
        points=[
            Point(0.5, 0.12, AZURE, radius=0.3, weight=0.7),
            Point(0.5, 0.86, NAVY, radius=0.36, weight=0.4),
            Point(0.9, 0.2, GOLD, radius=0.12, weight=0.7),
        ],
        sheen=(90, 0.07),
        vignette=0.6,
    ),
    # Mandate, 4:5 — gold-forward, the document surface. Used behind the seal.
    Spec(
        name="mandate.jpg",
        size=(1000, 1250),
        base=INK,
        points=[
            Point(0.5, 0.3, GOLD, radius=0.22, weight=0.95),
            Point(0.5, 0.3, GOLD_WARM, radius=0.09, weight=0.45),
            Point(0.24, 0.88, NAVY, radius=0.3, weight=0.36),
        ],
        sheen=(120, 0.06),
        falloff=2.8,
        vignette=0.66,
    ),
    # Open Graph card, 1.91:1.
    Spec(
        name="default.png",
        size=(1200, 630),
        base=INK,
        points=[
            Point(0.74, 0.28, AZURE, radius=0.3, weight=0.7),
            Point(0.26, 0.7, NAVY, radius=0.38, weight=0.44),
            Point(0.95, 0.9, GOLD, radius=0.12, weight=0.85),
        ],
        sheen=(108, 0.07),
        vignette=0.54,
        out_dir=OG,
    ),
]


if __name__ == "__main__":
    print("Rendering brand surfaces …")
    for spec in SPECS:
        render(spec)
    print("Done.")
