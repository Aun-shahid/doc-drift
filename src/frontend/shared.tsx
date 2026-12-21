import React from 'react';
import { Box, Link, Lozenge, Stack, Text, xcss } from '@forge/react';
import { invoke } from '@forge/bridge';

/** Calls a resolver. The bridge only wraps results in {body, metadata} when metadata is requested, which we never do. */
export async function call<T>(key: string, payload?: Record<string, unknown>): Promise<T> {
  return (await invoke<T>(key, payload)) as T;
}

export interface FindingView {
  id?: string;
  quote: string;
  suggestion: string;
  problem: string;
  confidence?: number;
  change?: { title: string; url?: string };
}

export const cardStyle = xcss({
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'border.radius',
  padding: 'space.150',
});

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** One stale statement: what the page says, what it should say, and why. */
export function FindingCard({ finding, actions }: { finding: FindingView; actions?: React.ReactNode }) {
  return (
    <Box xcss={cardStyle}>
      <Stack space="space.100">
        <Stack space="space.050">
          <Box>
            <Lozenge appearance="removed">Now says</Lozenge>
          </Box>
          <Text>{finding.quote}</Text>
        </Stack>
        <Stack space="space.050">
          <Box>
            <Lozenge appearance="success">Should say</Lozenge>
          </Box>
          <Text>{finding.suggestion}</Text>
        </Stack>
        <Text>
          {finding.problem}
          {finding.change ? ' From ' : ''}
          {finding.change?.url ? (
            <Link href={finding.change.url} openNewTab>
              {finding.change.title}
            </Link>
          ) : (
            finding.change?.title
          )}
        </Text>
        {actions}
      </Stack>
    </Box>
  );
}
