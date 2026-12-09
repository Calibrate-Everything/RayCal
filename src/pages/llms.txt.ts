import {pageURL, title, method, constraints} from '../lib/publication.js';
export function GET() {
  return new Response(`# ${title}

> ${method}

${constraints}

## Research
- [Project page](${pageURL}): paper title, authors, affiliations, and narrated overview.
- [Method](${pageURL}#method): progressive retracking, initial ray maps, and iterative track admission.
- [Quantitative results](${pageURL}#results): camera-specific calibration errors and failure rates.
- [Machine-readable results](${pageURL}results.json): conditions, units, baselines, and sources for the headline comparisons. Error ratios are case-specific, not an overall speedup or accuracy gain.
- [Qualitative results](${pageURL}#explorer): visual comparisons, ray geometry, and effective support.
- [Citation](${pageURL}#citation) · [BibTeX](${pageURL}citation.bib)
`, {headers:{'Content-Type':'text/plain; charset=utf-8'}});
}
