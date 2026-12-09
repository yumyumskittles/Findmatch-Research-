import { useCallback, useEffect, useState } from 'react';
import type {
  FoundItem,
  MatchConfig,
  PageId,
  RankedCandidate,
  SearchExecutionResult,
} from './types';
import { getAllFoundItems, saveFoundItem, saveVerificationEvent } from './lib/db';
import { storageModeLabel } from './lib/firebase';
import { loadSampleFoundItems } from './lib/sampleData';
import { Navbar } from './components/Navbar';
import { SearchPage } from './components/SearchPage';
import { RegisterPage } from './components/RegisterPage';
import { ResultsView } from './components/ResultsView';
import { EvaluationPage } from './components/EvaluationPage';
import { AboutPage } from './components/AboutPage';

// Image and description are combined: 60% photo, 40% description.
const ALPHA = 0.6;

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('search');
  const [matchConfig, setMatchConfig] = useState<MatchConfig>('combined');
  const [items, setItems] = useState<FoundItem[]>([]);
  const [latestResult, setLatestResult] = useState<SearchExecutionResult | null>(null);
  const [sampleLoadingText, setSampleLoadingText] = useState<string | null>(null);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refreshItems = useCallback(async () => {
    const loaded = await getAllFoundItems();
    setItems(loaded);
  }, []);

  useEffect(() => {
    refreshItems().catch((err) => {
      setSampleError(
        err instanceof Error
          ? `Could not load items from ${storageModeLabel}: ${err.message}`
          : `Could not load items from ${storageModeLabel}.`,
      );
    });
  }, [refreshItems]);

  const logDecision = (
    candidate: RankedCandidate,
    decision: 'confirmed' | 'rejected' | 'undo',
  ) => {
    if (!latestResult) return;
    saveVerificationEvent({
      id: `VER-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      itemId: candidate.itemId,
      decision,
      rank: candidate.rank,
      finalScore: candidate.finalScore,
      config: latestResult.logEntry.config,
      searchLogId: latestResult.logEntry.id,
    }).catch(() => {
      // The decision itself already happened on screen; a failed log is not fatal.
    });
  };

  const handleRequestVerification = async (item: FoundItem, candidate: RankedCandidate) => {
    const updated: FoundItem = {
      ...item,
      verificationStatus: 'pending_verification',
      verificationRequestedAt: new Date().toISOString(),
    };
    await saveFoundItem(updated);
    logDecision(candidate, 'confirmed');
    await refreshItems();

    setLatestResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        rankedCandidates: prev.rankedCandidates.map((c) =>
          c.itemId === item.id ? { ...c, item: updated } : c,
        ),
      };
    });
  };

  const handleLoadSampleData = async () => {
    if (sampleLoadingText) return;
    setSampleError(null);
    setNotice(null);
    setSampleLoadingText('Loading sample items (first run downloads the AI models)...');
    try {
      const current = await getAllFoundItems();
      const { created, skipped } = await loadSampleFoundItems(current, (_cur, _tot, label) => {
        setSampleLoadingText(label);
      });
      await refreshItems();
      if (created.length === 0 && skipped > 0) {
        setNotice('Sample items are already in the database.');
      } else {
        setNotice(`Added ${created.length} sample item(s).`);
      }
    } catch (err: unknown) {
      setSampleError(
        err instanceof Error ? err.message : 'Failed to load sample dataset.',
      );
    } finally {
      setSampleLoadingText(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#9DB4D8] py-4 px-3 sm:py-8 sm:px-6 md:py-12 md:px-10">
      <div
        className="mx-auto max-w-[1400px] rounded-[40px] p-6 min-[900px]:p-16 shadow-[0_30px_60px_rgba(60,70,120,0.25)]"
        style={{
          background: 'linear-gradient(155deg, #F3EEFB 0%, #ECE6F8 100%)',
        }}
      >
        <Navbar
          activePage={activePage}
          onNavigate={setActivePage}
          itemCount={items.length}
          resultsCount={latestResult?.rankedCandidates.length ?? 0}
          storageLabel={storageModeLabel}
        />

        {sampleError && (
          <div
            role="alert"
            className="mb-6 rounded-[18px] bg-[#FEF2F2] border border-[#E53935]/30 px-4 py-3 text-sm text-[#B91C1C]"
          >
            {sampleError}
          </div>
        )}

        {notice && !sampleError && (
          <div
            role="status"
            className="mb-6 rounded-[18px] bg-[#2EC4B6]/12 border border-[#2EC4B6]/30 px-4 py-3 text-sm text-[#0F766E] flex items-center justify-between gap-3"
          >
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        <main>
          {activePage === 'search' && (
            <SearchPage
              items={items}
              matchConfig={matchConfig}
              onMatchConfigChange={setMatchConfig}
              alpha={ALPHA}
              latestResult={latestResult}
              onSearchCompleted={setLatestResult}
              onLogRecorded={async () => {}}
              onRequestVerification={handleRequestVerification}
              onDecisionLogged={logDecision}
              onLoadSampleData={handleLoadSampleData}
              sampleLoadingText={sampleLoadingText}
            />
          )}

          {activePage === 'register' && (
            <RegisterPage
              items={items}
              onItemsChanged={refreshItems}
              onLoadSampleData={handleLoadSampleData}
              sampleLoadingText={sampleLoadingText}
            />
          )}

          {activePage === 'results' && (
            <ResultsView
              key={latestResult?.logEntry.id ?? 'none'}
              searchResult={latestResult}
              onRequestVerification={handleRequestVerification}
              onDecisionLogged={logDecision}
              onGoToSearch={() => setActivePage('search')}
            />
          )}

          {activePage === 'evaluation' && <EvaluationPage items={items} alpha={ALPHA} />}

          {activePage === 'about' && <AboutPage storageLabel={storageModeLabel} />}
        </main>
      </div>
    </div>
  );
}
