#!/usr/bin/env python3
"""Generate the demo floor plans for DeskFlow.

Each plan is drawn as an architectural SVG and rendered to a PNG with cairosvg.
The desks, tables and rooms are placed by the same helpers that record the seat
rectangles, so the JSON written next to every PNG always lines up with what is
drawn. Coordinates are stored as percentages of the image, which is what the
FloorCanvas component expects.

Run from anywhere:

    python3 scripts/floor-plans/generate.py
"""

from __future__ import annotations

import html
import io
import json
import math
from dataclasses import dataclass, field
from pathlib import Path

import cairosvg
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "database" / "seeders" / "floor_plans"
SCALE = 2.0

# Warm paper and muted architectural fills. No brand colours anywhere.
PAPER = "#f3f0e9"
BUILDING = "#fbfaf7"
WALL = "#3d3e42"
WALL_SOFT = "#5c5d61"
LABEL = "#777164"
LABEL_SOFT = "#9a9487"
DESK_FILL = "#ffffff"
DESK_LINE = "#918b7e"
CHAIR_FILL = "#dfdacd"
GLASS = "#a8bcc3"

ZONE = {
    "meeting": "#e9e3d8",
    "kitchen": "#efe7d7",
    "wc": "#e2e7e8",
    "core": "#e5e0d6",
    "focus": "#e8e4dc",
    "lounge": "#ece5da",
    "reception": "#f0ebe0",
    "desk": "#f7f5f0",
    "court": "#e8e4da",
}


def num(value: float) -> str:
    text = f"{value:.1f}"
    if text.endswith(".0"):
        text = text[:-2]
    return text


@dataclass
class SeatSpec:
    label: str
    kind: str
    x: float
    y: float
    w: float
    h: float
    rotation: float = 0.0
    amenities: list[str] = field(default_factory=list)
    is_active: bool = True


