import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  FoundItem,
  MatchConfig,
  PageId,
  RankedCandidate,
  SearchExecutionResult,
} from './types';
import { getAllFoundItems, saveFoundItem, saveVerificationEvent } from './lib/db';
import { storageModeLabel } from './lib/firebase';
import { signOut, watchSession, type SessionUser } from './lib/auth';
import { Navbar, ADMIN_PAGES } from './components/Navbar';
import { SearchPage } from './components/SearchPage';
import { RegisterPage } from './components/RegisterPage';
import { ResultsView } from './components/ResultsView';
import { EvaluationPage } from './components/EvaluationPage';
import { AboutPage } from './components/AboutPage';
import { AdminPage } from './components/AdminPage';
import { LoginPage } from './components/LoginPage';

// Image and description are combined: 60% photo, 40% description.
const ALPHA = 0.6;

export default function App() {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [activePage, setActivePage] = useState<PageId>('search');
  const [matchConfig, setMatchConfig] = useState<MatchConfig>('combined');
  const [items, setItems] = useState<FoundItem[]>([]);
  const [latestResult, setLatestResult] = useState<SearchExecutionResult | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const isAdmin = user?.role === 'admin';
  const page: PageId = !isAdmin && ADMIN_PAGES.includes(activePage) ? 'search' : activePage;

  useEffect(() => watchSession(setUser), []);

  const refreshItems = useCallback(async () => {
    const loaded = await getAllFoundItems();
    setItems(loaded);
  }, []);

  useEffect(() => {
    if (!user) return;
    refreshItems().catch((err) => {
      setLoadError(
        err instanceof Error
          ? `Could not load items from ${storageModeLabel}: ${err.message}`
          : `Could not load items from ${storageModeLabel}.`,
      );
    });
  }, [user, refreshItems]);

  const handleLogout = async () => {
    await signOut();
    setUser(null);
    setActivePage('search');
    setLatestResult(null);
    setMatchConfig('combined');
    setItems([]);
    setLoadError(null);
  };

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
      userEmail: user?.email,
    }).catch(() => {
      // The decision already happened on screen; a failed log is not fatal.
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

  return (
    <div className="min-h-screen bg-[#9DB4D8] py-4 px-3 sm:py-8 sm:px-6 md:py-12 md:px-10">
      <div
        className="mx-auto max-w-[1400px] rounded-[40px] p-6 min-[900px]:p-16 shadow-[0_30px_60px_rgba(60,70,120,0.25)]"
        style={{
          background: 'linear-gradient(155deg, #F3EEFB 0%, #ECE6F8 100%)',
        }}
      >
        {user === undefined && (
          <div className="py-24 flex items-center justify-center text-[#6B6B80] gap-2" role="status">
            <Loader2 className="w-5 h-5 animate-spin text-[#6C5CE7]" />
            Loading...
          </div>
        )}

        {user === null && <LoginPage onSignedIn={setUser} />}

        {user && (
          <>
            <Navbar
              activePage={page}
              onNavigate={setActivePage}
              itemCount={items.length}
              resultsCount={latestResult?.rankedCandidates.length ?? 0}
              storageLabel={storageModeLabel}
              user={user}
              onLogout={handleLogout}
            />

            {loadError && (
              <div
                role="alert"
                className="mb-6 rounded-[18px] bg-[#FEF2F2] border border-[#E53935]/30 px-4 py-3 text-sm text-[#B91C1C]"
              >
                {loadError}
              </div>
            )}

            <main>
              {page === 'search' && (
                <SearchPage
                  items={items}
                  matchConfig={matchConfig}
                  onMatchConfigChange={setMatchConfig}
                  showModeSelector={isAdmin}
                  alpha={ALPHA}
                  latestResult={latestResult}
                  onSearchCompleted={setLatestResult}
                  onLogRecorded={async () => {}}
                  onRequestVerification={handleRequestVerification}
                  onDecisionLogged={logDecision}
                />
              )}

              {page === 'register' && isAdmin && (
                <RegisterPage items={items} onItemsChanged={refreshItems} />
              )}

              {page === 'results' && (
                <ResultsView
                  key={latestResult?.logEntry.id ?? 'none'}
                  searchResult={latestResult}
                  onRequestVerification={handleRequestVerification}
                  onDecisionLogged={logDecision}
                  onGoToSearch={() => setActivePage('search')}
                  showScoreDetails={isAdmin}
                />
              )}

              {page === 'evaluation' && isAdmin && <EvaluationPage items={items} alpha={ALPHA} />}

              {page === 'admin' && isAdmin && (
                <AdminPage
                  user={user}
                  onNavigate={setActivePage}
                  onDataChanged={async () => {
                    setLatestResult(null);
                    await refreshItems();
                  }}
                />
              )}

              {page === 'about' && <AboutPage storageLabel={storageModeLabel} />}
            </main>
          </>
        )}
      </div>
    </div>
  );
}
