import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Inline, LoadingButton, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { call, errorMessage, FindingCard, type FindingView } from './shared';

interface View {
  title: string;
  open: Array<FindingView & { id: string }>;
  resolved: Array<FindingView & { id: string; status: string }>;
}

interface Result {
  applied: boolean;
  message: string;
}

const App = () => {
  const [view, setView] = useState<View>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>();

  const load = () =>
    call<View>('getPageDrift')
      .then(setView)
      .catch((e) => setError(errorMessage(e)));

  useEffect(() => {
    load();
  }, []);

  const act = async (fn: 'applyFix' | 'dismiss', findingId: string) => {
    setBusy(`${fn}:${findingId}`);
    try {
      const res = await call<Result>(fn, { findingId });
      setNotice({ ok: res.applied, text: res.applied && fn === 'applyFix' ? `${res.message}. Reload the page to see it.` : res.message });
      await load();
    } catch (e) {
      setNotice({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(undefined);
    }
  };

  if (error) return <SectionMessage appearance="error" title="Doc Drift could not load">{<Text>{error}</Text>}</SectionMessage>;
  if (!view) return <Spinner label="Checking this page" />;

  return (
    <Stack space="space.200">
      {notice && (
        <SectionMessage appearance={notice.ok ? 'success' : 'warning'}>
          <Text>{notice.text}</Text>
        </SectionMessage>
      )}
      {view.open.length === 0 ? (
        <SectionMessage appearance="success" title="No known drift">
          <Text>
            No recent code change contradicts this page.
            {view.resolved.length ? ` ${view.resolved.length} earlier finding(s) were fixed or dismissed.` : ''}
          </Text>
        </SectionMessage>
      ) : (
        <Stack space="space.150">
          <Heading size="small">
            {view.open.length === 1 ? '1 statement is out of date' : `${view.open.length} statements are out of date`}
          </Heading>
          {view.open.map((f) => (
            <FindingCard
              key={f.id}
              finding={f}
              actions={
                <Inline space="space.100" alignBlock="center">
                  <LoadingButton appearance="primary" isLoading={busy === `applyFix:${f.id}`} isDisabled={Boolean(busy)} onClick={() => act('applyFix', f.id)}>
                    Apply fix
                  </LoadingButton>
                  <Button appearance="subtle" isDisabled={Boolean(busy)} onClick={() => act('dismiss', f.id)}>
                    Dismiss
                  </Button>
                </Inline>
              }
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