class Plan:
    """A floor plan canvas with architectural drawing helpers."""

    def __init__(self, name: str, prefix: str, width: int, height: int) -> None:
        self.name = name
        self.prefix = prefix
        self.width = width
        self.height = height
        self.parts: list[str] = []
        self.seats: list[SeatSpec] = []
        self.number = 0
        self.boundary: list[tuple[float, float]] | None = None
        self.walls: list[tuple[float, float, float, float, float]] = []

    # ------------------------------------------------------------------ svg
    def add(self, markup: str) -> None:
        self.parts.append(markup)

    def rect(self, x, y, w, h, fill="none", stroke="none", sw=0, rx=0, dash=None, opacity=None):
        extra = f' stroke-dasharray="{dash}"' if dash else ""
        if opacity is not None:
            extra += f' opacity="{opacity}"'
        self.add(
            f'<rect x="{num(x)}" y="{num(y)}" width="{num(w)}" height="{num(h)}" rx="{num(rx)}" '
            f'fill="{fill}" stroke="{stroke}" stroke-width="{num(sw)}"{extra}/>'
        )

    def line(self, x1, y1, x2, y2, stroke=WALL, sw=1, dash=None, cap="butt"):
        extra = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(
            f'<line x1="{num(x1)}" y1="{num(y1)}" x2="{num(x2)}" y2="{num(y2)}" '
            f'stroke="{stroke}" stroke-width="{num(sw)}" stroke-linecap="{cap}"{extra}/>'
        )

    def circle(self, x, y, r, fill="none", stroke="none", sw=0):
        self.add(f'<circle cx="{num(x)}" cy="{num(y)}" r="{num(r)}" fill="{fill}" stroke="{stroke}" stroke-width="{num(sw)}"/>')

    def polygon(self, points, fill="none", stroke="none", sw=0, join="miter"):
        pts = " ".join(f"{num(x)},{num(y)}" for x, y in points)
        self.add(f'<polygon points="{pts}" fill="{fill}" stroke="{stroke}" stroke-width="{num(sw)}" stroke-linejoin="{join}"/>')

    def text(self, x, y, value, size=18, fill=LABEL, anchor="middle", spacing=0, weight=500, rotate=None):
        transform = f' transform="rotate({num(rotate)} {num(x)} {num(y)})"' if rotate else ""
        self.add(
            f'<text x="{num(x)}" y="{num(y)}" font-family="Helvetica, Arial, sans-serif" '
            f'font-size="{num(size)}" font-weight="{weight}" letter-spacing="{num(spacing)}" '
            f'fill="{fill}" text-anchor="{anchor}" dominant-baseline="middle"{transform}>'
            f"{html.escape(value)}</text>"
        )

    # --------------------------------------------------------------- walls
    def outline(self, points, thickness=18):
        self.polygon(points, fill=BUILDING, stroke=WALL, sw=thickness)
        self.boundary = list(points)
        for start, end in zip(points, points[1:] + points[:1]):
            self.walls.append((start[0], start[1], end[0], end[1], thickness))

    def wall(self, points, thickness=6, color=WALL):
        pts = " ".join(f"{num(x)},{num(y)}" for x, y in points)
        self.add(
            f'<polyline points="{pts}" fill="none" stroke="{color}" stroke-width="{num(thickness)}" '
            f'stroke-linecap="butt" stroke-linejoin="miter"/>'
        )
        for start, end in zip(points, points[1:]):
            self.walls.append((start[0], start[1], end[0], end[1], thickness))

    def window(self, x1, y1, x2, y2, thickness=18):
        self.line(x1, y1, x2, y2, "#ffffff", thickness - 2)
        dx, dy = x2 - x1, y2 - y1
        length = math.hypot(dx, dy)
        nx, ny = -dy / length, dx / length
        for side in (-1, 1):
            offset = side * (thickness / 2 - 3)
            self.line(x1 + nx * offset, y1 + ny * offset, x2 + nx * offset, y2 + ny * offset, WALL_SOFT, 1.4)
        self.line(x1, y1, x2, y2, GLASS, 1.2)

    def door(self, hx, hy, dx, dy, length=70, inward=(0, 0), gap=12):
        self.line(hx, hy, hx + dx * length, hy + dy * length, "#ffffff", gap)
        sx, sy = inward
        self.line(hx, hy, hx + sx * length, hy + sy * length, WALL_SOFT, 2.6)
        ex, ey = hx + dx * length, hy + dy * length
        fx, fy = hx + sx * length, hy + sy * length
        sweep = 1 if dx * sy - dy * sx > 0 else 0
        self.add(
            f'<path d="M {num(ex)} {num(ey)} A {num(length)} {num(length)} 0 0 {sweep} {num(fx)} {num(fy)}" '
            f'fill="none" stroke="{WALL_SOFT}" stroke-width="1.1" stroke-dasharray="4 3"/>'
        )

    # --------------------------------------------------------------- zones
    def zone(self, x, y, w, h, kind, label=None, label_y=None, size=19, rotate=None):
        self.rect(x, y, w, h, fill=ZONE[kind])
        if label:
            self.text(
                x + w / 2,
                label_y if label_y is not None else y + h / 2,
                label,
                size=size,
                spacing=2.4,
                weight=600,
                rotate=rotate,
            )

    # ------------------------------------------------------------ furniture
    def chair(self, x, y, facing="up", r=8):
        self.circle(x, y, r, fill=CHAIR_FILL, stroke=DESK_LINE, sw=1.2)
        if facing == "up":
            self.line(x - r + 2, y - r + 2, x + r - 2, y - r + 2, DESK_LINE, 1.2)
        elif facing == "down":
            self.line(x - r + 2, y + r - 2, x + r - 2, y + r - 2, DESK_LINE, 1.2)
        elif facing == "left":
            self.line(x - r + 2, y - r + 2, x - r + 2, y + r - 2, DESK_LINE, 1.2)
        else:
            self.line(x + r - 2, y - r + 2, x + r - 2, y + r - 2, DESK_LINE, 1.2)

    def _register(self, kind, x, y, w, h, amenities, active=True, rotation=0.0):
        self.number += 1
        self.seats.append(
            SeatSpec(
                label=f"{self.prefix}-{self.number:02}",
                kind=kind,
                x=x,
                y=y,
                w=w,
                h=h,
                rotation=rotation,
                amenities=list(amenities),
                is_active=active,
            )
        )

    def desk(self, x, y, w, h, chair="top", active=True, amenities=("monitor", "dock")):
        self.rect(x, y, w, h, fill=DESK_FILL, stroke=DESK_LINE, sw=1.6, rx=3)
        if chair in ("top", "bottom"):
            edge = y + h - 7 if chair == "top" else y + 7
            self.line(x + 9, edge, x + w - 9, edge, "#cec9bd", 1.2)
            self.chair(x + w / 2, y - 10 if chair == "top" else y + h + 10, "down" if chair == "top" else "up")
        else:
            edge = x + w - 7 if chair == "left" else x + 7
            self.line(edge, y + 8, edge, y + h - 8, "#cec9bd", 1.2)
            self.chair(x - 10 if chair == "left" else x + w + 10, y + h / 2, "right" if chair == "left" else "left")
        self._register("desk", x, y, w, h, amenities, active)

    def standing(self, x, y, w, h, active=True, amenities=("standing", "dock")):
        self.rect(x, y, w, h, fill="#f6f3ea", stroke=DESK_LINE, sw=1.6, rx=6)
        self.circle(x + w / 2, y + h / 2, min(w, h) * 0.22, fill="none", stroke="#c9c3b5", sw=1.2)
        for side in (-1, 1):
            self.chair(x + w / 2, y - 9 if side < 0 else y + h + 9, "down" if side < 0 else "up", r=6)
        self._register("standing", x, y, w, h, amenities, active)

    def meeting_room(self, x, y, w, h, chairs=8, active=True):
        table_w = min(w * 0.5, 150)
        table_h = min(h * 0.34, 70)
        tx, ty = x + (w - table_w) / 2, y + (h - table_h) / 2
        self.rect(tx, ty, table_w, table_h, fill="#fdfcf8", stroke=DESK_LINE, sw=1.6, rx=10)
        for index in range(chairs):
            angle = index * math.tau / chairs
            cx = tx + table_w / 2 + math.cos(angle) * (table_w / 2 + 14)
            cy = ty + table_h / 2 + math.sin(angle) * (table_h / 2 + 14)
            self.chair(cx, cy, r=7)
        self._register("room", x, y, w, h, ("monitor", "dock"), active)

    def kitchen(self, x, y, w, h):
        depth = 30
        self.rect(x, y + h - depth, w, depth, fill="#fbfaf6", stroke=DESK_LINE, sw=1.2)
        self.circle(x + 26, y + h - depth / 2, 9, fill="none", stroke=WALL_SOFT, sw=1.2)
        for row in range(2):
            for col in range(2):
                self.circle(x + w - 38 + col * 14, y + h - depth / 2 - 7 + row * 14, 4.5, fill="none", stroke=WALL_SOFT, sw=1)
        self.rect(x + w - 24, y, 22, 22, fill="#f4f1e9", stroke=DESK_LINE, sw=1.2)
        self.rect(x + 12, y + 12, w - 48, 26, fill="#f1eee5", stroke="#cfcabd", sw=1)
        self.text(x + w / 2, y + 25, "KITCHEN", size=16, spacing=2, weight=600)

    def wc(self, x, y, w, h, stalls=3):
        stall_w = w / stalls
        for index in range(stalls):
            sx = x + index * stall_w
            self.rect(sx + 8, y + 8, stall_w - 16, 56, fill="#faf9f5", stroke=DESK_LINE, sw=1.2)
            self.rect(sx + stall_w / 2 - 9, y + 22, 18, 24, rx=8, fill="#f0ede4", stroke=DESK_LINE, sw=1)
        self.line(x + 12, y + h - 26, x + w - 12, y + h - 26, "#cfcabd", 1.2)
        for index in range(2):
            self.circle(x + w / 2 - 30 + index * 60, y + h - 14, 7, fill="#faf9f5", stroke=DESK_LINE, sw=1.2)
        self.text(x + w / 2, y + 5, "WC", size=16, spacing=2, weight=600)

    def stairs(self, x, y, w, h, steps=9, vertical=True):
        self.rect(x, y, w, h, fill="#f7f5ef", stroke=WALL_SOFT, sw=1.6)
        for index in range(1, steps):
            if vertical:
                yy = y + h * index / steps
                self.line(x + 4, yy, x + w - 4, yy, WALL_SOFT, 1.1)
            else:
                xx = x + w * index / steps
                self.line(xx, y + 4, xx, y + h - 4, WALL_SOFT, 1.1)
        if vertical:
            self.line(x + w / 2, y + h - 12, x + w / 2, y + 12, WALL_SOFT, 1.4)
            self.polygon([(x + w / 2 - 6, y + 18), (x + w / 2 + 6, y + 18), (x + w / 2, y + 8)], fill=WALL_SOFT)
        else:
            self.line(x + w - 12, y + h / 2, x + 12, y + h / 2, WALL_SOFT, 1.4)
            self.polygon([(x + 18, y + h / 2 - 6), (x + 18, y + h / 2 + 6), (x + 8, y + h / 2)], fill=WALL_SOFT)
        self.text(x + w / 2, y - 8, "STAIRS", size=13, spacing=1.6, weight=600, fill=LABEL_SOFT)

    def lift(self, x, y, w, h):
        self.rect(x, y, w, h, fill="#f8f6f1", stroke=WALL_SOFT, sw=1.8)
        self.line(x, y, x + w, y + h, WALL_SOFT, 1.1)
        self.line(x + w, y, x, y + h, WALL_SOFT, 1.1)
        self.line(x + 4, y + h, x + w - 4, y + h, "#ffffff", 5)

    def sofa(self, x, y, w, h, facing="down"):
        self.rect(x, y, w, h, fill="#e6dfd2", stroke=DESK_LINE, sw=1.3, rx=8)
        if facing in ("down", "up"):
            back_y = y if facing == "down" else y + h - 8
            self.rect(x + 4, back_y + (0 if facing == "down" else 0), w - 8, 8, fill="#d8d0c1", rx=3)
            for index in range(2):
                self.rect(x + 8 + index * (w - 16) / 2, y + 12, (w - 20) / 2, h - 18, fill="#efeadf", stroke="#cfc8ba", sw=1, rx=5)
        else:
            back_x = x if facing == "right" else x + w - 8
            self.rect(back_x, y + 4, 8, h - 8, fill="#d8d0c1", rx=3)
            for index in range(2):
                self.rect(x + 12, y + 8 + index * (h - 16) / 2, w - 18, (h - 20) / 2, fill="#efeadf", stroke="#cfc8ba", sw=1, rx=5)

    def plant(self, x, y, r=13):
        self.circle(x, y, r, fill="#dfe0d4", stroke="#a9ab97", sw=1.1)
        for angle in (-0.8, 0, 0.8):
            self.circle(x + math.cos(angle - math.pi / 2) * r * 0.5, y + math.sin(angle - math.pi / 2) * r * 0.5, r * 0.42, fill="#cdd0c0")
        self.circle(x, y, r * 0.32, fill="#b9bca8")

    # --------------------------------------------------------------- extras
    def north(self, x, y, r=24):
        self.circle(x, y, r, fill="none", stroke=LABEL_SOFT, sw=1.2)
        self.polygon([(x, y - r + 6), (x - 6, y + 4), (x, y), (x + 6, y + 4)], fill=LABEL_SOFT)
        self.text(x, y + r + 14, "N", size=13, spacing=1, weight=600, fill=LABEL_SOFT)

    def scale_bar(self, x, y, segment=34, segments=4):
        for index in range(segments):
            fill = WALL_SOFT if index % 2 == 0 else "#ffffff"
            self.rect(x + index * segment, y, segment, 7, fill=fill, stroke=WALL_SOFT, sw=1)
        self.text(x, y + 20, "0", size=11, fill=LABEL_SOFT)
        self.text(x + segments * segment, y + 20, f"{segments * 5} m", size=11, fill=LABEL_SOFT)

    # --------------------------------------------------------------- output
    def to_svg(self) -> str:
        body = "\n".join(self.parts)
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.width}" height="{self.height}" '
            f'viewBox="0 0 {self.width} {self.height}">'
            f'<rect width="{self.width}" height="{self.height}" fill="{PAPER}"/>'
            f"{body}</svg>"
        )

    def to_plan(self) -> dict:
        def pct(value, total):
            return round(value / total * 100, 3)

        seats = [
            {
                "label": seat.label,
                "kind": seat.kind,
                "x": pct(seat.x, self.width),
                "y": pct(seat.y, self.height),
                "w": pct(seat.w, self.width),
                "h": pct(seat.h, self.height),
                "rotation": seat.rotation,
                "amenities": seat.amenities,
                "is_active": seat.is_active,
            }
            for seat in self.seats
        ]
        return {"width": int(self.width * SCALE), "height": int(self.height * SCALE), "seats": seats}

    def validate(self) -> None:
        plan = self.to_plan()
        seats = plan["seats"]
        labels = [seat["label"] for seat in seats]
        assert len(labels) == len(set(labels)), f"{self.name}: duplicate labels"

        for seat in seats:
            assert 0 <= seat["x"] and 0 <= seat["y"], f"{self.name}: {seat['label']} starts outside the plan"
            assert seat["x"] + seat["w"] <= 100.0001, f"{self.name}: {seat['label']} overflows horizontally"
            assert seat["y"] + seat["h"] <= 100.0001, f"{self.name}: {seat['label']} overflows vertically"
            assert seat["w"] > 0 and seat["h"] > 0, f"{self.name}: {seat['label']} has no area"

        overlaps = []
        for index, first in enumerate(seats):
            for second in seats[index + 1 :]:
                overlap_x = min(first["x"] + first["w"], second["x"] + second["w"]) - max(first["x"], second["x"])
                overlap_y = min(first["y"] + first["h"], second["y"] + second["h"]) - max(first["y"], second["y"])
                if overlap_x > 0 and overlap_y > 0:
                    overlaps.append(f"{first['label']} / {second['label']} ({overlap_x:.3f} x {overlap_y:.3f})")
        assert not overlaps, f"{self.name}: overlapping seats: " + "; ".join(overlaps)

        if self.boundary:
            for seat in self.seats:
                for px, py in ((seat.x, seat.y), (seat.x + seat.w, seat.y), (seat.x, seat.y + seat.h), (seat.x + seat.w, seat.y + seat.h)):
                    assert point_in_polygon(px, py, self.boundary), f"{self.name}: {seat.label} lies outside the building outline"

        for seat in self.seats:
            for x1, y1, x2, y2, thickness in self.walls:
                half = thickness / 2
                if segment_intersects_rect(x1, y1, x2, y2, seat.x - half, seat.y - half, seat.w + thickness, seat.h + thickness):
                    raise AssertionError(f"{self.name}: {seat.label} ({seat.x},{seat.y},{seat.w},{seat.h}) touches wall {(x1, y1, x2, y2, thickness)}")

        width = plan["width"]
        assert 2000 <= width <= 2800, f"{self.name}: render width {width} outside 2000-2800"


