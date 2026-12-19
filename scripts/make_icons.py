"""Dessine l'icône Poké Ball de PoGoDex en PNG, sans aucune bibliothèque d'image.

Usage : python3 scripts/make_icons.py
Produit icons/apple-touch-icon.png (iPhone), icons/icon-192.png et icons/icon-512.png
(Android, manifeste) et icons/icon-maskable-512.png (Android, icône découpée en cercle).

La Poké Ball est faite de formes simples (disques, bande) : chaque pixel est calculé
en 4 x 4 sous-points puis moyenné, ce qui lisse les bords (anticrénelage).
"""
import struct
import zlib
from pathlib import Path

BG = (244, 245, 247)       # fond clair de l'app (--bg)
RED = (227, 68, 59)        # rouge de la Poké Ball (#e3443b, comme le logo)
WHITE = (255, 255, 255)
DARK = (34, 38, 49)        # contours
SHINE = (255, 255, 255)    # reflet sur la moitié rouge


def color_at(x, y, size, radius):
    """Couleur du point (x, y) ; radius = rayon de la balle en fraction de la taille."""
    c = size / 2
    dx, dy = x - c, y - c
    d2 = dx * dx + dy * dy
    R = radius * size
    stroke = 0.11 * R          # épaisseur du contour extérieur
    band = 0.085 * R           # demi-hauteur de la bande centrale
    ring = 0.30 * R            # rayon du bouton (contour compris)
    button = 0.20 * R          # rayon du bouton blanc
    if d2 > R * R:
        return BG
    if d2 > (R - stroke) ** 2:
        return DARK
    if d2 <= button * button:
        return WHITE
    if d2 <= ring * ring or abs(dy) <= band:
        return DARK
    if dy < 0:
        # petit reflet en haut à gauche de la moitié rouge
        sx, sy = dx + 0.45 * R, dy + 0.50 * R
        if sx * sx / (0.20 * R) ** 2 + sy * sy / (0.11 * R) ** 2 <= 1:
            return tuple(round(r * 0.45 + s * 0.55) for r, s in zip(RED, SHINE))
        return RED
    return WHITE


def render(size, radius, samples=4):
    rows = []
    step = 1 / samples
    offsets = [(i + 0.5) * step for i in range(samples)]
    n = samples * samples
    for py in range(size):
        row = bytearray([0])  # filtre PNG « aucun » en début de ligne
        for px in range(size):
            acc = [0, 0, 0]
            for oy in offsets:
                for ox in offsets:
                    r, g, b = color_at(px + ox, py + oy, size, radius)
                    acc[0] += r; acc[1] += g; acc[2] += b
            row += bytes(round(v / n) for v in acc)
        rows.append(bytes(row))
    return b"".join(rows)


def png(path, size, radius):
    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)  # RVB 8 bits, sans transparence
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(render(size, radius), 9)) + chunk(b"IEND", b"")
    path.write_bytes(data)
    print(f"{path} ({size} px, {len(data) // 1024} Ko)")


if __name__ == "__main__":
    out = Path(__file__).resolve().parent.parent / "icons"
    out.mkdir(exist_ok=True)
    # iOS arrondit lui-même les coins : la balle garde une marge confortable.
    png(out / "apple-touch-icon.png", 180, 0.40)
    png(out / "icon-192.png", 192, 0.42)
    png(out / "icon-512.png", 512, 0.42)
    # Icône « maskable » : Android peut la découper en cercle, la balle reste dans la zone sûre.
    png(out / "icon-maskable-512.png", 512, 0.33)
