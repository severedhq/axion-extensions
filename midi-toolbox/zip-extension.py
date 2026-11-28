#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Severed Inc.
# SPDX-License-Identifier: MIT
"""Zip an extension folder: extension.json at the root of the zip, files only
(no directory entries, no dot-files), in sorted order with one fixed time, so
the same files always give the same zip.

Usage: zip-extension.py <extension folder> <out.zip>
"""
import sys
import zipfile
from pathlib import Path

ZIP_TIME = (2026, 1, 1, 0, 0, 0)

root, out = Path(sys.argv[1]), Path(sys.argv[2])
files = sorted(p for p in root.rglob("*")
               if p.is_file() and not any(part.startswith(".") for part in p.relative_to(root).parts))
assert (root / "extension.json") in files, f"{root}: no extension.json"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for path in files:
        info = zipfile.ZipInfo(path.relative_to(root).as_posix(), ZIP_TIME)
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = (0o100755 if path.suffix == ".so" else 0o100644) << 16
        info.create_system = 3  # Unix, so the modes above are read
        z.writestr(info, path.read_bytes())