def point_in_polygon(x: float, y: float, points: list[tuple[float, float]]) -> bool:
    inside = False
    previous = points[-1]
    for current in points:
        xi, yi = current
        xj, yj = previous
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        previous = current
    return inside


def segment_intersects_rect(x1, y1, x2, y2, rx, ry, rw, rh) -> bool:
    """Liang-Barsky clipping of a segment against an axis-aligned rectangle."""
    t0, t1 = 0.0, 1.0
    dx, dy = x2 - x1, y2 - y1
    for p, q in (
        (-dx, x1 - rx),
        (dx, rx + rw - x1),
        (-dy, y1 - ry),
        (dy, ry + rh - y1),
    ):
        if p == 0:
            if q < 0:
                return False
        else:
            r = q / p
            if p < 0:
                t0 = max(t0, r)
            else:
                t1 = min(t1, r)
            if t0 > t1:
                return False
    return True


def build_l_shape() -> Plan:
    plan = Plan("l-shape", "B0", 1300, 1000)

    plan.zone(79, 79, 562, 432, "desk")
    plan.zone(79, 529, 1142, 392, "desk")

    # Top wing rooms.
    plan.zone(100, 100, 290, 190, "meeting")
    plan.zone(420, 100, 210, 80, "focus")
    plan.zone(420, 180, 210, 100, "focus")
    plan.zone(100, 320, 290, 170, "kitchen")
    plan.zone(410, 320, 220, 170, "wc")

    # Horizontal wing zones.
    plan.zone(90, 545, 240, 155, "reception")
    plan.zone(90, 730, 240, 170, "lounge")
    plan.zone(790, 540, 180, 140, "meeting")
    plan.zone(1020, 540, 190, 360, "core")

    # Outer shell and windows.
    plan.outline([(70, 70), (650, 70), (650, 520), (1230, 520), (1230, 930), (70, 930)])
    plan.window(130, 70, 610, 70)
    plan.window(70, 130, 70, 470)
    plan.window(710, 520, 1190, 520)
    plan.window(1230, 570, 1230, 890)
    plan.window(130, 930, 190, 930)
    plan.window(330, 930, 1190, 930)
    plan.window(70, 550, 70, 890)

    # Interior walls.
    plan.wall([(390, 100), (390, 290), (100, 290)])
    plan.wall([(420, 280), (630, 280)])
    plan.wall([(525, 100), (525, 280)])
    plan.wall([(100, 320), (390, 320), (390, 490)])
    plan.wall([(410, 320), (630, 320)])
    plan.wall([(410, 320), (410, 490)])
    plan.wall([(790, 540), (790, 680), (970, 680)])
    plan.wall([(1020, 540), (1020, 900)])

    # Doors: main entrance and interior doors.
    plan.door(200, 930, 1, 0, length=62, inward=(0, -1), gap=22)
    plan.door(262, 930, -1, 0, length=62, inward=(0, -1), gap=22)
    plan.door(390, 210, 0, 1, length=70, inward=(-1, 0))
    plan.door(450, 280, 1, 0, length=48, inward=(0, -1))
    plan.door(555, 280, 1, 0, length=48, inward=(0, -1))
    plan.door(390, 430, 0, -1, length=60, inward=(-1, 0))
    plan.door(410, 400, 0, 1, length=60, inward=(1, 0))
    plan.door(790, 620, 0, -1, length=60, inward=(1, 0))
    plan.door(1020, 700, 0, -1, length=70, inward=(-1, 0))

    # Room furniture and labels.
    plan.meeting_room(104, 104, 282, 182, chairs=8)
    plan.text(245, 118, "MEETING", size=17, spacing=2.4, weight=600)
    plan.desk(438, 120, 80, 38, chair="bottom", amenities=("monitor", "dock", "window"))
    plan.desk(438, 200, 80, 38, chair="bottom")
    plan.text(560, 148, "FOCUS", size=13, spacing=2, weight=600, fill=LABEL_SOFT, rotate=90)
    plan.text(560, 228, "FOCUS", size=13, spacing=2, weight=600, fill=LABEL_SOFT, rotate=90)

    plan.kitchen(100, 320, 290, 170)
    plan.wc(410, 320, 220, 170, stalls=3)

    # Reception and lounge.
    plan.rect(100, 600, 150, 34, fill="#fdfcf8", stroke=DESK_LINE, sw=1.3, rx=4)
    plan.text(175, 617, "RECEPTION", size=12, spacing=1.6, weight=600, fill=LABEL_SOFT)
    plan.sofa(110, 760, 110, 54)
    plan.sofa(110, 835, 110, 54)
    plan.rect(240, 790, 46, 46, fill="#f6f3ea", stroke=DESK_LINE, sw=1.2, rx=6)
    plan.plant(300, 560, r=12)
    plan.plant(120, 715, r=10)

    # Meeting room 2.
    plan.meeting_room(794, 544, 172, 132, chairs=6)
    plan.text(880, 556, "MEETING", size=14, spacing=2, weight=600)

    # Core: stairs and two lifts.
    plan.stairs(1040, 552, 150, 170, steps=10)
    plan.lift(1040, 748, 68, 62)
    plan.lift(1118, 748, 68, 62)
    plan.text(1103, 736, "LIFTS", size=12, spacing=2, weight=600, fill=LABEL_SOFT)

    # Desk pod A (2 x 3) and pod B (2 x 4).
    for row in range(2):
        for col in range(3):
            plan.desk(390 + col * 110, 560 + row * 90, 76, 44, chair="top" if row == 0 else "bottom")

    for row in range(2):
        for col in range(3):
            active = not (row == 1 and col == 2)
            plan.desk(390 + col * 106, 750 + row * 85, 76, 44, chair="top" if row == 0 else "bottom", active=active)

    plan.standing(930, 760, 60, 34)
    plan.standing(930, 830, 60, 34)

    plan.north(1210, 90)
    plan.scale_bar(100, 955)

    return plan


