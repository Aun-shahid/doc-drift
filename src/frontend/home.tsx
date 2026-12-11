import React, { useEffect, useRef, useState } from 'react';
import ForgeReconciler, {
  Button,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Label,
  Link,
  LoadingButton,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  Textfield,
  Toggle,
} from '@forge/react';
import { call, errorMessage, FindingCard, type FindingView } from './shared';

interface Overview {
  stale: Array<{ id: string; title: string; url: string; open: number }>;
  jobs: Array<{ id: string; title: string; url?: string; event: string; merged: boolean; status: string; findings?: number; createdAt: string }>;
}

interface JobView {
  status: 'queued' | 'running' | 'done' | 'error';
  progress?: string;
  error?: string;
  report?: { pagesChecked: number; terms: string[]; pages: Array<{ pageId: string; title: string; url: string; findings: FindingView[] }> };
}

const STATUS_LOZENGE: Record<string, 'inprogress' | 'success' | 'removed' | 'default'> = {
  queued: 'default',
  running: 'inprogress',
  done: 'success',
  error: 'removed',
};

function StaleDocs({ overview }: { overview: Overview }) {
  if (!overview.stale.length) {
    return <EmptyState header="No stale docs" description="When a merged change makes a page wrong, it shows up here." />;
  }
  return (
    <DynamicTable
      head={{ cells: [{ key: 'page', content: 'Page' }, { key: 'open', content: 'Stale statements' }] }}
      rows={overview.stale.map((p) => ({
        key: p.id,
        cells: [
          { key: 'page', content: <Link href={p.url}>{p.title}</Link> },
          { key: 'open', content: <Lozenge appearance="removed">{String(p.open)}</Lozenge> },
        ],
      }))}
    />
  );
}

function RecentChecks({ overview }: { overview: Overview }) {
  if (!overview.jobs.length) return <EmptyState header="No checks yet" description="Connect GitHub in the Doc Drift settings, or try the sample." />;
  return (
    <DynamicTable
      head={{
        cells: [
          { key: 'change', content: 'Change' },
          { key: 'type', content: 'Type' },
          { key: 'status', content: 'Status' },
          { key: 'found', content: 'Stale statements' },
        ],
      }}
      rows={overview.jobs.map((j) => ({
        key: j.id,
        cells: [
          { key: 'change', content: j.url ? <Link href={j.url} openNewTab>{j.title}</Link> : j.title },
          { key: 'type', content: j.merged ? 'Merged' : j.event === 'pull_request' ? 'Pull request' : 'Preview' },
          { key: 'status', content: <Lozenge appearance={STATUS_LOZENGE[j.status] ?? 'default'}>{j.status}</Lozenge> },
          { key: 'found', content: j.findings === undefined ? '' : String(j.findings) },
        ],
      }))}
    />
  );
}

