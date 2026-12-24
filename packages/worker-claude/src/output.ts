/** The final line of `--output-format stream-json`, only the fields we use. */
export interface CliResult {
  type: 'result';
  subtype?: string;
  is_error?: boolean;
  result?: string;
  structured_output?: unknown;
  errors?: string[];
}

interface StreamEvent {
  type: 'stream_event';
  parent_tool_use_id?: string | null;
  event?: { type?: string; delta?: { type?: string; text?: string } };
}

/** Reads output lines: passes text pieces on and keeps the final result. */
export function createOutputReader(onText?: (piece: string) => void) {
  let result: CliResult | undefined;
  return {
    line(line: string): void {
      let message: CliResult | StreamEvent;
      try {
        message = JSON.parse(line);
      } catch {
        return; // The CLI can print plain warnings between the JSON lines.
      }
      if (message?.type === 'result') result = message;
      if (message?.type === 'stream_event' && !message.parent_tool_use_id) {
        const delta = message.event?.delta;
        if (delta?.type === 'text_delta' && delta.text) onText?.(delta.text);
      }
    },
    result: () => result,
  };
}
