import type { RuleViolation } from '../types/plc';
import type { ProgramValidationSummary } from './siemensRules';
import { Language, translateRuleViolation } from '../i18n/translations';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(num: number): string {
  return String(num).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

/**
 * Returns every Siemens-rule violation that blocks RUN (both errors and warnings,
 * including W_TC_Q). Pure informational notes (severity === 'info') do not block RUN.
 */
export function getRunBlockingIssues(summary: ProgramValidationSummary): RuleViolation[] {
  return summary.violations.filter(
    (v) => v.severity === 'error' || v.severity === 'warning'
  );
}

export interface RunGateDecision {
  canRun: boolean;
  issues: RuleViolation[];
  errorCount: number;
  warningCount: number;
  firstProblemNetworkId: string | null;
  firstProblemNodeId: string | null;
}

/**
 * Pure RUN gating decision shared by editor RUN/Step controls and auto-stop logic.
 */
export function evaluateRunGate(summary: ProgramValidationSummary): RunGateDecision {
  const issues = getRunBlockingIssues(summary);
  let errorCount = 0;
  let warningCount = 0;
  for (const issue of issues) {
    if (issue.severity === 'error') errorCount += 1;
    else if (issue.severity === 'warning') warningCount += 1;
  }
  const first = issues[0] ?? null;
  return {
    canRun: issues.length === 0,
    issues,
    errorCount,
    warningCount,
    firstProblemNetworkId: first?.networkId ?? null,
    firstProblemNodeId: first?.nodeId ?? null,
  };
}

export interface FormattedBlockingIssue {
  id: string;
  networkId: string;
  networkIndex: number;
  nodeId?: string;
  ruleCode: string;
  severity: 'error' | 'warning';
  networkLabel: string;
  title: string;
  message: string;
  sourceRef: string;
  /** Concise single-line label, e.g. "Network 4: Timer/counter Q output unconnected" */
  headline: string;
}

export function formatBlockingIssue(
  v: RuleViolation,
  lang: Language
): FormattedBlockingIssue {
  const tr = translateRuleViolation(v, lang);
  const netNum = v.networkIndex + 1;
  const networkLabel =
    lang === 'fa' ? `شبکه ${toPersianDigits(netNum)}` : `Network ${netNum}`;
  return {
    id: v.id,
    networkId: v.networkId,
    networkIndex: v.networkIndex,
    nodeId: v.nodeId,
    ruleCode: v.ruleCode,
    severity: v.severity === 'error' ? 'error' : 'warning',
    networkLabel,
    title: tr.title,
    message: tr.message,
    sourceRef: tr.sourceRef,
    headline: `${networkLabel}: ${tr.title}`,
  };
}