def build_horizontal() -> Plan:
    plan = Plan("horizontal", "B1", 1300, 500)

    plan.zone(48, 48, 1204, 404, "desk")
    plan.zone(60, 60, 160, 140, "reception")
    plan.zone(240, 60, 220, 170, "meeting")
    plan.zone(240, 260, 140, 180, "kitchen")
    plan.zone(400, 260, 100, 180, "wc")
    plan.zone(960, 60, 120, 160, "lounge")
    plan.zone(1100, 60, 140, 380, "core")

    plan.outline([(40, 40), (1260, 40), (1260, 460), (40, 460)])
    plan.window(80, 40, 1220, 40)
    plan.window(80, 460, 1220, 460)
    plan.window(40, 80, 40, 420)
    plan.window(1260, 80, 1260, 420)

    # Meeting room and service rooms.
    plan.wall([(460, 60), (460, 230), (240, 230)])
    plan.wall([(240, 260), (380, 260), (380, 440)])
    plan.wall([(400, 260), (500, 260)])
    plan.wall([(500, 260), (500, 440)])
    plan.wall([(1100, 60), (1100, 440)])

    plan.door(150, 460, 1, 0, length=56, inward=(0, -1), gap=22)
    plan.door(206, 460, -1, 0, length=56, inward=(0, -1), gap=22)
    plan.door(460, 170, 0, 1, length=60, inward=(-1, 0))
    plan.door(380, 350, 0, 1, length=56, inward=(-1, 0))
    plan.door(400, 360, 0, 1, length=56, inward=(1, 0))
    plan.door(1100, 250, 0, -1, length=64, inward=(-1, 0))

    plan.meeting_room(244, 64, 212, 162, chairs=8)
    plan.text(350, 78, "MEETING", size=15, spacing=2.2, weight=600)

    plan.kitchen(240, 260, 140, 180)
    plan.wc(400, 260, 100, 180, stalls=2)

    # Reception.
    plan.rect(70, 120, 130, 30, fill="#fdfcf8", stroke=DESK_LINE, sw=1.3, rx=4)
    plan.text(135, 135, "RECEPTION", size=11, spacing=1.4, weight=600, fill=LABEL_SOFT)
    plan.plant(200, 175, r=10)

    # Lounge.
    plan.sofa(975, 75, 44, 120, facing="left")
    plan.rect(1030, 108, 34, 34, fill="#f6f3ea", stroke=DESK_LINE, sw=1.2, rx=5)
    plan.plant(1020, 190, r=10)

    # Core.
    plan.stairs(1112, 72, 116, 170, steps=9)
    plan.lift(1112, 268, 54, 54)
    plan.lift(1174, 268, 54, 54)
    plan.text(1170, 256, "LIFTS", size=11, spacing=1.8, weight=600, fill=LABEL_SOFT)

    # Desks: two pods plus one solo desk.
    for row in range(2):
        for col in range(4):
            plan.desk(545 + col * 90, 72 + row * 88, 72, 40, chair="top" if row == 0 else "bottom")

    for row in range(2):
        for col in range(3):
            if row == 1 and col == 2:
                continue
            plan.desk(545 + col * 90, 286 + row * 84, 72, 40, chair="top" if row == 0 else "bottom")

    plan.desk(900, 180, 72, 40, chair="left")
    plan.standing(880, 300, 58, 32)
    plan.standing(880, 360, 58, 32)

    plan.north(1240, 425)
    plan.scale_bar(70, 440)

    return plan


