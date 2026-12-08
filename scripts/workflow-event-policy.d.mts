export interface WorkflowEventPolicyFailure {
  file: string;
  message: string;
}

export const TRUST_WORKFLOW: string;

export function resolveProjectRoot(env?: Record<string, string | undefined>): string;

export function normalizeExpression(expression: string): string;

export function expressionFindings(expression: string, inputTypes?: Map<string, string>): string[];

export function checkPullRequestTargetScope(
  fileName: string,
  workflow: unknown,
  failures: WorkflowEventPolicyFailure[],
): void;

export function checkScriptExpressions(
  fileName: string,
  workflow: unknown,
  failures: WorkflowEventPolicyFailure[],
): void;

export function checkWorkflowSource(fileName: string, source: string): WorkflowEventPolicyFailure[];

export function checkAllWorkflowEvents(root?: string): WorkflowEventPolicyFailure[];

export function main(): void;
