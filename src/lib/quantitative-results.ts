// The plotted number and its label share one source. Keep the reported precision.
type Mark = { number: number | null; label: string; method?: string; failurePercent?: number };
type Row = { name: string; attempts: number; fullMeanDegrees?: number; recoveredCount?: number; returnedMaps?: number; note?: string; marks: [Mark, Mark] };
type Result = {
  id: string; tab: string; title: string; caption: string; axis: string;
  source: string; denominator: string; series: [string, string]; ticks: number[]; log?: boolean; rows: Row[];
};

function degrees(value: string, note = ''): Mark {
  return {number: Number(value), label: value.replace('-', '−') + '°' + note};
}
function standard(name: string, attempts: number, ours: string, baseline: string, method: string): Row {
  return {name, attempts, marks: [{...degrees(ours), method: 'RayCal'}, {...degrees(baseline, ' · ' + method), method}]};
}
function distorted(name: string, attempts: number, ours: string, fail: number, baseline: [string, number, string] | string): Row {
  const mark = typeof baseline === 'string' ? {number: null, label: baseline}
    : {...degrees(baseline[0], ' · ' + baseline[1] + '% Fail · ' + baseline[2]), method: baseline[2], failurePercent: baseline[1]};
  return {name, attempts, marks: [{...degrees(ours, ' · ' + fail + '% Fail'), method: 'RayCal', failurePercent: fail}, mark]};
}
function feedback(name: string, full: string, noRetracking: string, noITA: string): Row {
  return {name, attempts: 54, fullMeanDegrees: Number(full), note: 'Full: ' + full + '°', marks: [degrees(noRetracking), degrees(noITA)]};
}
function motion(name: string, mean: string, p90: string, recoveredCount: number, returnedMaps = 9): Row {
  return {name, attempts: 9, recoveredCount, returnedMaps, note: (recoveredCount / 9 * 100).toFixed(1) + '% Recovered', marks: [degrees(mean), degrees(p90)]};
}

export const quantitativeResults: Result[] = [
  {
    source: 'Main paper, Table 2',
    denominator: 'Each method’s error averages its returned maps equally, including inaccurate ones. The nine dataset–camera groups comprise 234 sequence–camera pairs. Comparators have the lowest reported mean error among eight baselines for that row.',
    id: 'standard', tab: 'Standard Cameras', title: 'Calibration on Real and Synthetic Video.',
    caption: 'Each pair compares RayCal with the baseline that had the lowest mean angular error for that camera. On the TartanAir V2 ERP camera, the error drops from 38.9° to 0.23°.',
    axis: 'Mean Angular Error · Log Scale', log: true, ticks: [.01, .1, 1, 10, 100], series: ['RayCal', 'Best Baseline'],
    rows: [
      standard('EuRoC · pinhole', 22, '0.13', '0.09', 'DroidCalib'),
      standard('TUM-VI · fisheye', 32, '0.11', '0.48', 'DroidCalib'),
      standard('KITTI-360 · pinhole', 18, '0.59', '2.92', 'COLMAP'),
      standard('TartanAir V2 · pinhole', 44, '0.11', '0.10', 'DroidCalib'),
      standard('TartanAir V2 · fisheye', 44, '0.19', '0.36', 'DroidCalib'),
      standard('TartanAir V2 · panorama', 44, '0.23', '38.9', 'UniK3D'),
      standard('Replica · pinhole', 10, '0.04', '0.02', 'COLMAP'),
      standard('Replica · fisheye', 10, '0.02', '0.15', 'PRaDA'),
      standard('Replica · panorama', 10, '0.07', '12.9', 'UniK3D'),
    ],
  },
  {
    source: 'Main paper, Table 3',
    denominator: 'For each method, errors average only its own successful calibrations (sequence mean below 5°). Failure percentages include inaccurate and missing maps over all attempts. Each camera uses 44 TartanAir V2 trajectories and 10 Replica scenes. Radial, tangential and combined rows pool two severity levels (108 attempts each); other rows have 54. Comparators are selected from four baselines.',
    id: 'distortion', tab: 'Distorted Cameras', title: 'Calibration Under Strong Distortion.',
    caption: 'Bars show mean angular error on successful calibrations; failure rates count all attempts. No baseline succeeded on either the sheared fisheye or the rotated ERP camera.',
    axis: 'Mean Angular Error · Log Scale', log: true, ticks: [.01, .1, 1, 10], series: ['RayCal', 'Best Baseline'],
    rows: [
      distorted('Pinhole · radial', 108, '0.12', 1, ['0.23', 2, 'COLMAP']),
      distorted('Pinhole · tangential', 108, '0.12', 0, ['0.22', 2, 'COLMAP']),
      distorted('Pinhole · combined', 108, '0.15', 0, ['0.20', 2, 'COLMAP']),
      distorted('Fisheye · radial', 108, '0.23', 0, ['0.30', 0, 'DroidCalib']),
      distorted('Fisheye · tangential', 108, '0.24', 0, ['2.70', 47, 'DroidCalib']),
      distorted('Fisheye · combined', 108, '0.17', 1, ['1.35', 0, 'DroidCalib']),
      distorted('Fisheye · multimodal', 54, '1.31', 11, ['3.74', 93, 'PRaDA']),
      distorted('Fisheye · shear', 54, '0.33', 15, 'All Failed'),
      distorted('Panorama · rotated', 54, '0.16', 0, 'Failed or Unsupported'),
      distorted('Catadioptric · mirror', 54, '0.18', 4, ['1.11', 69, 'PRaDA']),
    ],
  },
  {
    source: 'Main paper, Table 5',
    denominator: 'Each camera has 54 attempts (44 TartanAir V2 trajectories and 10 Replica scenes). Brown-distortion rows use only the high severity. Errors average the common subset on which all three variants returned a map with mean below 5°. Deltas are the variant mean minus the full-method mean.',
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
    source: 'Supplement, Calibration Under Different Camera Motions',
    denominator: 'Exact tracks on one TartanAir V2 trajectory (CarWelding/easy/P000); three camera types × three seeds give nine attempts per motion. Mean and P90 average all returned maps, including inaccurate ones. Recovery is the number with mean below 5° divided by all nine attempts.',
    id: 'motion', tab: 'Camera Motion', title: 'How Much Does the Camera’s Path Matter?',
    caption: 'With exact tracks, single-axis rotation recovered none of nine calibrations; the recorded path recovered eight. Mean and 90th-percentile errors average all returned maps. Recovery counts attempts below 5° mean error, including a missing map as a failure.',
    axis: 'Angular Error', ticks: [0, 10, 20, 30, 40], series: ['Mean', '90th Percentile'],
    rows: [
      motion('Single-axis pure rotation', '23.781', '36.323', 0, 6),
      motion('Multi-axis pure rotation', '12.790', '19.239', 6),
      motion('Translation only', '9.949', '15.384', 2),
      motion('Low parallax', '5.929', '9.940', 8),
      motion('Multi-axis rotation + translation', '3.464', '5.103', 8),
      motion('Rotation + translation at 1% amplitude', '3.124', '5.173', 6),
      motion('Recorded TartanAir V2 path', '0.894', '1.856', 8, 8),
    ],
  },
];

