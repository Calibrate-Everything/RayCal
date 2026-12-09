// The plotted number and its label share one source. Keep the reported precision.
type Mark = { number: number | null; label: string };
type Row = { name: string; note?: string; marks: [Mark, Mark] };
type Result = {
  id: string; tab: string; title: string; caption: string; axis: string;
  series: [string, string]; ticks: number[]; log?: boolean; rows: Row[];
};

function degrees(value: string, note = ''): Mark {
  return {number: Number(value), label: value.replace('-', '−') + '°' + note};
}
function standard(name: string, ours: string, baseline: string, method: string): Row {
  return {name, marks: [degrees(ours), degrees(baseline, ' · ' + method)]};
}
function distorted(name: string, ours: string, fail: number, baseline: [string, number, string] | string): Row {
  const mark = typeof baseline === 'string' ? {number: null, label: baseline}
    : degrees(baseline[0], ' · ' + baseline[1] + '% Fail · ' + baseline[2]);
  return {name, marks: [degrees(ours, ' · ' + fail + '% Fail'), mark]};
}
function feedback(name: string, full: string, noRetracking: string, noITA: string): Row {
  return {name, note: 'Full: ' + full + '°', marks: [degrees(noRetracking), degrees(noITA)]};
}
function motion(name: string, mean: string, p90: string, recovered: string): Row {
  return {name, note: recovered + '% Recovered', marks: [degrees(mean), degrees(p90)]};
}

export const quantitativeResults: Result[] = [
  {
    id: 'standard', tab: 'Standard Cameras', title: 'Calibration on Real and Synthetic Video.',
    caption: 'Each pair compares RayCal with the baseline that had the lowest mean angular error for that camera. On the TartanAir V2 ERP camera, the error drops from 38.9° to 0.23°.',
    axis: 'Mean Angular Error · Log Scale', log: true, ticks: [.01, .1, 1, 10, 100], series: ['RayCal', 'Best Baseline'],
    rows: [
      standard('EuRoC · pinhole', '0.13', '0.09', 'DroidCalib'),
      standard('TUM-VI · fisheye', '0.11', '0.48', 'DroidCalib'),
      standard('KITTI-360 · pinhole', '0.59', '2.92', 'COLMAP'),
      standard('TartanAir V2 · pinhole', '0.11', '0.10', 'DroidCalib'),
      standard('TartanAir V2 · fisheye', '0.19', '0.36', 'DroidCalib'),
      standard('TartanAir V2 · panorama', '0.23', '38.9', 'UniK3D'),
      standard('Replica · pinhole', '0.04', '0.02', 'COLMAP'),
      standard('Replica · fisheye', '0.02', '0.15', 'PRaDA'),
      standard('Replica · panorama', '0.07', '12.9', 'UniK3D'),
    ],
  },
  {
    id: 'distortion', tab: 'Distorted Cameras', title: 'Calibration Under Strong Distortion.',
    caption: 'Bars show mean angular error on successful calibrations; failure rates count all attempts. No baseline succeeded on either the sheared fisheye or the rotated ERP camera.',
    axis: 'Mean Angular Error · Log Scale', log: true, ticks: [.01, .1, 1, 10], series: ['RayCal', 'Best Baseline'],
    rows: [
      distorted('Pinhole · radial', '0.12', 1, ['0.23', 2, 'COLMAP']),
      distorted('Pinhole · tangential', '0.12', 0, ['0.22', 2, 'COLMAP']),
      distorted('Pinhole · combined', '0.15', 0, ['0.20', 2, 'COLMAP']),
      distorted('Fisheye · radial', '0.23', 0, ['0.30', 0, 'DroidCalib']),
      distorted('Fisheye · tangential', '0.24', 0, ['2.70', 47, 'DroidCalib']),
      distorted('Fisheye · combined', '0.17', 1, ['1.35', 0, 'DroidCalib']),
      distorted('Fisheye · multimodal', '1.31', 11, ['3.74', 93, 'PRaDA']),
      distorted('Fisheye · shear', '0.33', 15, 'All Failed'),
      distorted('Panorama · rotated', '0.16', 0, 'Failed or Unsupported'),
      distorted('Catadioptric · mirror', '0.18', 4, ['1.11', 69, 'PRaDA']),
    ],
  },
  {
    id: 'ablation', tab: 'Feedback Ablation', title: 'What Changes Without Correspondence Feedback?',
    caption: 'Bars show the change in mean angular error when progressive retracking (PR) or iterative track admission (ITA) is removed. Left of zero means the variant improved; right of zero means it worsened. Full gives the complete method’s error on sequences all three variants calibrated successfully.',
    axis: 'Change in Mean Angular Error', ticks: [-.2, 0, .2, .4, .6], series: ['No PR', 'No ITA'],
    rows: [
      feedback('Pinhole · radial', '0.10', '+0.04', '+0.04'),
      feedback('Pinhole · tangential', '0.10', '0.00', '+0.04'),
      feedback('Pinhole · combined', '0.16', '-0.01', '0.00'),
      feedback('Fisheye · radial', '0.17', '+0.05', '-0.05'),
      feedback('Fisheye · tangential', '0.22', '+0.19', '+0.01'),
      feedback('Fisheye · combined', '0.15', '+0.02', '0.00'),
      feedback('Fisheye · multimodal', '1.29', '+0.57', '+0.11'),
      feedback('Fisheye · shear', '0.24', '+0.44', '+0.31'),
      feedback('Panorama · rotated', '0.14', '+0.25', '+0.03'),
      feedback('Catadioptric · mirror', '0.18', '+0.51', '+0.01'),
    ],
  },
  {
    id: 'motion', tab: 'Camera Motion', title: 'How Much Does the Camera’s Path Matter?',
    caption: 'With exact tracks, single-axis rotation recovered none of nine calibrations; the recorded path recovered eight. Mean and 90th-percentile errors average all returned maps. Recovery counts attempts below 5° mean error, including a missing map as a failure.',
    axis: 'Angular Error', ticks: [0, 10, 20, 30, 40], series: ['Mean', '90th Percentile'],
    rows: [
      motion('Single-axis pure rotation', '23.781', '36.323', '0.0'),
      motion('Multi-axis pure rotation', '12.790', '19.239', '66.7'),
      motion('Translation only', '9.949', '15.384', '22.2'),
      motion('Low parallax', '5.929', '9.940', '88.9'),
      motion('Multi-axis rotation + translation', '3.464', '5.103', '88.9'),
      motion('Rotation + translation at 1% amplitude', '3.124', '5.173', '66.7'),
      motion('Recorded TartanAir V2 path', '0.894', '1.856', '88.9'),
    ],
  },
];