def build_u_shape() -> Plan:
    plan = Plan("u-shape", "L0", 1400, 933)

    plan.zone(68, 68, 353, 797, "desk")
    plan.zone(979, 68, 353, 797, "desk")
    plan.zone(68, 578, 1264, 287, "desk")
    plan.zone(88, 88, 313, 152, "meeting")
    plan.zone(88, 260, 313, 120, "kitchen")
    plan.zone(999, 88, 313, 92, "wc")
    plan.zone(999, 200, 313, 100, "focus")
    plan.zone(999, 320, 313, 100, "lounge")
    plan.zone(88, 600, 172, 250, "reception")
    plan.zone(1120, 600, 192, 250, "core")

    plan.outline([(50, 50), (430, 50), (430, 560), (970, 560), (970, 50), (1350, 50), (1350, 883), (50, 883)])

    # Courtyard terrace.
    plan.rect(448, 60, 504, 486, fill=ZONE["court"])
    for index in range(1, 7):
        plan.line(448 + index * 72, 60, 448 + index * 72, 546, "#d9d4c7", 1)
    for index in range(1, 6):
        plan.line(448, 60 + index * 78, 952, 60 + index * 78, "#d9d4c7", 1)
    plan.plant(520, 150, r=24)
    plan.plant(880, 170, r=20)
    plan.plant(560, 470, r=18)
    plan.sofa(700, 440, 120, 44, facing="up")
    plan.text(700, 110, "COURTYARD", size=20, spacing=5, weight=600, fill=LABEL_SOFT)

    # Windows on the exterior.
    plan.window(110, 50, 390, 50)
    plan.window(1010, 50, 1310, 50)
    plan.window(50, 110, 50, 830)
    plan.window(1350, 110, 1350, 830)
    plan.window(110, 883, 510, 883)
    plan.window(610, 883, 1290, 883)
    plan.window(430, 300, 430, 540)
    plan.window(970, 300, 970, 540)

    # Interior walls.
    plan.wall([(401, 88), (401, 240), (88, 240)])
    plan.wall([(88, 380), (401, 380)])
    plan.wall([(999, 180), (1312, 180)])
    plan.wall([(999, 300), (1312, 300)])
    plan.wall([(999, 420), (1312, 420)])
    plan.wall([(1120, 600), (1120, 850)])
    plan.wall([(88, 600), (260, 600), (260, 850)])

    plan.door(240, 883, 1, 0, length=60, inward=(0, -1), gap=22)
    plan.door(300, 883, -1, 0, length=60, inward=(0, -1), gap=22)
    plan.door(401, 200, 0, -1, length=58, inward=(-1, 0))
    plan.door(401, 340, 0, -1, length=58, inward=(-1, 0))
    plan.door(999, 150, 0, 1, length=52, inward=(1, 0))
    plan.door(999, 270, 0, 1, length=52, inward=(1, 0))
    plan.door(999, 390, 0, 1, length=52, inward=(1, 0))
    plan.door(1120, 730, 0, -1, length=64, inward=(-1, 0))

    # Left wing: meeting room, kitchen, desks 3 x 4.
    plan.meeting_room(92, 92, 305, 144, chairs=8)
    plan.text(244, 104, "MEETING", size=16, spacing=2.2, weight=600)
    plan.kitchen(88, 260, 313, 120)

    for row in range(3):
        for col in range(3):
            plan.desk(88 + col * 111, 390 + row * 75, 80, 44, chair="top" if row % 2 == 0 else "bottom")

    # Right wing: WC, focus, lounge, desks 3 x 3.
    plan.wc(999, 88, 313, 92, stalls=3)
    for index in range(3):
        plan.rect(1010 + index * 100, 210, 88, 80, fill="#faf8f2", stroke=DESK_LINE, sw=1.1)
        plan.text(1054 + index * 100, 292, "FOCUS", size=11, spacing=1.4, weight=600, fill=LABEL_SOFT)
    plan.sofa(1020, 330, 110, 44)
    plan.sofa(1150, 330, 110, 44)
    plan.rect(1090, 386, 44, 28, fill="#f6f3ea", stroke=DESK_LINE, sw=1.1, rx=4)

    for row in range(2):
        for col in range(3):
            plan.desk(1000 + col * 111, 440 + row * 75, 80, 44, chair="top" if row % 2 == 0 else "bottom")

    # Bottom wing: reception, 2 x 7 desks, standing desks, core.
    plan.rect(100, 640, 140, 32, fill="#fdfcf8", stroke=DESK_LINE, sw=1.3, rx=4)
    plan.text(170, 656, "RECEPTION", size=11, spacing=1.4, weight=600, fill=LABEL_SOFT)
    plan.plant(120, 800, r=12)

    for row in range(4):
        for col in range(6):
            active = not (row == 3 and col == 5)
            plan.desk(420 + col * 96, 596 + row * 72, 80, 44, chair="top" if row % 2 == 0 else "bottom", active=active)

    for row in range(4):
        plan.standing(290, 610 + row * 60, 56, 30)

    # Core.
    plan.stairs(1132, 610, 160, 130, steps=9)
    plan.lift(1132, 760, 68, 72)
    plan.lift(1212, 760, 68, 72)
    plan.text(1206, 748, "LIFTS", size=11, spacing=1.8, weight=600, fill=LABEL_SOFT)

    plan.north(1330, 860)
    plan.scale_bar(90, 900)

    return plan


