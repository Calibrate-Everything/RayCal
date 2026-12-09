"""Export camera reference geometry for the three exact Figure 2 clips.

Usage (from the site checkout, with Spherical-Calibration installed):
  python tools/export-figure2-fields.py /path/to/deliverables

Reads archives without modifying them. Requires NumPy, SciPy, Pillow and the
same registered camera models as the figure builder. Does not run an optimizer.
"""
import argparse
import hashlib
import inspect
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
from spherical_calibration.experiments.baselines.kitti360 import parse_mei_calibration
from spherical_calibration.experiments.fixed_distortion_bank import FixedDistortionBank


def read(path):
    return json.loads(path.read_text())


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def axis(n, stride):
    return np.unique(np.r_[np.arange(0, n, stride), n-1])


def erp_pixels(rays, w, h):
    x, y, z = np.moveaxis(rays, -1, 0)
    return ((np.arctan2(x, z)/(2*np.pi)+.5)*w-.5,
            (np.arcsin(np.clip(y, -1, 1))/np.pi+.5)*h-.5)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('archive', type=Path)
    p.add_argument('--media', type=Path, default=Path(__file__).resolve().parents[1]/'public/fig/method-figure2')
    p.add_argument('--out', type=Path, help='Directory for the three grids and their manifest (default: media directory)')
    args = p.parse_args()
    media = args.media
    out = args.out or media
    real = args.archive/'calibration-architecture-real-20261110'
    glass = args.archive/'calibration-architecture-glass-v2-20261111'
    src = glass/'video-source'
    proof = read(media/'provenance.json')
    cams = proof['cameras']
    assert sha(glass/'render_video.py') == proof['sourceBuilderSHA256']
    assert sha(glass/'video-provenance.json') == proof['sourceProvenanceSHA256']
    case, ref = read(src/'case.json'), read(src/'reference.json')
    assert ref['blind_case_sha256'] == sha(src/'case.json')
    assert ref['case_id'] == case['case_id'] == 'table3-f037999bd5e65664b1c6'
    assert ref['source_trajectory'] == 'AbandonedFactory/Data_hard/P000'
    assert ref['coordinate_convention'] == 'x-right_y-down_z-forward'
    assert ref['camera_model']['projection'] == 'erp'
    receipt = read(real/'data/roma-receipt.json')
    assert receipt['drive'] == '2013_05_28_drive_0000_sync' and receipt['camera'] == 'image_02'
    for i in receipt['source_indices']:
        path = real/'data'/f'{i:010d}.png'
        assert sha(path) == receipt['source_sha256'][path.name] == cams['fisheye']['sourceFramePngSHA256'][i]
    yaml = real/'data/image_02.yaml'
    assert sha(yaml) == 'd0cea483a5a5132568a80a9b9c89b9e3e5611460e134216672c2c2d33303d369'
    mei = parse_mei_calibration(yaml.read_text(), 'image_02')
    bank = FixedDistortionBank().camera('c019')
    assert str(bank) == cams['c019']['camera']
    # Re-run the paper's exact render at full resolution, not a guessed
    # equidistant circle: mask, longitude sign, shear order and sampling phase
    # must reproduce every channel of every c019 source frame.
    yy, xx = np.mgrid[:320, :320]
    c_rays, c_mask = bank.unproject(np.stack([xx, yy], -1))
    mx, my = erp_pixels(c_rays, 1024, 512)
    for i in range(30):
        ep = src/'erp-frames'/f'{i:06d}.png'
        cp = src/'c019-frames'/ep.name
        assert sha(ep) == case['images'][i]['sha256'] == cams['erp']['sourceFramePngSHA256'][i]
        assert sha(cp) == cams['c019']['sourceFramePngSHA256'][i]
        im = np.asarray(Image.open(ep).convert('RGB'))
        projected = np.stack([map_coordinates(im[:,:,k], [my,mx], order=1, mode='wrap') for k in range(3)], -1)
        projected[~c_mask] = 0
        assert np.array_equal(projected, np.asarray(Image.open(cp).convert('RGB'))), cp
    result, packets = {}, {}
    for name, stride in [('fisheye',8), ('erp',4), ('c019',2)]:
        c = cams[name]
        w, h = c['originalSize']
        assert (w,h) == {'fisheye':(1400,1400),'erp':(1024,512),'c019':(320,320)}[name]
        assert w*c['clipSize'][1] == h*c['clipSize'][0]
        for ext in ['mp4','webp']:
            filename = f'{name}-input.{ext}'
            assert sha(media/filename) == c['exports'][filename]
        assert Image.open(media/f'{name}-input.webp').size == (w,h)
        xs, ys = axis(w, stride), axis(h, stride)
        x, y = np.meshgrid(xs, ys)
        uv = np.stack([x, y], -1)
        if name == 'fisheye':
            archive_gt = real/'assets/geometry.npz'
            with np.load(archive_gt, allow_pickle=False) as g:
                assert g['mask'].shape == (h,w)
                mask = g['mask'][y,x]
                rays = g['gt_rays'][y,x]
            check, good = mei.unproject(x,y)
            assert np.all(good[mask]) and np.allclose(check[mask], rays[mask], atol=1e-10, rtol=0)
            recovered, ok = mei.project(rays[mask])
            source = 'KITTI-360 published MEI image_02 calibration; Figure 2 native geometry.npz / gt_rays'
            domain = 'Archived photometric aperture from source frames 1, 9, 22 intersected with the MEI physical domain; aperture is not supplied ground truth.'
            evidence = dict(calibrationSHA256=sha(yaml), geometrySHA256=sha(archive_gt),
                            sourceReceiptSHA256=sha(real/'data/roma-receipt.json'))
        elif name == 'erp':
            lon, lat = 2*np.pi*((x+.5)/w-.5), np.pi*((y+.5)/h-.5)
            rays = np.stack([np.cos(lat)*np.sin(lon), np.sin(lat), np.cos(lat)*np.cos(lon)], -1)
            mask = np.ones(x.shape, bool)
            recovered, ok = np.stack(erp_pixels(rays[mask],w,h), -1), True
            source = 'TartanAir exact virtual ERP-360x180 camera from Figure 2 case table3-f037999bd5e65664b1c6 / reference.json'
            domain = 'Full 360° × 180° raster; half-texel centres, not duplicated seam or pole vertices.'
            evidence = dict(referenceSHA256=sha(src/'reference.json'), caseSHA256=sha(src/'case.json'))
        else:
            rays, mask = c_rays[y,x], c_mask[y,x]
            recovered, ok = bank.project(rays[mask])
            source = 'Registered c019 ShearFisheyeCamera (a=0.4, b=-0.3) used to render the Figure 2 input from its paired ERP'
            domain = 'Exact registered support in sheared sensor coordinates.'
            evidence = dict(rendererSHA256=sha(glass/'render_video.py'),
                            cameraModuleSHA256=sha(Path(inspect.getfile(type(bank)))),
                            sourceFramesReproducedPixelExactly=30)
        if not np.all(ok):
            # c019 inverse shears can land ~1e-14 px outside an exact
            # border centre; keep the source unprojection's domain.
            failed = uv[mask][~ok]
            assert name == 'c019' and np.all(((failed == 0) | (failed == [w-1,h-1])).any(axis=1))
            assert np.max(np.abs(failed-recovered[~ok])) < 1e-10
        reproj = np.linalg.norm(recovered-uv[mask], axis=-1).max()
        assert reproj < 1e-4
        # CV right/down/forward -> viewer forward/left/up.
        flu = rays[mask][:,[2,0,1]] * np.array([1,-1,-1])
        assert np.max(np.abs(np.linalg.norm(flu,axis=-1)-1)) < 1e-7
        buf = np.zeros((*mask.shape,3),dtype='<i2')
        buf[mask] = np.rint(32767*flu)
        deq = buf[mask].astype(float)
        deq /= np.linalg.norm(deq,axis=1)[:,None]
        deg = np.rad2deg(np.arctan2(np.linalg.norm(np.cross(deq,flu),axis=-1), (deq*flu).sum(-1))).max()
        assert deg < .002 and np.array_equal(np.any(buf!=0,axis=-1),mask)
        filename = f'{name}-reference.i16'
        packets[filename] = buf.tobytes()
        result[name] = dict(field='fig/method-figure2/'+filename, grid=dict(pixels=[w,h],x=xs.tolist(),y=ys.tolist()),
                            kind='reference', source=source, dataset=c['dataset'], domain=domain,
                            coordinates='Native top-left integer pixel centers; texture UV = (pixel + 0.5) / native size before vertical GL flip. Clip fills entire native extent.',
                            encoding='Row-major y then x; xyz = forward/left/up; little-endian SNORM16 / 32767; zero triple = invalid.',
                            inputVideoSHA256=c['exports'][name+'-input.mp4'], posterSHA256=c['exports'][name+'-input.webp'],
                            fieldSHA256=hashlib.sha256(packets[filename]).hexdigest(), validGridSamples=int(mask.sum()),
                            maxRoundTripPixels=float(reproj), maxQuantizationDegrees=float(deg), evidence=evidence)
    out.mkdir(exist_ok=True, parents=True)
    for filename, packet in packets.items():
        (out/filename).write_bytes(packet)
    (out/'field-provenance.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')


if __name__ == '__main__':
    main()
