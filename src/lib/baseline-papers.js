// Paper identities from tab/baselines-transposed.tex and main.bib in the manuscript.
export const baselinePapers = new Map([
  ['COLMAP', 'https://openaccess.thecvf.com/content_cvpr_2016/html/Schonberger_Structure-From-Motion_Revisited_CVPR_2016_paper.html'],
  ['GenSfM', 'https://openaccess.thecvf.com/content/CVPR2025/html/Wang_Structure-from-Motion_with_a_Non-Parametric_Camera_Model_CVPR_2025_paper.html'],
  ['DroidCalib', 'https://openaccess.thecvf.com/content/ICCV2023/html/Hagemann_Deep_Geometry-Aware_Camera_Self-Calibration_from_Video_ICCV_2023_paper.html'],
  ['PRaDA', 'https://openaccess.thecvf.com/content/CVPR2025/html/Sinitsyn_PRaDA_Projective_Radial_Distortion_Averaging_CVPR_2025_paper.html'],
  ['GeoCalib', 'https://www.ecva.net/papers/eccv_2024/papers_ECCV/html/5636_ECCV_2024_paper.php'],
  ['WildCamera', 'https://proceedings.neurips.cc/paper_files/paper/2023/hash/8db9279f593652ee9bb2223b4a2c43fa-Abstract-Conference.html'],
  ['AnyCalib', 'https://openaccess.thecvf.com/content/ICCV2025/html/Tirado-Garin_AnyCalib_On-Manifold_Learning_for_Model-Agnostic_Single-View_Camera_Calibration_ICCV_2025_paper.html'],
  ['UniK3D', 'https://openaccess.thecvf.com/content/CVPR2025/html/Piccinelli_UniK3D_Universal_Camera_Monocular_3D_Estimation_CVPR_2025_paper.html'],
]);

const names = new RegExp('\\b(' + [...baselinePapers.keys()].join('|') + ')\\b', 'g');
export const baselineParts = value => String(value).split(names);

// Use native nodes so an unknown archive label remains literal text, not HTML.
export function setBaselineText(el, value) {
  el.replaceChildren(...baselineParts(value).map(part => {
    if (!baselinePapers.has(part)) return part;
    const link = document.createElement('a');
    link.className = 'baseline-paper';
    link.href = baselinePapers.get(part);
    link.textContent = part;
    return link;
  }));
}
