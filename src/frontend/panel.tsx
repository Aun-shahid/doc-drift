import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { call, errorMessage } from './shared';

interface ChangeDrift {
  change: { title: string; url?: string };
  pages: Array<{ pageId: string; title: string; url: string; findings: number; open: number }>;
  updatedAt: string;
}

const App = () => {
  const [changes, setChanges] = useState<ChangeDrift[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    call<ChangeDrift[]>('getIssueDrift')
      .then(setChanges)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!changes) return <Spinner label="Loading doc drift" />;
  if (!changes.length) {
    return <Text>No doc drift recorded. When code for this issue merges, Doc Drift lists the Confluence pages it made out of date here.</Text>;
  }

  return (
    <Stack space="space.200">
      {changes.map((c) => {
        const open = c.pages.reduce((n, p) => n + p.open, 0);
        return (
          <Stack key={`${c.change.url ?? c.change.title}`} space="space.100">
            <Inline space="space.100" alignBlock="center">
              <Lozenge appearance={open ? 'removed' : 'success'}>{open ? `${open} to fix` : 'all fixed'}</Lozenge>
              {c.change.url ? (
                <Link href={c.change.url} openNewTab>
                  {c.change.title}
                </Link>
              ) : (
                <Text>{c.change.title}</Text>
              )}
            </Inline>
            {c.pages.map((p) => (
              <Inline key={p.pageId} space="space.100" alignBlock="center">
                <Link href={p.url} openNewTab>
                  {p.title}
                </Link>
                <Text>{p.open ? `${p.open} stale statement(s)` : 'up to date'}</Text>
              </Inline>
            ))}
          </Stack>
        );
      })}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
