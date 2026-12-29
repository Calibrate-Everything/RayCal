import type { ArrivalSelectors } from '../lib/site/section-arrival';
import type { ThemeConfig } from '../lib/site/theme';

export const theme = {
  storageKey: 'raycal-color-scheme',
  defaultTheme: 'device',
  changeEvent: 'usf-theme-change', // Existing visual components listen for this event.
} satisfies ThemeConfig;

// These reading units belong to the project rather than the shell. New pages can
// opt in directly on their markup with data-arrival and data-arrival-lead.
export const arrivals = {
  units: [
    '#paper .cover', '.result-highlights > div', '#video .clip',
    '#demos .wrap > h2', '#wild .wrap > h2', '#method .wrap > h2',
    '.filmstrip', '.ray-framework', '#results .wrap > h2', '#results .quant',
    '#odometry .wrap > h2', '#odometry .vo',
    '#explorer .ex-heading', '#explorer .ex-filters', '#explorer .ex-browse',
    '#explorer .ex-summary', '#explorer .ex-panels > figure', '#citation .wrap', '.footer-inner',
  ].join(', '),
  heading: 'h2',
  lead: '.lede,.method-summary',
} satisfies ArrivalSelectors;
