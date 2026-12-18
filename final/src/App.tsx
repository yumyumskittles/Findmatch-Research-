import { useCallback, useEffect, useState } from 'react';
import { BellRing, Loader2 } from 'lucide-react';
import type {
  Claim,
  FoundItem,
  LostReport,
  MatchConfig,
  PageId,
  RankedCandidate,
  SearchExecutionResult,
} from './types';
import {
  getAllFoundItems,
  getMyClaims,
  getMyLostReports,
  saveLostReport,
  saveVerificationEvent,
  setDbWriter,
  submitClaim,
} from './lib/db';
import { createLostReport, unseenMatches } from './lib/lostReports';
import { searchableItems } from './lib/matcher';
import { autoLoadIncludedDataset } from './lib/seedDataset';
import { MyReportsPage } from './components/MyReportsPage';
import { BrowsePage } from './components/BrowsePage';
import { PickupNoticeDialog } from './components/PickupNoticeDialog';
import { ClaimDecisionDialog } from './components/ClaimDecisionDialog';
import { firstUnseenDecision, markDecisionSeen } from './lib/claimNotices';
import { hasUnseenNotice } from './lib/pickup';
import { deleteFoundItem, markPickupNoticeSeen } from './lib/db';
import { storageModeLabel } from './lib/firebase';
import {
  checkVerificationNow,
  ensureFreshLogin,
  isOwnerEmail,
  resendVerificationEmail,
  signOut,
  watchSession,
  type SessionUser,
} from './lib/auth';
import { isFirebaseConfigured } from './lib/firebase';
import { Navbar, ADMIN_PAGES, USER_ONLY_PAGES } from './components/Navbar';
import { SearchPage } from './components/SearchPage';
import { RegisterPage } from './components/RegisterPage';
import { ResultsView } from './components/ResultsView';
import { EvaluationPage } from './components/EvaluationPage';
import { AboutPage } from './components/AboutPage';
import { AdminPage } from './components/AdminPage';
import { LoginPage } from './components/LoginPage';

// Image and description are combined: 60% photo, 40% description.
const ALPHA = 0.6;

