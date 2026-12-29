# Qualitative comparison gallery

Manuscript revision: 09795ee88b578c1f722b92a51843e0c9bd512723. Figure 4
reuses the validated six cases in ../qualitative and ../scientific.json.
Figures S1–S5 contain 10, 8, 12, 12 and 8 cases respectively, preserving
the paper’s row order, method identities and all outcomes.

Supplement rays, spheres, method-specific angular errors, and effective support
come from the 250 source panels in fig/source/supp-qual/panels.zip. The masks
use the paper compositor’s domain selection and letterboxing. WebP is lossless
for these scientific panels. The four-frame stacks come from the published
Blender renders (verified by SHA-256); only these illustrative inputs use
lossy WebP. Each asset has a low-bandwidth alternate. The support percentages
use numeric counts, not a color-to-number estimate. Figure selection and
all labels are native HTML; no JS or PDF viewer is required.

Regenerate/check from the project root:

    uv run --python 3.12 tools/build_qualitative_gallery.py ../CVPR-2027-Supplement-Review
    node tools/check_qualitative_gallery.mjs http://localhost:4321/RayCal/

The generator checks every Mean/P90 and coverage against the typeset figures
with pdftotext (Poppler). The self-hosted Geist Latin variable webfont comes
from @fontsource-variable/geist 5.2.8; see Geist-OFL.txt.
