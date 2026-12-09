"""Export static camera-motion glyphs. Usage: python tools/build_quantitative_previews.py [production-dir] [--check].
Requires numpy. No experiment checkout or Python needed at site build or runtime.
"""
from pathlib import Path
from hashlib import sha256
import json
import argparse
import re
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DEFAULT = ROOT.parent / 'Spherical-Calibration/.artifacts/s6-table2-motion/production'
OUT = ROOT/'public/fig/quantitative'
SCORES = '2f0f5c16877fc59283464fda0c7a195fab7a7863dd9678c3ca83463fd524b96f'
MOTIONS = ['single_axis_rotation','multi_axis_rotation','translation_only','low_parallax','rich','near_static','tartanair_v2']


def read_json(path, pin=None):
    raw = path.read_bytes()
    if pin:
        assert sha256(raw).hexdigest() == pin, path
    return json.loads(raw)


def glyph(xy, aim):
    # Keep the 32 actual sampled poses; straight chords only indicate frame order.
    ox = 61 if aim else 19
    points = xy + [ox, 19]
    assert abs(xy).max() < 18
    points = [f'{x:.2f},{y:.2f}' for x, y in points]
    color = '#aa671d' if aim else '#8a4258'
    return (f'<rect x="{ox-18}" y="1" width="36" height="36" rx="5" fill="#f7f8f8" stroke="#c7ced1"/>'
            f'<path d="M{ox-15} 19h30M{ox} 4v30" stroke="#d3dada"/>'
            f'<polyline points="{" ".join(points)}" fill="none" stroke="{color}" opacity=".5" stroke-width=".9"/>'
            + ''.join(f'<circle cx="{p.split(",")[0]}" cy="{p.split(",")[1]}" r=".85" fill="{color}"/>' for p in dict.fromkeys(points))
            + f'<circle cx="{ox}" cy="19" r="1.55" fill="{color}"/>')


def main(prod, check):
    scores = read_json(prod/'scores.json', SCORES)
    plan = read_json(prod/'plan.json', scores['plan_sha256'])
    source = (ROOT/'src/lib/quantitative-results.ts').read_text()
    values = re.findall(r"motion\('[^']+', '([\d.]+)', '([\d.]+)', '([\d.]+)'\)", source)
    assert len(values) == len(MOTIONS)
    receipt = {'campaign':'s6-table2-motion/production','scores_sha256':SCORES,
               'plan_sha256':scores['plan_sha256'],'poses':{}}
    def emit(name, data):
        if check:
            assert (OUT/name).read_text() == data, name
        else:
            (OUT/name).write_text(data)
    for name, printed in zip(MOTIONS,values):
        cases = [c for c in scores['cases'] if c['arm']=='filtered' and c['motion']==name]
        maps = [c for c in cases if c['returned']]
        assert len(cases)==9
        metrics = [f"{np.mean([c[k] for c in maps]):.3f}" for k in ['mean_deg','p90_deg']]
        assert (*metrics, f"{100*sum(c['mean_deg']<5 for c in maps)/len(cases):.1f}") == printed, name
        case, = [c for c in cases if c['seed']==7 and c['camera']=='pinhole']
        run, = [r for r in plan if r['id']==case['id']]
        path = prod/run['scene_truth']
        digest = sha256(path.read_bytes()).hexdigest()
        assert digest == case['sources_sha256']['scene_truth']
        with np.load(path) as scene:
            center, rot = scene['centers'], scene['rotations']
        assert center.shape==(32,3) and rot.shape==(32,3,3)
        assert np.allclose(center[0],0) and np.allclose(rot[0],np.eye(3))
        # World coordinates are forward, left, up. Orthographic position inset.
        f,l,u = center.T
        position = np.column_stack(((f-l)/np.sqrt(2),(f+l-2*u)/np.sqrt(6)))
        # World-to-camera rotation: transpose maps the optical axis (+X) back to world.
        f,l,u = rot[:,0,:].T
        angles = np.rad2deg(np.column_stack((-np.arctan2(l,f), -np.arctan2(u,np.hypot(f,l)))))
        scale = 10 if name=='tartanair_v2' else 1
        svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 38">'
               + glyph(position*17/scale,False) + glyph(angles*17/45,True) + '</svg>\n')
        emit(name+'.svg',svg)
        receipt['poses'][name] = dict(run=run['id'],scene=run['scene_truth'],sha256=digest,frames=len(center),
                                      position_half_range=scale,aim_half_range_deg=45)
    emit('provenance.json',json.dumps(receipt,indent=2)+'\n')


if __name__ == '__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('production',nargs='?',type=Path,default=DEFAULT)
    p.add_argument('--check',action='store_true')
    args=p.parse_args()
    main(args.production,args.check)
