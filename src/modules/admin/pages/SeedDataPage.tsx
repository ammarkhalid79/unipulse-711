import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Database,
  Info,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  DataTable,
  useToast,
  type DataTableColumn,
} from '../../../shared/ui';
import {
  deleteAllTestData,
  loadTestData,
  TEST_DATA_INVENTORY,
  type SeedCollectionResult,
  type SeedProgressState,
  type SeedRunSummary,
} from '../services/seedService';

export function SeedDataPage() {
  const { profile } = useAuth();
  const { success, warning, error: toastError } = useToast();

  const seedEnabled = import.meta.env.VITE_ENABLE_SEED === 'true';

  const [runningMode, setRunningMode] = useState<'seed' | 'delete' | null>(null);
  const [progress, setProgress] = useState<SeedProgressState | null>(null);
  const [summary, setSummary] = useState<SeedRunSummary | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const failedResults = useMemo(
    () => summary?.results.filter((r) => r.failed > 0 || Boolean(r.error)) ?? [],
    [summary]
  );

  if (!profile) return null;

  const isRunning = runningMode !== null;

  const handleLoadTestData = async () => {
    if (!seedEnabled || isRunning) return;
    setRunningMode('seed');
    setFatalError(null);
    setSummary(null);
    setProgress({
      mode: 'seed',
      stepKey: 'init',
      label: 'Preparing test dataset...',
      current: 0,
      total: 1,
      message: 'Preparing test dataset...',
    });

    try {
      const result = await loadTestData(profile, (next) => {
        setProgress(next);
      });
      setSummary(result);
      if (result.totalFailed === 0) {
        success(
          'Test data loaded',
          `Created or updated ${result.totalSucceeded} test documents across all collections.`
        );
      } else {
        warning(
          'Completed with Firestore errors',
          `${result.totalSucceeded} documents written, ${result.totalFailed} failed. Check the summary table for exact errors.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFatalError(msg);
      toastError('Failed to load test data', msg);
    } finally {
      setRunningMode(null);
    }
  };

  const handleDeleteTestData = async () => {
    if (!seedEnabled || isRunning) return;
    setConfirmDeleteOpen(false);
    setRunningMode('delete');
    setFatalError(null);
    setSummary(null);
    setProgress({
      mode: 'delete',
      stepKey: 'init',
      label: 'Scanning test documents...',
      current: 0,
      total: 1,
      message: 'Scanning documents marked with isTestData == true...',
    });

    try {
      const result = await deleteAllTestData(profile.uid, (next) => {
        setProgress(next);
      });
      setSummary(result);
      if (result.totalFailed === 0) {
        success(
          'Test data removed',
          `Deleted ${result.totalSucceeded} test documents. Real campus records remain intact.`
        );
      } else {
        warning(
          'Cleanup finished with errors',
          `Deleted ${result.totalSucceeded} test documents, ${result.totalFailed} failed.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFatalError(msg);
      toastError('Failed to delete test data', msg);
    } finally {
      setRunningMode(null);
    }
  };

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : 0;

  const summaryColumns: DataTableColumn<SeedCollectionResult>[] = [
    {
      key: 'collection',
      header: 'Collection',
      render: (row) => (
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{row.label}</p>
          <p className="font-mono text-xs text-slate-500">{row.collectionName}</p>
        </div>
      ),
    },
    {
      key: 'attempted',
      header: 'Attempted',
      align: 'right',
      render: (row) => (
        <span className="font-mono text-xs text-slate-600 tabular-nums">{row.attempted}</span>
      ),
    },
    {
      key: 'succeeded',
      header: summary?.mode === 'delete' ? 'Deleted' : 'Created',
      align: 'right',
      render: (row) => (
        <span className="font-mono text-sm font-semibold text-emerald-800 tabular-nums">
          {row.succeeded}
        </span>
      ),
    },
    {
      key: 'failed',
      header: 'Failed',
      align: 'right',
      render: (row) => (
        <span
          className={`font-mono text-xs font-semibold tabular-nums ${
            row.failed > 0 ? 'text-rose-700' : 'text-slate-400'
          }`}
        >
          {row.failed}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Result / Firestore Error',
      render: (row) =>
        row.error ? (
          <div className="flex items-start gap-2 text-rose-700 max-w-md">
            <XCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="text-xs font-mono break-words">{row.error}</span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="text-xs font-medium">
              {row.attempted === 0
                ? 'None found'
                : summary?.mode === 'delete'
                  ? 'Removed'
                  : 'Verified'}
            </span>
          </div>
        ),
    },
  ];

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 font-display flex items-center gap-2">
            <Database className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <span>Test Data Manager</span>
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Populate realistic campus societies, venues, student profiles, 11 events, registrations,
            polls, and announcements tagged with <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">isTestData: true</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            variant="danger"
            leftIcon={<Trash2 className="h-4 w-4" />}
            onClick={() => setConfirmDeleteOpen(true)}
            disabled={!seedEnabled || isRunning}
            isLoading={runningMode === 'delete'}
          >
            Delete all test data
          </Button>
          <Button
            variant="primary"
            leftIcon={<Database className="h-4 w-4" />}
            onClick={() => void handleLoadTestData()}
            disabled={!seedEnabled || isRunning}
            isLoading={runningMode === 'seed'}
          >
            Load test data
          </Button>
        </div>
      </div>

      {/* Disabled Notice when VITE_ENABLE_SEED !== 'true' */}
      {!seedEnabled && (
        <Card className="border-amber-200 bg-amber-50/70">
          <CardContent className="p-5 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-2 text-sm text-amber-950">
              <p className="font-semibold">
                Test data seeding is currently disabled (<code className="font-mono text-xs">VITE_ENABLE_SEED</code> is not set to <code className="font-mono text-xs">"true"</code>)
              </p>
              <p className="text-amber-900 leading-relaxed">
                To enable the <strong>Load test data</strong> and <strong>Delete all test data</strong>{' '}
                actions:
              </p>
              <ol className="list-decimal list-inside space-y-1 text-xs sm:text-sm text-amber-900">
                <li>
                  For local development, add <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">VITE_ENABLE_SEED="true"</code> to your <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">.env.local</code> or <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">.env</code> file and restart the dev server.
                </li>
                <li>
                  For deployed builds (e.g. Vercel / Firebase Hosting), set <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">VITE_ENABLE_SEED=true</code> in your project environment variables and redeploy.
                </li>
              </ol>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Dataset Specification & Quick Verification Links */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Included Test Dataset</CardTitle>
            <CardDescription>
              Every document uses a deterministic <code className="font-mono text-xs">test_*</code> ID and{' '}
              <code className="font-mono text-xs">isTestData: true</code> so re-loading updates cleanly and deletion never affects real records.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {TEST_DATA_INVENTORY.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50/60"
              >
                <span className="text-sm font-medium text-slate-700">{item.label}</span>
                <span className="font-mono text-xs font-semibold text-emerald-800 tabular-nums">
                  {item.countLabel}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Verify in Interface</CardTitle>
            <CardDescription>
              Inspect seeded records directly across campus views once loaded.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 pt-2">
            <Link
              to="/events"
              className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-emerald-700 transition-colors"
            >
              <span>Events & Calendar (11 events)</span>
              <ArrowUpRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </Link>
            <Link
              to="/venues"
              className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-emerald-700 transition-colors"
            >
              <span>Venues & Booked Slots (6 venues)</span>
              <ArrowUpRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </Link>
            <Link
              to="/polls"
              className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-emerald-700 transition-colors"
            >
              <span>Polls & Surveys (2 polls)</span>
              <ArrowUpRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </Link>
            <Link
              to="/events/test_event_02/registrations"
              className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-emerald-700 transition-colors"
            >
              <span>Registrants & Waitlist View</span>
              <ArrowUpRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </Link>
            <Link
              to="/events/test_event_01"
              className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-emerald-700 transition-colors"
            >
              <span>Event Announcements Panel</span>
              <ArrowUpRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Live Progress Display */}
      {progress && (
        <Card>
          <CardContent className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <Info
                  className={`h-4 w-4 shrink-0 ${
                    isRunning ? 'text-emerald-700 animate-pulse' : 'text-slate-500'
                  }`}
                  aria-hidden="true"
                />
                <p className="text-sm font-semibold text-slate-900 truncate" aria-live="polite">
                  {isRunning
                    ? progress.message
                    : summary
                      ? summary.mode === 'delete'
                        ? `Cleanup finished: ${summary.totalSucceeded} document(s) deleted.`
                        : `Seed run finished: ${summary.totalSucceeded} document(s) created or updated.`
                      : progress.message}
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums shrink-0">
                {isRunning
                  ? progress.total > 0
                    ? `${progress.current}/${progress.total}`
                    : '...'
                  : '100%'}
              </span>
            </div>

            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  progress.mode === 'delete' ? 'bg-rose-600' : 'bg-emerald-600'
                }`}
                style={{ width: `${isRunning ? progressPct : 100}%` }}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Unhandled Fatal Error */}
      {fatalError && (
        <Card className="border-rose-200 bg-rose-50/70">
          <CardContent className="p-5 flex items-start gap-3">
            <XCircle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-semibold text-rose-900">Operation interrupted</p>
              <p className="text-xs font-mono text-rose-800 break-words">{fatalError}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Consolidated Per-Collection Firestore Errors */}
      {failedResults.length > 0 && (
        <Card className="border-rose-200 bg-rose-50/70">
          <CardHeader>
            <CardTitle className="text-rose-900 flex items-center gap-2 text-base">
              <XCircle className="h-4 w-4 text-rose-700" aria-hidden="true" />
              <span>Firestore Write Errors ({failedResults.length} collection(s))</span>
            </CardTitle>
            <CardDescription className="text-rose-800">
              Exact error messages returned by Firestore while remaining collections continued processing.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 pt-0">
            {failedResults.map((item) => (
              <div
                key={item.key}
                className="rounded-lg border border-rose-200 bg-white px-3.5 py-2.5 text-xs"
              >
                <p className="font-semibold text-slate-900">
                  {item.label}{' '}
                  <span className="font-mono font-normal text-slate-500">
                    ({item.collectionName})
                  </span>
                </p>
                <p className="mt-1 font-mono text-rose-700 break-words">
                  {item.error ?? `${item.failed} write(s) failed`}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Final Per-Collection Summary Table */}
      {summary && (
        <Card>
          <CardHeader className="flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle>
                {summary.mode === 'delete'
                  ? 'Test Data Removal Summary'
                  : 'Test Data Creation Summary'}
              </CardTitle>
              <CardDescription>
                Completed in{' '}
                <span className="font-mono tabular-nums">
                  {((summary.finishedAtMs - summary.startedAtMs) / 1000).toFixed(2)}s
                </span>{' '}
                · {summary.totalSucceeded} succeeded · {summary.totalFailed} failed
              </CardDescription>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
              <span className="text-emerald-800 font-semibold">
                {summary.mode === 'delete' ? 'Deleted' : 'Created'}: {summary.totalSucceeded}
              </span>
              <span className={summary.totalFailed > 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'}>
                Errors: {summary.totalFailed}
              </span>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              columns={summaryColumns}
              data={summary.results}
              rowKey={(row) => row.key}
            />
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        isOpen={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleDeleteTestData()}
        title="Delete all test data?"
        description="This will permanently delete only documents flagged with isTestData == true across societies, venues, test student profiles, events, venue slots, registrations, waitlist entries, polls, poll votes, and announcements. Real campus records will not be touched."
        confirmLabel="Delete test data"
        variant="danger"
        isLoading={runningMode === 'delete'}
      />
    </div>
  );
}
