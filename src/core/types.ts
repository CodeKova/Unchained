export type LintSeverity = 'error' | 'warning';

export type LintLayer = '1A' | '1B';

export interface LintViolation {
  rule: string;
  severity: LintSeverity;
  layer: LintLayer;
  file: string;
  line: number;
  column?: number;
  message: string;
}