// The whole app: login, page switching, and the data every page shares.
export default function App() {
  const [user, setUserState] = useState<SessionUser | null | undefined>(undefined);
  // Stores who is logged in and tells the database layer their role.
  const setUser = useCallback((u: SessionUser | null | undefined) => {
    setDbWriter(u ? (u.isGuest ? 'guest' : u.role) : null, u?.email ?? '');
    setUserState(u);
  }, []);
  const [activePage, setActivePage] = useState<PageId>('search');
  const [matchConfig, setMatchConfig] = useState<MatchConfig>('combined');
  const [items, setItems] = useState<FoundItem[]>([]);
  const [latestResult, setLatestResult] = useState<SearchExecutionResult | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [myClaims, setMyClaims] = useState<Claim[]>([]);
  const [myReports, setMyReports] = useState<LostReport[]>([]);
  const [preparingData, setPreparingData] = useState(false);
  const [verifyNote, setVerifyNote] = useState<string | null>(null);
  const [, setDecisionTick] = useState(0);

  const isAdmin = user?.role === 'admin';
  // True for students and admins, false for guests.
  const hasAccount = Boolean(user && !user.isGuest);
  const page: PageId = isAdmin
    ? USER_ONLY_PAGES.includes(activePage)
      ? 'browse'
      : activePage
    : ADMIN_PAGES.includes(activePage) || (!hasAccount && activePage === 'reports')
      ? 'search'
      : activePage;

  // Watches the login: runs when the app opens and whenever someone logs in or out.
  useEffect(() => watchSession(setUser), [setUser]);

  // Reloads all found items from the database.
  const refreshItems = useCallback(async () => {
    const loaded = await getAllFoundItems();
    setItems(loaded);
  }, []);

  // Reloads the logged-in student's own claims and missing-item reports.
  const refreshMine = useCallback(async () => {
    const [claims, reports] = await Promise.all([getMyClaims(), getMyLostReports()]);
    setMyClaims(claims);
    setMyReports(reports);
  }, []);

  useEffect(() => {
    if (!user) return;
    refreshMine().catch(() => {});
    const onFocus = () => {
      refreshMine().catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [user, refreshMine]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      setLoadError(null);
      // First time the app opens: fill the database with the included dataset.
      setPreparingData(true);
      try {
        await autoLoadIncludedDataset(user.role === 'admin');
      } catch {
        // Not fatal: an admin can still load it from Register Item.
      } finally {
        setPreparingData(false);
      }
      try {
        await refreshItems();
      } catch {
        // Usually the login token was not ready yet: refresh it and try once more.
        if (!(await ensureFreshLogin())) {
          await handleLogout();
          setLoadError('Your login expired. Please log in again.');
          return;
        }
        await refreshItems();
      }
    })().catch((err) => {
      setLoadError(
        err instanceof Error
          ? `Could not load items from ${storageModeLabel}: ${err.message}`
          : `Could not load items from ${storageModeLabel}.`,
      );
    });
  }, [user, refreshItems]);

  // Logs out and clears everything shown on screen.
  const handleLogout = async () => {
    await signOut();
    setUser(null);
    setActivePage('search');
    setLatestResult(null);
    setMatchConfig('combined');
    setItems([]);
    setLoadError(null);
    setMyClaims([]);
    setMyReports([]);
  };

  // Saves what the user did with a search result (for example, 'not mine').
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

  // Student presses 'This is mine': files the claim, then reloads.
  const claimItem = async (item: FoundItem, answer: string) => {
    if (!user || user.isGuest) throw new Error('Log in with an account to claim an item.');
    await submitClaim(item.id, answer);
    const [fresh] = await Promise.all([getAllFoundItems(), refreshMine()]);
    setItems(fresh);
    return fresh.find((i) => i.id === item.id) ?? item;
  };

  // Report as missing: saves the search as a missing-item report.
  const handleSaveReport = async (result: SearchExecutionResult) => {
    if (!user || user.isGuest) throw new Error('Log in with an account to save a lost report.');
    await saveLostReport(createLostReport(result, user.email));
    await refreshMine();
  };

  const newMatchCount = myReports.reduce((n, r) => n + unseenMatches(r).length, 0);
  // A report with an SSC Office notice the student has not seen yet (shows the pop-up).
  const pickupReport = myReports.find(hasUnseenNotice);
  // A claim the admin decided that the student has not been told about yet (shows the pop-up).
  const decisionClaim = hasAccount && user ? firstUnseenDecision(myClaims, user.email) : undefined;

  // Requests verification for a result from the Results page.
  const handleRequestVerification = async (
    item: FoundItem,
    candidate: RankedCandidate,
    answer: string,
  ) => {
    const updated = await claimItem(item, answer);
    logDecision(candidate, 'confirmed');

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

        {user === null && <LoginPage onSignedIn={setUser} notice={loadError} />}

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

            {isFirebaseConfigured && user && !user.isGuest && user.role !== 'admin' && isOwnerEmail(user.email) && (
              <div
                role="status"
                aria-label="Verify admin email"
                className="mb-6 rounded-[18px] bg-[#FFFBEB] border border-[#F5C518]/60 px-4 py-3 text-sm text-[#333333] space-y-2"
              >
                <p>
                  <b>Verify your email to get admin access.</b> Open the link Firebase sent to {user.email} (check
                  spam), then press &quot;I&apos;ve verified&quot;.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setVerifyNote('Checking...');
                      if (await checkVerificationNow()) {
                        window.location.reload();
                      } else {
                        setVerifyNote('Not verified yet. Open the newest email from Firebase and click its link.');
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-[#6C5CE7] text-white text-xs font-semibold cursor-pointer"
                  >
                    I&apos;ve verified, check again
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setVerifyNote('Sending...');
                      try {
                        await resendVerificationEmail();
                        setVerifyNote(`Sent a new link to ${user.email}. Older links stop working.`);
                      } catch (err: unknown) {
                        setVerifyNote(err instanceof Error ? err.message : 'Could not send the email.');
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-white text-[#6C5CE7] text-xs font-semibold border border-[#E2DAF5] cursor-pointer"
                  >
                    Resend verification email
                  </button>
                </div>
                {verifyNote && <p className="text-xs text-[#6B6B80]">{verifyNote}</p>}
              </div>
            )}

            {preparingData && (
              <div role="status" className="mb-6 rounded-[18px] bg-[#F3EEFB] px-4 py-3 text-sm text-[#6C5CE7] flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Preparing the found-items database...
              </div>
            )}

            {hasAccount && pickupReport && (
              <PickupNoticeDialog
                report={pickupReport}
                item={items.find((i) => i.id === pickupReport.pickupNotice?.itemId)}
                onClose={() => {
                  setMyReports((rs) =>
                    rs.map((r) => (r.id === pickupReport.id ? { ...r, pickupNoticeSeenAt: new Date().toISOString() } : r)),
                  );
                  markPickupNoticeSeen(pickupReport)
                    .then(refreshMine)
                    .catch(() => {});
                }}
              />
            )}

            {hasAccount && user && !pickupReport && decisionClaim && (
              <ClaimDecisionDialog
                claim={decisionClaim}
                item={items.find((i) => i.id === decisionClaim.itemId)}
                onClose={() => {
                  markDecisionSeen(decisionClaim, user.email);
                  setDecisionTick((n) => n + 1);
                }}
              />
            )}

            {hasAccount && !isAdmin && newMatchCount > 0 && page !== 'reports' && (
              <div
                role="status"
                className="mb-6 rounded-[18px] bg-[#FFFBEB] border border-[#F5C518]/60 px-4 py-3 text-sm text-[#333333] flex flex-wrap items-center justify-between gap-3"
              >
                <span className="flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-[#B45309]" />
                  A possible match was registered for your lost report.
                </span>
                <button
                  type="button"
                  onClick={() => setActivePage('reports')}
                  className="px-4 py-2 rounded-xl bg-[#6C5CE7] text-white text-xs font-semibold cursor-pointer"
                >
                  View match{newMatchCount === 1 ? '' : 'es'}
                </button>
              </div>
            )}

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
                  canClaim={!user.isGuest}
                  myClaims={myClaims}
                  onClaimItem={async (item, answer) => {
                    await claimItem(item, answer);
                  }}
                  onSaveReport={hasAccount ? handleSaveReport : undefined}
                  alpha={ALPHA}
                  latestResult={latestResult}
                  onSearchCompleted={(result) => {
                    setLatestResult(result);
                    setActivePage('results');
                    window.scrollTo({ top: 0 });
                  }}
                  onLogRecorded={async () => {}}
                  onRequestVerification={handleRequestVerification}
                  onDecisionLogged={logDecision}
                />
              )}

              {page === 'register' && isAdmin && (
                <RegisterPage items={items} alpha={ALPHA} onItemsChanged={refreshItems} />
              )}

              {page === 'results' && (
                <ResultsView
                  key={latestResult?.logEntry.id ?? 'none'}
                  searchResult={latestResult}
                  onRequestVerification={handleRequestVerification}
                  onDecisionLogged={logDecision}
                  onGoToSearch={() => setActivePage('search')}
                  showScoreDetails={isAdmin}
                  canClaim={!user.isGuest}
                  myClaims={myClaims}
                  onSaveReport={
                    hasAccount && latestResult ? () => handleSaveReport(latestResult) : undefined
                  }
                />
              )}

              {page === 'browse' && (
                <BrowsePage
                  items={items}
                  canClaim={!user.isGuest}
                  myClaims={myClaims}
                  onClaim={async (item, answer) => {
                    await claimItem(item, answer);
                  }}
                  onGoToSearch={() => setActivePage('search')}
                  isAdmin={user.role === 'admin'}
                  onDelete={async (item) => {
                    await deleteFoundItem(item.id);
                    await refreshItems();
                  }}
                />
              )}

              {page === 'reports' && hasAccount && (
                <MyReportsPage
                  reports={myReports}
                  items={items}
                  myClaims={myClaims}
                  onClaim={async (item, answer) => {
                    await claimItem(item, answer);
                  }}
                  onChanged={refreshMine}
                  onGoToSearch={() => setActivePage('search')}
                />
              )}

              {page === 'evaluation' && isAdmin && (
                <EvaluationPage items={searchableItems(items, true)} alpha={ALPHA} />
              )}

              {page === 'admin' && isAdmin && (
                <AdminPage
                  user={user}
                  items={items}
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