export function rowId(chart: string, name: string) {
  return 'result-' + chart + '-' + name.toLowerCase().replace('panorama','erp').replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
}

// Resolve headline evidence against the plotted rows, not a second set of numbers.
function comparison(chart: string, name: string, condition: string, denominator: string) {
  const group = quantitativeResults.find(group => group.id === chart)!;
  const row = group.rows.find(r => r.name === name)!;
  const [ours, comparator] = row.marks;
  return {
    chart, condition, rowId: rowId(chart, name), attemptsPerMethod: row.attempts,
    metric: 'Mean angular error', unit: 'degrees', source: group.source, denominator,
    raycalMeanDegrees: ours.number!, comparator: comparator.method!, comparatorMeanDegrees: comparator.number!,
    raycalFailurePercent: ours.failurePercent, comparatorFailurePercent: comparator.failurePercent,
  };
}
function ratio<T extends { comparatorMeanDegrees: number; raycalMeanDegrees: number }>(claim: T) {
  return { ...claim, errorRatio: Number((claim.comparatorMeanDegrees / claim.raycalMeanDegrees).toPrecision(2)),
    ratioDefinition: 'Comparator mean divided by RayCal mean, using the rounded published errors. Not a pooled result.' };
}
export const headlineEvidence = {
  replicaFisheye: ratio(comparison('standard', 'Replica · fisheye', 'Replica · 180° equisolid fisheye',
    'Both methods returned maps on all 10 Replica scenes. Their mean errors average the 10 maps equally. Comparator: lowest mean among eight baselines.')),
  tangentialFisheye: ratio(comparison('distortion', 'Fisheye · tangential', 'Tangentially distorted fisheye · low and high severity',
    'Two severity levels × (44 TartanAir V2 trajectories + 10 Replica scenes) = 108 attempts per method. The mean uses each method’s own successes (sequence mean below 5°), not a paired intersection. RayCal succeeded on 108/108 and DroidCalib on 57/108. Failure includes inaccurate and missing maps. Comparator: lowest mean among four baselines.')),
  replicaErp: comparison('standard', 'Replica · panorama', 'Replica · full 360° ERP',
    'Both methods returned maps on all 10 Replica scenes. Their mean errors average the 10 maps equally. Comparator: lowest available mean among eight baselines.'),
};
