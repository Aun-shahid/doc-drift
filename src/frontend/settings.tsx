import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  CodeBlock,
  Heading,
  Inline,
  Label,
  LoadingButton,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  Textfield,
  Toggle,
} from '@forge/react';
import { call, errorMessage } from './shared';

/** Where the GitHub Action is published. */
const ACTION_REF = 'Aun-shahid/doc-drift/github-action@main';

interface Settings {
  spaceKeys: string[];
  minConfidence: number;
  maxPages: number;
  model: string;
  commentOnPages: boolean;
  commentOnJira: boolean;
}

interface Setup {
  url: string;
  secret: string;
  settings: Settings;
}

const MODELS = [
  { label: 'Claude Sonnet 5.5 (recommended)', value: 'claude-sonnet-5-5' },
  { label: 'Claude Haiku 5.5 (faster, cheaper)', value: 'claude-haiku-5-5' },
  { label: 'Claude Opus 5.5 (most careful)', value: 'claude-opus-5-5' },
];
const CONFIDENCE = [0.5, 0.6, 0.7, 0.8, 0.9].map((v) => ({ label: `${Math.round(v * 100)}%`, value: v }));
const MAX_PAGES = [4, 8, 12, 20].map((v) => ({ label: String(v), value: v }));

const workflow = `name: Doc Drift
on:
  pull_request:
    types: [opened, synchronize, reopened]
  push:
    branches: [main]
permissions:
  contents: read
  issues: write
  pull-requests: write
jobs:
  doc-drift:
    runs-on: ubuntu-latest
    steps:
      - uses: ${ACTION_REF}
        with:
          url: \${{ secrets.DOC_DRIFT_URL }}
          secret: \${{ secrets.DOC_DRIFT_SECRET }}
          # fail-on-drift: "true"   # block merging while docs are stale
`;

const App = () => {
  const [setup, setSetup] = useState<Setup>();
  const [form, setForm] = useState<Settings>();
  const [spacesText, setSpacesText] = useState('');
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    call<Setup>('getSetup')
      .then((s) => {
        setSetup(s);
        setForm(s.settings);
        setSpacesText(s.settings.spaceKeys.join(', '));
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!setup || !form) return <Spinner label="Loading settings" />;

  const update = (patch: Partial<Settings>) => {
    setSaved(false);
    setForm({ ...form, ...patch });
  };

  const save = async () => {
    setSaving(true);
    try {
      const next = await call<Settings>('saveSettings', { ...form, spaceKeys: spacesText.split(',') });
      setForm(next);
      setSpacesText(next.spaceKeys.join(', '));
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const rotate = async () => {
    const { secret } = await call<{ secret: string }>('rotateSecret');
    setSetup({ ...setup, secret });
  };

  return (
    <Stack space="space.400">
      <Stack space="space.150">
        <Heading size="medium">Connect GitHub</Heading>
        <Text>1. In your repository, add two secrets under Settings, Secrets and variables, Actions:</Text>
        <Label labelFor="url">DOC_DRIFT_URL</Label>
        <CodeBlock text={setup.url} language="text" />
        <Label labelFor="secret">DOC_DRIFT_SECRET</Label>
        <CodeBlock text={setup.secret} language="text" />
        <Inline>
          <Button appearance="warning" onClick={rotate}>
            Generate a new secret
          </Button>
        </Inline>
        <Text>2. Add this workflow as .github/workflows/doc-drift.yml:</Text>
        <CodeBlock text={workflow} language="yaml" />
        <Text>
          Pull requests get a comment listing docs that the change would make wrong. When code lands on main, the pages are
          flagged, commented, and linked from the Jira issue named in the PR title or branch.
        </Text>
      </Stack>

      <Stack space="space.150">
        <Heading size="medium">Checking</Heading>
        <Label labelFor="spaces">Only search these spaces (comma-separated keys, empty for all)</Label>
        <Textfield id="spaces" value={spacesText} placeholder="ENG, PAY" onChange={(e) => { setSaved(false); setSpacesText(e.target.value); }} />
        <Label labelFor="model">Model</Label>
        <Select
          id="model"
          options={MODELS}
          value={MODELS.find((m) => m.value === form.model)}
          onChange={(o: { value: string } | null) => o && update({ model: o.value })}
        />
        <Label labelFor="confidence">Only report findings with confidence of at least</Label>
        <Select
          id="confidence"
          options={CONFIDENCE}
          value={CONFIDENCE.find((c) => c.value === form.minConfidence)}
          onChange={(o: { value: number } | null) => o && update({ minConfidence: o.value })}
        />
        <Label labelFor="maxPages">Pages to check per change</Label>
        <Select
          id="maxPages"
          options={MAX_PAGES}
          value={MAX_PAGES.find((c) => c.value === form.maxPages)}
          onChange={(o: { value: number } | null) => o && update({ maxPages: o.value })}
        />
        <Inline space="space.100" alignBlock="center">
          <Toggle id="commentOnPages" isChecked={form.commentOnPages} onChange={() => update({ commentOnPages: !form.commentOnPages })} />
          <Label labelFor="commentOnPages">Comment on pages when merged code makes them stale</Label>
        </Inline>
        <Inline space="space.100" alignBlock="center">
          <Toggle id="commentOnJira" isChecked={form.commentOnJira} onChange={() => update({ commentOnJira: !form.commentOnJira })} />
          <Label labelFor="commentOnJira">Comment on the linked Jira issue</Label>
        </Inline>
        <Inline space="space.100" alignBlock="center">
          <LoadingButton appearance="primary" isLoading={saving} onClick={save}>
            Save
          </LoadingButton>
          {saved && <Text>Saved.</Text>}
        </Inline>
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
