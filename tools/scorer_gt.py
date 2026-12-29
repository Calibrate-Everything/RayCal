"""Exact scorer GT rays for the sphere generators.

Each benchmark case keeps its GT under <table3>/<root>/scorer/<case>/rays.npz:
`rays` (H, W, 3) float64 unit rays in the solver frame (x right, y down,
z forward) and `support` (H, W) bool, the scoring domain. A case may exist under
several roots; the valid one is the root whose blind/<case>/case.json hashes to
the scorer reference's blind_case_sha256.

Packet format (read by src/lib/sphere-viewer.js): 4-byte tag RAYS, uint32-LE
count, then count signed-normalized int16-LE XYZ triplets in native
forward/left/up.
"""
from hashlib import sha256
import io
import json
from pathlib import Path
import struct

import numpy as np

PRECISION = 'exact GT rays • signed 16-bit display'
DOMAIN = 'scorer support'


def digest(b):
    return sha256(b).hexdigest()


def native(r):
    """Solver frame (x right, y down, z forward) -> forward/left/up."""
    return np.stack((r[..., 2], -r[..., 0], -r[..., 1]), -1)


class ScorerGT:
    def __init__(self, table3):
        self.table3 = Path(table3)
        self.roots = sorted(p for p in self.table3.iterdir() if (p/'scorer').is_dir())
        assert self.roots, self.table3

    def locate(self, case):
        found = []
        for root in self.roots:
            ref = root/'scorer'/case/'reference.json'
            blind = root/'blind'/case/'case.json'
            if not (ref.is_file() and blind.is_file()):
                continue
            reference = json.loads(ref.read_bytes())
            if reference['case_id'] == case and reference['blind_case_sha256'] == digest(blind.read_bytes()):
                found.append((root, reference))
        if len(found) != 1:
            raise LookupError(f'{case}: {len(found)} scorer GT roots with a matching blind case')
        return found[0]

    def load(self, case):
        """Return native rays, support, source path relative to table3 and its SHA-256."""
        root, reference = self.locate(case)
        path = root/'scorer'/case/reference['rays_path']
        data = path.read_bytes()
        h = digest(data)
        assert h == reference['rays_sha256'], path
        with np.load(io.BytesIO(data)) as d:
            rays, support = d['rays'], d['support']
        assert support.dtype == bool and rays.shape == (*support.shape, 3), path
        assert int(support.sum()) == reference.get('support_pixels', int(support.sum())), path
        return native(rays), support, str(path.relative_to(self.table3)), h


def packet(rays, support, across):
    """Sample every `step`-th pixel (offset step//2) inside support; step = max side / across."""
    step = max(1, round(max(support.shape)/across))
    ix = (slice(step//2, None, step),)*2
    v = rays[ix][support[ix]].astype(np.float64)
    norm = np.linalg.norm(v, axis=1, keepdims=True)
    assert len(v) > 500 and np.isfinite(v).all() and (np.abs(norm-1) < 1e-6).all()
    q = np.rint(v/norm*32767).astype('<i2')
    return b'RAYS'+struct.pack('<I', len(q))+q.tobytes(), step