def build_open_core() -> Plan:
    plan = Plan("open-core", "L1", 1350, 1227)

    plan.zone(68, 68, 1214, 1091, "desk")

    # Central core.
    plan.zone(545, 500, 260, 260, "core")

    # Corner rooms and services.
    plan.zone(88, 88, 240, 190, "meeting")
    plan.zone(1000, 88, 240, 170, "kitchen")
    plan.zone(1000, 280, 240, 110, "focus")
    plan.zone(88, 330, 240, 110, "lounge")
    plan.zone(88, 930, 240, 180, "reception")
    plan.zone(1000, 930, 240, 150, "wc")
    plan.zone(1000, 800, 240, 110, "focus")

    plan.outline([(50, 50), (1300, 50), (1300, 1177), (50, 1177)])
    plan.window(100, 50, 1250, 50)
    plan.window(100, 1177, 1250, 1177)
    plan.window(50, 100, 50, 1120)
    plan.window(1300, 100, 1300, 1120)

    # Core walls.
    plan.wall([(545, 500), (805, 500), (805, 760), (545, 760), (545, 500)], thickness=8)
    plan.door(545, 620, 0, 1, length=60, inward=(1, 0), gap=16)

    # Room walls.
    plan.wall([(328, 88), (328, 278), (88, 278)])
    plan.wall([(1000, 258), (1240, 258)])
    plan.wall([(1000, 390), (1240, 390)])
    plan.wall([(88, 440), (328, 440)])
    plan.wall([(88, 930), (328, 930), (328, 1110)])
    plan.wall([(1000, 930), (1240, 930)])
    plan.wall([(1000, 800), (1240, 800)])

    plan.door(328, 220, 0, 1, length=56, inward=(-1, 0))
    plan.door(1100, 258, 0, 1, length=56, inward=(0, -1))
    plan.door(1100, 390, 0, 1, length=56, inward=(0, -1))
    plan.door(328, 400, 0, -1, length=56, inward=(-1, 0))
    plan.door(328, 980, 0, 1, length=56, inward=(-1, 0))
    plan.door(1100, 930, 0, -1, length=56, inward=(0, 1))
    plan.door(1100, 800, 0, -1, length=56, inward=(0, 1))
    plan.door(300, 1177, 1, 0, length=56, inward=(0, -1), gap=22)
    plan.door(356, 1177, -1, 0, length=56, inward=(0, -1), gap=22)

    # Room furniture.
    plan.meeting_room(92, 92, 232, 182, chairs=8)
    plan.text(208, 104, "MEETING", size=15, spacing=2.2, weight=600)
    plan.kitchen(1004, 92, 232, 162)
    plan.wc(1004, 934, 232, 142, stalls=3)

    for index in range(3):
        plan.rect(1004 + index * 78, 292, 70, 86, fill="#faf8f2", stroke=DESK_LINE, sw=1.1)
        plan.text(1039 + index * 78, 384, "FOCUS", size=10, spacing=1.2, weight=600, fill=LABEL_SOFT)
        plan.rect(1004 + index * 78, 812, 70, 86, fill="#faf8f2", stroke=DESK_LINE, sw=1.1)

    plan.sofa(96, 344, 110, 44)
    plan.sofa(96, 396, 110, 44)
    plan.rect(224, 356, 36, 36, fill="#f6f3ea", stroke=DESK_LINE, sw=1.1, rx=4)

    plan.rect(100, 980, 140, 32, fill="#fdfcf8", stroke=DESK_LINE, sw=1.3, rx=4)
    plan.text(170, 996, "RECEPTION", size=11, spacing=1.4, weight=600, fill=LABEL_SOFT)
    plan.plant(300, 1080, r=12)

    # Core furniture.
    plan.stairs(562, 516, 110, 140, steps=8)
    plan.lift(700, 516, 84, 60)
    plan.lift(700, 586, 84, 60)
    plan.text(742, 664, "LIFTS", size=11, spacing=1.8, weight=600, fill=LABEL_SOFT)
    plan.text(620, 690, "STAIRS", size=11, spacing=1.8, weight=600, fill=LABEL_SOFT)

    # Desk pods: top, left, right, bottom, around the core.
    for row in range(3):
        for col in range(4):
            plan.desk(380 + col * 110, 100 + row * 88, 78, 42, chair="top" if row == 0 else "bottom")

    for row in range(5):
        for col in range(2):
            plan.desk(100 + col * 110, 500 + row * 78, 78, 42, chair="left" if col == 0 else "right")

    for row in range(3):
        for col in range(2):
            plan.desk(1140 - col * 110, 500 + row * 96, 78, 42, chair="right" if col == 0 else "left")

    for row in range(3):
        for col in range(4):
            active = not (row == 2 and col == 3)
            plan.desk(380 + col * 110, 850 + row * 88, 78, 42, chair="top" if row == 0 else "bottom", active=active)

    plan.standing(470, 760, 56, 32)
    plan.standing(850, 470, 56, 32)
    plan.standing(850, 760, 56, 32)

    plan.north(1290, 70)
    plan.scale_bar(80, 1150)

    return plan


