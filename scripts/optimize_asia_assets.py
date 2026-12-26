#!/usr/bin/env python3
"""
Lossless-geometry GLB texture optimizer for PandhuWibowo/asia-3d-assets.
Preserves ALL geometry, KHR_mesh_quantization, rigs, and animations intact.
Only downscales & compresses embedded images using Pillow, writing clean
4-byte-aligned GLB files to public/models/asia/ and generating docs/ASSETS.md.
"""
import io
import json
import os
import struct
import sys
from pathlib import Path
from PIL import Image

REPO_ROOT = Path("/home/antigravity/yusrihabib/costa-bay")
RAW_ASSETS = REPO_ROOT / "raw_assets" / "asia_repo" / "assets"
OUT_ROOT = REPO_ROOT / "public" / "models" / "asia"
CATALOG_PATH = Path("/tmp/asia_catalog.json")

# Assets whose full GLB we keep (rigged characters only; buildings/vehicles use _lod1/_lod2)
CHARACTER_NAMES = {
    "ojol_rider",
    "shopkeeper",
    "civil_servant_woman",
    "farmer",
    "villager_man",
    "villager_woman",
    "javanese_man",
    "balinese_woman",
}

# Only copy _lod2 for these huge distant background landmarks
LOD2_ONLY = {"volcano", "monas", "market_stall"}

# Max texture dimension overrides
HIGH_DETAIL_TEXTURES = {"pecel_lele_banner", "pecel_lele_tent"}


def has_real_alpha(img: Image.Image) -> bool:
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        alpha_extrema = rgba.getchannel("A").getextrema()
        return alpha_extrema[0] < 245
    return False


def optimize_image_bytes(raw_bytes: bytes, mime: str, max_dim: int, quality: int, force_jpeg_if_opaque: bool):
    try:
        im = Image.open(io.BytesIO(raw_bytes))
    except Exception:
        return raw_bytes, mime

    orig_size = len(raw_bytes)
    real_alpha = has_real_alpha(im)

    # Resize if larger than max_dim
    w, h = im.size
    if max(w, h) > max_dim:
        scale = max_dim / float(max(w, h))
        nw = max(4, int(round(w * scale)))
        nh = max(4, int(round(h * scale)))
        im = im.resize((nw, nh), Image.Resampling.LANCZOS)

    out = io.BytesIO()
    if real_alpha:
        im_out = im.convert("RGBA")
        im_out.save(out, format="PNG", optimize=True, compress_level=9)
        new_mime = "image/png"
    elif force_jpeg_if_opaque or mime == "image/jpeg":
        im_out = im.convert("RGB")
        im_out.save(out, format="JPEG", quality=quality, optimize=True)
        new_mime = "image/jpeg"
    else:
        im_out = im.convert("RGB")
        im_out.save(out, format="JPEG", quality=quality, optimize=True)
        new_mime = "image/jpeg"

    new_bytes = out.getvalue()
    # Keep original if optimization somehow increased size
    if len(new_bytes) >= orig_size and max(w, h) <= max_dim:
        return raw_bytes, mime
    return new_bytes, new_mime


