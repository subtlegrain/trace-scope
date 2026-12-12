// The single internal representation every format is normalised into.
// The UI is built only against these types.

export type Format = 'openai' | 'anthropic' | 'claude-code';

export type Role = 'system' | 'user' | 'assistant' | 'tool_call' | 'tool_result';

export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheCreation: number;
}

export interface Step {
  /** Position in the trace (0-based). */
  index: number;
  role: Role;
  /** Short one-line label for the timeline row. */
  label: string;
  /** Full human-readable content of the step (text, args or result body). */
  text: string;
  /** Lower-cased haystack used by the full-text filter. */
  search: string;
  toolName?: string;
  toolCallId?: string;
  /** Parsed arguments for a tool call. */
  args?: unknown;
  /** Index of the paired tool_call / tool_result step. */
  pairIndex?: number;
  isError: boolean;
  /** Token count for this step: real when usage was attributed, else chars/4. */
  tokens: number;
  tokensEstimated: boolean;
  /**
   * Real prompt+completion size reported by `usage` at this step (the whole
   * context window the model saw), if known. Overrides the running estimate.
   */
  contextTokens?: number;
  /** Epoch ms, when the source had timestamps. */
  timestamp?: number;
  /** ms between the previous step and this one (latency to produce it). */
  durationMs?: number;
  /** Groups steps that came from the same source message. */
  messageKey: string;
  /** Original source object this step was derived from. */
  raw: unknown;
}

export interface Trace {
  name: string;
  format: Format;
  steps: Step[];
  warnings: string[];
  /** Number of malformed input lines/items skipped. */
  skipped: number;
  /** Sum of real usage fields (deduplicated per message), null if none present. */
  usage: Usage | null;
  hasTimestamps: boolean;
  model?: string;
}