def build_vertical() -> Plan:
    plan = Plan("vertical", "G", 1000, 1667)

    plan.zone(68, 68, 864, 1514, "desk")
    plan.zone(100, 100, 340, 130, "meeting")
    plan.zone(470, 100, 300, 130, "focus")
    plan.zone(100, 1000, 340, 160, "meeting")
    plan.zone(470, 1000, 240, 160, "focus")
    plan.zone(100, 1200, 280, 150, "kitchen")
    plan.zone(400, 1200, 220, 150, "wc")
    plan.zone(640, 1200, 292, 150, "lounge")
    plan.zone(100, 1390, 400, 200, "reception")
    plan.zone(520, 1390, 412, 200, "core")

    plan.outline([(50, 50), (950, 50), (950, 1617), (50, 1617)])
    for index in range(6):
        plan.window(50, 120 + index * 250, 50, 300 + index * 250)
        plan.window(950, 120 + index * 250, 950, 300 + index * 250)
    plan.window(120, 50, 480, 50)
    plan.window(540, 50, 880, 50)
    plan.window(120, 1617, 420, 1617)

    # Interior walls.
    plan.wall([(440, 100), (440, 230), (100, 230)])
    plan.wall([(770, 100), (770, 230), (470, 230)])
    plan.wall([(440, 1000), (440, 1160), (100, 1160)])
    plan.wall([(710, 1000), (710, 1160), (470, 1160)])
    plan.wall([(380, 1200), (380, 1350)])
    plan.wall([(620, 1200), (620, 1350)])
    plan.wall([(500, 1390), (500, 1590)])

    plan.door(200, 1617, 1, 0, length=60, inward=(0, -1), gap=22)
    plan.door(260, 1617, -1, 0, length=60, inward=(0, -1), gap=22)
    plan.door(440, 180, 0, -1, length=56, inward=(-1, 0))
    plan.door(770, 180, 0, -1, length=56, inward=(-1, 0))
    plan.door(440, 1100, 0, -1, length=56, inward=(-1, 0))
    plan.door(710, 1100, 0, -1, length=56, inward=(-1, 0))
    plan.door(380, 1280, 0, -1, length=52, inward=(-1, 0))
    plan.door(620, 1280, 0, -1, length=52, inward=(1, 0))
    plan.door(500, 1480, 0, -1, length=60, inward=(1, 0))

    # Room furniture.
    plan.meeting_room(104, 104, 332, 122, chairs=8)
    plan.text(270, 116, "MEETING", size=15, spacing=2.2, weight=600)
    for index in range(2):
        plan.rect(484 + index * 140, 116, 116, 98, fill="#faf8f2", stroke=DESK_LINE, sw=1.1)
        plan.text(542 + index * 140, 222, "FOCUS", size=10, spacing=1.2, weight=600, fill=LABEL_SOFT)

    plan.meeting_room(104, 1004, 332, 152, chairs=8)
    plan.text(270, 1016, "MEETING", size=15, spacing=2.2, weight=600)
    for index in range(2):
        plan.rect(484 + index * 112, 1016, 96, 128, fill="#faf8f2", stroke=DESK_LINE, sw=1.1)

    plan.kitchen(100, 1200, 280, 150)
    plan.wc(400, 1200, 220, 150, stalls=2)

    plan.sofa(660, 1220, 110, 44)
    plan.sofa(780, 1220, 110, 44)
    plan.rect(710, 1290, 44, 28, fill="#f6f3ea", stroke=DESK_LINE, sw=1.1, rx=4)

    plan.rect(120, 1460, 150, 32, fill="#fdfcf8", stroke=DESK_LINE, sw=1.3, rx=4)
    plan.text(195, 1476, "RECEPTION", size=11, spacing=1.4, weight=600, fill=LABEL_SOFT)
    plan.plant(440, 1460, r=11)

    plan.stairs(540, 1410, 150, 160, steps=9)
    plan.lift(720, 1410, 88, 70)
    plan.lift(720, 1500, 88, 70)
    plan.text(764, 1398, "LIFTS", size=11, spacing=1.8, weight=600, fill=LABEL_SOFT)

    # Desk pods along the length of the building.
    for row in range(2):
        for col in range(3):
            active = not (row == 1 and col == 2)
            plan.desk(100 + col * 104, 760 + row * 96, 78, 42, chair="top" if row == 0 else "bottom", active=active)

    for row in range(2):
        for col in range(4):
            plan.desk(100 + col * 104, 480 + row * 96, 78, 42, chair="top" if row == 0 else "bottom")

    plan.desk(100, 320, 78, 42, chair="top", active=False)
    plan.desk(210, 320, 78, 42, chair="top")

    plan.standing(640, 540, 56, 32)
    plan.standing(640, 640, 56, 32)

    plan.north(890, 90)
    plan.scale_bar(90, 1590)

    return plan