def optimize_glb(src: Path, dst: Path, max_dim: int = 512, quality: int = 72):
    data = src.read_bytes()
    magic, version, total_len = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF":
        raise ValueError(f"Not a GLB file: {src}")

    offset = 12
    json_bytes = None
    bin_bytes = b""
    while offset < len(data):
        chunk_len, chunk_type = struct.unpack_from("<II", data, offset)
        offset += 8
        payload = data[offset:offset + chunk_len]
        offset += chunk_len
        if chunk_type == 0x4E4F534A:  # JSON
            json_bytes = payload
        elif chunk_type == 0x004E4942:  # BIN
            bin_bytes = payload

    if json_bytes is None:
        raise ValueError(f"Missing JSON chunk in {src}")

    gltf = json.loads(json_bytes.decode("utf-8").rstrip("\x00 "))
    images = gltf.get("images", [])
    bvs = gltf.get("bufferViews", [])
    accessors = gltf.get("accessors", [])

    # Never touch a bufferView referenced by any accessor
    acc_bvs = {a["bufferView"] for a in accessors if "bufferView" in a}

    # Map bufferView index -> replacement (bytes, new_mime)
    # Track normal maps to keep slightly higher quality
    normal_img_idxs = set()
    textures = gltf.get("textures", [])
    for mat in gltf.get("materials", []):
        nt = mat.get("normalTexture")
        if nt and "index" in nt:
            t = textures[nt["index"]]
            if "source" in t:
                normal_img_idxs.add(t["source"])

    bv_replacements = {}
    for idx, img in enumerate(images):
        bv_idx = img.get("bufferView")
        if bv_idx is None or bv_idx in acc_bvs:
            continue
        bv = bvs[bv_idx]
        if bv.get("buffer", 0) != 0:
            continue
        start = bv.get("byteOffset", 0)
        length = bv["byteLength"]
        raw_img = bin_bytes[start:start + length]
        mime = img.get("mimeType", "image/png")
        img_max = 256 if idx in normal_img_idxs else max_dim
        img_q = 65 if idx in normal_img_idxs else quality
        new_bytes, new_mime = optimize_image_bytes(raw_img, mime, img_max, img_q, True)
        bv_replacements[bv_idx] = new_bytes
        img["mimeType"] = new_mime

    # Rebuild BIN chunk compactly with 4-byte alignment
    new_bin = bytearray()
    for bv_idx, bv in enumerate(bvs):
        if bv.get("buffer", 0) != 0:
            continue
        pad = (4 - (len(new_bin) % 4)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)
        new_offset = len(new_bin)
        if bv_idx in bv_replacements:
            chunk = bv_replacements[bv_idx]
        else:
            s = bv.get("byteOffset", 0)
            chunk = bin_bytes[s:s + bv["byteLength"]]
        new_bin.extend(chunk)
        bv["byteOffset"] = new_offset
        bv["byteLength"] = len(chunk)

    # Pad BIN to 4 bytes
    bin_pad = (4 - (len(new_bin) % 4)) % 4
    if bin_pad:
        new_bin.extend(b"\x00" * bin_pad)

    if gltf.get("buffers"):
        gltf["buffers"][0]["byteLength"] = len(new_bin)

    new_json = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_pad = (4 - (len(new_json) % 4)) % 4
    if json_pad:
        new_json += b" " * json_pad

    out_total = 12 + 8 + len(new_json) + 8 + len(new_bin)
    dst.parent.mkdir(parents=True, exist_ok=True)
    with dst.open("wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, out_total))
        f.write(struct.pack("<II", len(new_json), 0x4E4F534A))
        f.write(new_json)
        f.write(struct.pack("<II", len(new_bin), 0x004E4942))
        f.write(new_bin)

    return len(data), out_total


def main():
    if not RAW_ASSETS.exists():
        print("RAW_ASSETS not found:", RAW_ASSETS)
        sys.exit(1)

    catalog = {}
    if CATALOG_PATH.exists():
        for it in json.loads(CATALOG_PATH.read_text(encoding="utf-8")):
            catalog[it["name"]] = it

    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    rows = []
    total_raw = 0
    total_opt = 0

    for cat_dir in sorted(RAW_ASSETS.iterdir()):
        if not cat_dir.is_dir():
            continue
        cat = cat_dir.name
        for asset_dir in sorted(cat_dir.iterdir()):
            if not asset_dir.is_dir():
                continue
            name = asset_dir.name
            # Hard safety block on forbidden real brand names
            if name in ("kopi_tuku", "fore_coffee", "pondok_indah_mall") or name.startswith("aeon_mall_bsd"):
                print(f"SKIP FORBIDDEN: {name}")
                continue

            if name in CHARACTER_NAMES:
                candidates = [asset_dir / f"{name}.glb"]
                max_dim = 384
                quality = 70
            elif name in LOD2_ONLY:
                candidates = [asset_dir / f"{name}_lod2.glb"]
                max_dim = 512
                quality = 72
            else:
                candidates = [
                    asset_dir / f"{name}_lod1.glb",
                    asset_dir / f"{name}_lod2.glb",
                ]
                max_dim = 1024 if name in HIGH_DETAIL_TEXTURES else 512
                quality = 74 if name in HIGH_DETAIL_TEXTURES else 70

            for src in candidates:
                if not src.exists():
                    continue
                rel = src.relative_to(RAW_ASSETS)
                dst = OUT_ROOT / rel
                raw_b, opt_b = optimize_glb(src, dst, max_dim=max_dim, quality=quality)
                total_raw += raw_b
                total_opt += opt_b
                meta = catalog.get(name, {})
                tris = meta.get("triangles_lod2") if "_lod2" in src.name else (
                    meta.get("triangles_lod1") if "_lod1" in src.name else meta.get("triangles", 0)
                )
                rows.append((cat, name, src.name, tris or 0, raw_b / 1024, opt_b / 1024))
                print(f"{str(rel):60s} | {raw_b/1024:7.1f} KB -> {opt_b/1024:6.1f} KB ({opt_b*100/max(1,raw_b):4.0f}%)")

    print(f"\nTOTAL: {total_raw/1048576:.2f} MB -> {total_opt/1048576:.2f} MB ({total_opt*100/max(1,total_raw):.0f}%)")

    # Write docs/ASSETS.md
    doc = [
        "# ASSETS — Inventaris Aset 3D Indonesia (`asia-3d-assets`)",
        "",
        "Sumber: **\"Asia 3D Assets\" by PandhuWibowo** (https://github.com/PandhuWibowo/asia-3d-assets), lisensi **CC BY 4.0**.",
        "Semua file di bawah adalah salinan teroptimasi (resize tekstur & kompresi JPEG/PNG dengan Pillow, geometri & animasi utuh) di `public/models/asia/`.",
        "",
        f"- **Total sebelum optimasi:** {total_raw/1048576:.2f} MB",
        f"- **Total sesudah optimasi:** {total_opt/1048576:.2f} MB",
        "- **Merek nyata yang dikecualikan:** `kopi_tuku`, `fore_coffee`, `pondok_indah_mall`, `aeon_mall_bsd*`, interior mal.",
        "",
        "| Kategori | Aset | File | Segitiga | Raw (KB) | Opt (KB) |",
        "|---|---|---|---:|---:|---:|",
    ]
    for cat, name, fname, tris, rkb, okb in rows:
        doc.append(f"| {cat} | `{name}` | `{fname}` | {tris:,} | {rkb:.1f} | {okb:.1f} |")
    (REPO_ROOT / "docs" / "ASSETS.md").write_text("\n".join(doc) + "\n", encoding="utf-8")
    print("Wrote docs/ASSETS.md")


if __name__ == "__main__":
    main()