function TryIt({ onDone }: { onDone: () => void }) {
  const [spaces, setSpaces] = useState<Array<{ key: string; name: string }>>([]);
  const [space, setSpace] = useState<string>();
  const [seedMsg, setSeedMsg] = useState<string>();
  const [seeding, setSeeding] = useState(false);
  const [merged, setMerged] = useState(true);
  const [diff, setDiff] = useState('');
  const [title, setTitle] = useState('');
  const [job, setJob] = useState<JobView>();
  const [error, setError] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    call<Array<{ key: string; name: string }>>('getSpaces').then(setSpaces).catch((e) => setError(errorMessage(e)));
    return () => clearTimeout(timer.current);
  }, []);

  const poll = (jobId: string) => {
    call<JobView>('getJob', { jobId })
      .then((j) => {
        setJob(j);
        if (j.status === 'queued' || j.status === 'running') timer.current = setTimeout(() => poll(jobId), 3000);
        else onDone();
      })
      .catch((e) => setError(errorMessage(e)));
  };

  const run = async (sample: boolean) => {
    setError(undefined);
    setJob({ status: 'queued' });
    try {
      const { jobId } = await call<{ jobId: string }>('runCheck', { sample, merged, diff, title });
      poll(jobId);
    } catch (e) {
      setJob(undefined);
      setError(errorMessage(e));
    }
  };

  const seed = async () => {
    if (!space) return;
    setSeeding(true);
    try {
      const r = await call<{ created: string[]; skipped: string[] }>('createDemoPages', { spaceKey: space });
      setSeedMsg(
        `${r.created.length ? `Created: ${r.created.join(', ')}.` : ''}${r.skipped.length ? ` Already there: ${r.skipped.join(', ')}.` : ''}`.trim(),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSeeding(false);
    }
  };

  const running = job?.status === 'queued' || job?.status === 'running';

  return (
    <Stack space="space.300">
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      <Stack space="space.100">
        <Heading size="small">1. Add sample docs</Heading>
        <Text>Creates three pages for a fictional payments service: an API guide, a runbook and a changelog.</Text>
        <Inline space="space.100" alignBlock="center">
          <Select
            placeholder="Choose a space"
            options={spaces.map((s) => ({ label: `${s.name} (${s.key})`, value: s.key }))}
            onChange={(o: { value: string } | null) => setSpace(o?.value)}
          />
          <LoadingButton isLoading={seeding} isDisabled={!space} onClick={seed}>
            Create sample pages
          </LoadingButton>
        </Inline>
        {seedMsg && <Text>{seedMsg}</Text>}
      </Stack>

      <Stack space="space.100">
        <Heading size="small">2. Run a change through Doc Drift</Heading>
        <Text>
          The sample change is PR #42 for the payments service. It renames an endpoint, switches amounts to cents, renames an
          environment variable, lowers the rate limit and renames a CLI flag.
        </Text>
        <Inline space="space.100" alignBlock="center">
          <Toggle id="merged" isChecked={merged} onChange={() => setMerged(!merged)} />
          <Label labelFor="merged">Treat as merged: flag the pages and comment on them</Label>
        </Inline>
        <Inline space="space.100">
          <LoadingButton appearance="primary" isLoading={running} onClick={() => run(true)}>
            Run the sample change
          </LoadingButton>
        </Inline>
        <Label labelFor="title">Or paste your own diff</Label>
        <Textfield id="title" placeholder="Change title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <TextArea id="diff" placeholder="Output of git diff" value={diff} onChange={(e) => setDiff(e.target.value)} />
        <Inline space="space.100">
          <Button isDisabled={running || !diff.trim()} onClick={() => run(false)}>
            Check my diff
          </Button>
        </Inline>
      </Stack>

      {job && <JobResult job={job} />}
    </Stack>
  );
}

function JobResult({ job }: { job: JobView }) {
  if (job.status === 'error') {
    return (
      <SectionMessage appearance="error" title="The check failed">
        <Text>{job.error ?? 'Unknown error'}</Text>
      </SectionMessage>
    );
  }
  if (job.status !== 'done' || !job.report) return <Spinner label={job.progress ?? 'Waiting to start'} />;

  const { report } = job;
  const total = report.pages.reduce((n, p) => n + p.findings.length, 0);
  return (
    <Stack space="space.200">
      <SectionMessage appearance={total ? 'warning' : 'success'} title={total ? `${total} statement(s) out of date` : 'Docs look current'}>
        <Text>
          Searched for {report.terms.slice(0, 8).join(', ') || 'nothing'}. Checked {report.pagesChecked} page(s).
        </Text>
      </SectionMessage>
      {report.pages.map((p) => (
        <Stack key={p.pageId} space="space.100">
          <Link href={p.url}>{p.title}</Link>
          {p.findings.map((f, i) => (
            <FindingCard key={i} finding={f} />
          ))}
        </Stack>
      ))}
    </Stack>
  );
}

const App = () => {
  const [overview, setOverview] = useState<Overview>();
  const [error, setError] = useState<string>();

  const load = () =>
    call<Overview>('getOverview')
      .then(setOverview)
      .catch((e) => setError(errorMessage(e)));

  useEffect(() => {
    load();
  }, []);

  return (
    <Stack space="space.300">
      <Stack space="space.050">
        <Heading size="large">Doc Drift</Heading>
        <Text>Every pull request is checked against your Confluence docs. When code ships, the pages it made wrong are flagged with a ready-made fix.</Text>
      </Stack>
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      <Tabs id="docdrift-tabs">
        <TabList>
          <Tab>Stale docs{overview?.stale.length ? ` (${overview.stale.length})` : ''}</Tab>
          <Tab>Recent checks</Tab>
          <Tab>Try it</Tab>
        </TabList>
        <TabPanel>{overview ? <StaleDocs overview={overview} /> : <Spinner />}</TabPanel>
        <TabPanel>{overview ? <RecentChecks overview={overview} /> : <Spinner />}</TabPanel>
        <TabPanel>
          <TryIt onDone={load} />
        </TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
