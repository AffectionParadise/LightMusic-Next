#!/usr/bin/env python3
"""Shrink the GLB for the Folia mod-market 16 MB source limit.

Only the 14 PNG images embedded in the GLB are re-encoded to 1024px-px JPEG
(quality 82). Geometry, materials, nodes and bufferViews topology are kept;
bufferView byteOffsets are recalculated because image byte lengths change.
The original Zilux2 asset is never modified: pass input and output paths.
"""
from __future__ import annotations

import io
import json
import struct
import sys
from pathlib import Path

from PIL import Image


def read_glb(path: Path):
    data = path.read_bytes()
    magic, version, total = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2 or total != len(data):
        raise ValueError("not a glTF 2.0 GLB")
    offset = 12
    chunks = []
    while offset < len(data):
        length, kind = struct.unpack_from("<I4s", data, offset)
        chunks.append((kind, data[offset + 8:offset + 8 + length]))
        offset += 8 + length
    meta = next(body for kind, body in chunks if kind == b"JSON")
    binary = next(body for kind, body in chunks if kind == b"BIN\x00")
    return json.loads(meta), binary


def main() -> None:
    source = Path(sys.argv[1] if len(sys.argv) > 1 else "stage.bin")
    target = Path(sys.argv[2] if len(sys.argv) > 2 else "stage.optimized.bin")
    gltf, binary = read_glb(source)
    views = gltf["bufferViews"]
    image_by_view = {image["bufferView"]: image for image in gltf.get("images", [])}
    new_parts = []
    cursor = 0
    for index, view in enumerate(views):
        old_offset = view.get("byteOffset", 0)
        old_length = view["byteLength"]
        payload = binary[old_offset:old_offset + old_length]
        image = image_by_view.get(index)
        if image is not None:
            photo = Image.open(io.BytesIO(payload)).convert("RGB")
            photo.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            photo.save(out, "JPEG", quality=82, optimize=True)
            payload = out.getvalue()
            image["mimeType"] = "image/jpeg"
        pad = (-cursor) % 4
        if pad:
            new_parts.append(b"\0" * pad)
            cursor += pad
        view["byteOffset"] = cursor
        view["byteLength"] = len(payload)
        new_parts.append(payload)
        cursor += len(payload)
    pad = (-cursor) % 4
    if pad:
        new_parts.append(b"\0" * pad)
        cursor += pad
    merged = b"".join(new_parts)
    gltf["buffers"][0]["byteLength"] = len(merged)
    meta = json.dumps(gltf, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    meta += b" " * ((-len(meta)) % 4)
    total = 12 + 8 + len(meta) + 8 + len(merged)
    with target.open("wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(meta), b"JSON"))
        f.write(meta)
        f.write(struct.pack("<I4s", len(merged), b"BIN\x00"))
        f.write(merged)
    print(f"{source} ({source.stat().st_size:,}) -> {target} ({target.stat().st_size:,})")


if __name__ == "__main__":
    main()
