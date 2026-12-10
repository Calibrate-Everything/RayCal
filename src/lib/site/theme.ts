export type Theme = 'device' | 'light' | 'dark';

export interface ThemeConfig {
  storageKey: string;
  defaultTheme?: Theme;
  changeEvent?: string;
}
