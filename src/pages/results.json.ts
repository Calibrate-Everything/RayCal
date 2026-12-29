import { quantitativeResults, headlineEvidence, rowId } from '../lib/quantitative-results';

export function GET() {
  const href = (id: string) => './#' + id;
  return Response.json({
    schemaVersion: 1,
    metric: 'Geodesic angular error in degrees after one proper whole-map rotation alignment. Missing rays in a returned map incur a 180° penalty. Groups average per-sequence statistics.',
    claims: Object.values(headlineEvidence).map(row => ({ ...row, href: href(row.rowId) })),
    charts: quantitativeResults.map(({ id, tab, caption, source, denominator, series, rows }) => ({
      id, title: tab, caption, source, denominator, series, href: href('quant-panel-' + id),
      rows: rows.map(row => ({ ...row, name: row.name.replace(/panorama/i, 'ERP'), id: rowId(id, row.name), href: href(rowId(id, row.name)) })),
    })),
  });
}