def build_tall() -> Plan:
    # A very tall, narrow floor (0.25:1) to exercise long vertical scrolling and zoom.
    height = 4000
    bottom = height - 50
    service = height - 700
    bands = 4
    band_height = 700

    plan = Plan("tall", "T", 1000, height)

    plan.zone(68, 68, 864, bottom - 86, "desk")
    plan.zone(100, 100, 340, 130, "meeting")
    plan.zone(470, 100, 300, 130, "focus")
    for band in range(bands):
        top = 300 + band * band_height
        plan.zone(560, top + 430, 340, 160, "meeting")
    plan.zone(100, service, 340, 160, "meeting")
    plan.zone(470, service, 240, 160, "focus")
    plan.zone(100, service + 200, 280, 150, "kitchen")
    plan.zone(400, service + 200, 220, 150, "wc")
    plan.zone(640, service + 200, 292, 150, "lounge")
    plan.zone(100, service + 390, 400, 200, "reception")
    plan.zone(520, service + 390, 412, 200, "core")

    plan.outline([(50, 50), (950, 50), (950, bottom), (50, bottom)])
    for index in range((bottom - 220) // 250):
        plan.window(50, 120 + index * 250, 50, 300 + index * 250)
        plan.window(950, 120 + index * 250, 950, 300 + index * 250)
    plan.window(120, 50, 480, 50)
    plan.window(540, 50, 880, 50)
    plan.window(120, bottom, 420, bottom)

    # Interior walls: top rooms, one meeting room per band, service block.
    plan.wall([(440, 100), (440, 230), (100, 230)])
    plan.wall([(770, 100), (770, 230), (470, 230)])
    plan.door(440, 180, 0, -1, length=56, inward=(-1, 0))
    plan.door(770, 180, 0, -1, length=56, inward=(-1, 0))

    for band in range(bands):
        top = 300 + band * band_height
        plan.wall([(900, top + 430), (560, top + 430), (560, top + 590), (900, top + 590)])
        plan.door(560, top + 540, 0, -1, length=56, inward=(1, 0))

    plan.wall([(440, service), (440, service + 160), (100, service + 160)])
    plan.wall([(710, service), (710, service + 160), (470, service + 160)])
    plan.wall([(380, service + 200), (380, service + 350)])
    plan.wall([(620, service + 200), (620, service + 350)])
    plan.wall([(500, service + 390), (500, service + 590)])

    plan.door(200, bottom, 1, 0, length=60, inward=(0, -1), gap=22)
    plan.door(260, bottom, -1, 0, length=60, inward=(0, -1), gap=22)
    plan.door(440, service + 100, 0, -1, length=56, inward=(-1, 0))
    plan.door(710, service + 100, 0, -1, length=56, inward=(-1, 0))
    plan.door(380, service + 280, 0, -1, length=52, inward=(-1, 0))
    plan.door(620, service + 280, 0, -1, length=52, inward=(1, 0))
    plan.door(500, service + 480, 0, -1, length=60, inward=(1, 0))

    # Room furniture.
    plan.meeting_room(104, 104, 332, 122, chairs=8)
    plan.text(270, 116, "MEETING", size=15, spacing=2.2, weight=600)
    for index in range(2):
        plan.rect(484 + index * 140, 116, 116, 98, fill="#faf8f2", stroke=DESK_LINE, sw=1.1)
        plan.text(542 + index * 140, 222, "FOCUS", size=10, spacing=1.2, weight=600, fill=LABEL_SOFT)

    for band in range(bands):
        top = 300 + band * band_height
        plan.meeting_room(564, top + 434, 332, 152, chairs=8)
        plan.text(730, top + 446, "MEETING", size=15, spacing=2.2, weight=600)

    plan.meeting_room(104, service + 4, 332, 152, chairs=8)
    plan.text(270, service + 16, "MEETING", size=15, spacing=2.2, weight=600)
    for index in range(2):
        plan.rect(484 + index * 112, service + 16, 96, 128, fill="#faf8f2", stroke=DESK_LINE, sw=1.1)

    plan.kitchen(100, service + 200, 280, 150)
    plan.wc(400, service + 200, 220, 150, stalls=2)

    plan.sofa(660, service + 220, 110, 44)
    plan.sofa(780, service + 220, 110, 44)
    plan.rect(710, service + 290, 44, 28, fill="#f6f3ea", stroke=DESK_LINE, sw=1.1, rx=4)

    plan.rect(120, service + 460, 150, 32, fill="#fdfcf8", stroke=DESK_LINE, sw=1.3, rx=4)
    plan.text(195, service + 476, "RECEPTION", size=11, spacing=1.4, weight=600, fill=LABEL_SOFT)
    plan.plant(440, service + 460, r=11)

    plan.stairs(540, service + 410, 150, 160, steps=9)
    plan.lift(720, service + 410, 88, 70)
    plan.lift(720, service + 500, 88, 70)
    plan.text(764, service + 398, "LIFTS", size=11, spacing=1.8, weight=600, fill=LABEL_SOFT)

    # Desk pods repeated down the length of the building.
    for band in range(bands):
        top = 300 + band * band_height
        for row in range(2):
            for col in range(4):
                plan.desk(100 + col * 104, top + 40 + row * 96, 78, 42, chair="top" if row == 0 else "bottom")
        for row in range(2):
            for col in range(3):
                active = not (band == 1 and row == 1 and col == 2)
                plan.desk(
                    100 + col * 104,
                    top + 320 + row * 96,
                    78,
                    42,
                    chair="top" if row == 0 else "bottom",
                    active=active,
                )
        plan.standing(640, top + 60, 56, 32)
        plan.standing(640, top + 180, 56, 32)
        plan.plant(860, top + 300, r=11)

    plan.north(890, 90)
    plan.scale_bar(90, bottom - 27)

    return plan


BUILDERS = [build_l_shape, build_horizontal, build_u_shape, build_open_core, build_vertical, build_tall]


def write_plan(plan: Plan) -> None:
    plan.validate()

    png = cairosvg.svg2png(bytestring=plan.to_svg().encode(), scale=SCALE)
    assert png is not None
    image = Image.open(io.BytesIO(png)).convert("RGB")
    quantized = image.quantize(colors=96, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    png_path = OUT_DIR / f"{plan.name}.png"
    json_path = OUT_DIR / f"{plan.name}.json"
    quantized.save(png_path, optimize=True)
    json_path.write_text(json.dumps(plan.to_plan(), separators=(",", ":")) + "\n")

    plan_data = plan.to_plan()
    kinds = {}
    for seat in plan_data["seats"]:
        kinds[seat["kind"]] = kinds.get(seat["kind"], 0) + 1
    active = sum(1 for seat in plan_data["seats"] if seat["is_active"])
    print(
        f"{plan.name:10s} {plan_data['width']}x{plan_data['height']} "
        f"seats={len(plan_data['seats'])} active={active} {kinds} "
        f"png={png_path.stat().st_size // 1024}KB"
    )


def main() -> None:
    for builder in BUILDERS:
        write_plan(builder())


if __name__ == "__main__":
    main()
