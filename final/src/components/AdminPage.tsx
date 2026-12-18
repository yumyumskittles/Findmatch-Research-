import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Crown, Loader2, Trash2, UserPlus } from 'lucide-react';
import type { FoundItem, PageId } from '../types';
import { ClaimsReview } from './ClaimsReview';
import { LostReportsReview } from './LostReportsReview';
import {
  MIN_PASSWORD_LENGTH,
  adminCreateAccount,
  adminRemoveAccount,
  adminSetRole,
  listAccounts,
  type AccountInfo,
  type Role,
  type SessionUser,
} from '../lib/auth';
import {
  clearAllClaims,
  clearAllFoundItems,
  clearAllLostReports,
  getAllClaims,
  getAllLostReports,
  clearAllSearchLogs,
  clearAllVerificationEvents,
  clearEvaluationQueries,
  getAllEvaluationQueries,
  getAllFoundItems,
  getAllSearchLogs,
  getAllVerificationEvents,
} from '../lib/db';
import { isFirebaseConfigured } from '../lib/firebase';

interface AdminPageProps {
  user: SessionUser;
  items: FoundItem[];
  onDataChanged: () => Promise<void>;
  onNavigate: (page: PageId) => void;
}

interface Counts {
  items: number;
  queries: number;
  logs: number;
  verifications: number;
  claims: number;
  reports: number;
}

const card = 'bg-white rounded-[24px] p-6 md:p-8 shadow-[0_18px_40px_rgba(60,70,120,0.08)]';
const input =
  'w-full rounded-xl border border-[#E2DAF5] bg-[#FAF8FE] px-3.5 py-2.5 text-sm text-[#111111] focus:outline-none focus:border-[#6C5CE7] focus:bg-white';

// Admin page: lost reports, claims, accounts and stored data.
export const AdminPage: React.FC<AdminPageProps> = ({ user, items, onDataChanged, onNavigate }) => {
  const [claimsKey, setClaimsKey] = useState(0);
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<Role>('user');

  // Reloads the accounts list and data counts.
  const refresh = useCallback(async () => {
    const [acc, found, queries, logs, ver, claims, reports] = await Promise.all([
      listAccounts(),
      getAllFoundItems(),
      getAllEvaluationQueries(),
      getAllSearchLogs(),
      getAllVerificationEvents(),
      getAllClaims(),
      getAllLostReports(),
    ]);
    setAccounts(acc);
    setCounts({
      items: found.length,
      queries: queries.length,
      logs: logs.length,
      verifications: ver.length,
      claims: claims.length,
      reports: reports.length,
    });
    setClaimsKey((k) => k + 1);
  }, []);

  useEffect(() => {
    refresh().catch((err: unknown) =>
      setError(err instanceof Error ? err.message : 'Could not load admin data.'),
    );
  }, [refresh]);

  // Runs an admin action, shows a 'working' state, then a success or error message.
  const run = async (key: string, fn: () => Promise<void>, done: string) => {
    setError(null);
    setNotice(null);
    setBusy(key);
    try {
      await fn();
      await refresh();
      setNotice(done);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  // Add account form: creates a new student or admin account.
  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const email = newEmail.trim().toLowerCase();
    void run(
      'add',
      async () => {
        await adminCreateAccount(user, email, newPassword, newRole);
        setNewEmail('');
        setNewPassword('');
        setNewRole('user');
      },
      `Added ${email} as ${newRole}.`,
    );
  };

  // Makes an account an admin or a normal user.
  const handleRole = (acc: AccountInfo, role: Role) =>
    run(`role-${acc.email}`, () => adminSetRole(user, acc.email, role), `${acc.email} is now ${role}.`);

  // Removes an account after asking to confirm.
  const handleRemove = (acc: AccountInfo) => {
    if (!window.confirm(`Remove the account ${acc.email}? They will no longer be able to log in.`)) return;
    void run(`remove-${acc.email}`, () => adminRemoveAccount(user, acc.email), `Removed ${acc.email}.`);
  };

  // Deletes a kind of stored data after asking to confirm.
  const clearData = (key: string, label: string, warning: string, fn: () => Promise<void>) => {
    if (!window.confirm(`Delete all ${label}? ${warning}This cannot be undone.`)) return;
    void run(
      key,
      async () => {
        await fn();
        await onDataChanged();
      },
      `Deleted all ${label}.`,
    );
  };

  const dataRows: Array<{
    key: string;
    label: string;
    count: number | undefined;
    warning: string;
    clear: () => Promise<void>;
    add?: { label: string; page: PageId };
  }> = [
    {
      key: 'items',
      label: 'found items',
      count: counts?.items,
      warning: 'Test queries that point to them will stop working. ',
      clear: clearAllFoundItems,
      add: { label: 'Add on Register Item', page: 'register' },
    },
    {
      key: 'queries',
      label: 'test queries',
      count: counts?.queries,
      warning: '',
      clear: clearEvaluationQueries,
      add: { label: 'Add on Evaluation', page: 'evaluation' },
    },
    { key: 'logs', label: 'search logs', count: counts?.logs, warning: '', clear: clearAllSearchLogs },
    {
      key: 'verifications',
      label: 'verification decisions',
      count: counts?.verifications,
      warning: '',
      clear: clearAllVerificationEvents,
    },
    { key: 'claims', label: 'claims', count: counts?.claims, warning: '', clear: clearAllClaims },
    {
      key: 'reports',
      label: 'lost reports',
      count: counts?.reports,
      warning: 'Students will lose their saved searches. ',
      clear: clearAllLostReports,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 bg-[#E53935] inline-block" aria-hidden="true" />
          <span className="text-[14px] font-bold tracking-[0.25em] uppercase text-[#6C5CE7]">Admin</span>
        </div>
        <h1 className="mt-3 font-display font-semibold text-[#111111] text-[34px] min-[900px]:text-[44px] leading-tight tracking-tight">
          Accounts &amp; Data
        </h1>
        <p className="mt-2 text-[15px] text-[#333333] max-w-[720px]">
          Add or remove accounts, choose who is an admin, and clear stored data. Owner accounts (set in
          <code className="font-mono-tabular"> VITE_ADMIN_EMAILS</code>) are always admin and cannot be removed.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-[14px] bg-[#FEF2F2] border border-[#E53935]/30 px-4 py-3 flex items-center gap-2.5 text-sm text-[#B91C1C]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-[14px] bg-[#F0FDF4] border border-[#16A34A]/30 px-4 py-3 flex items-center gap-2.5 text-sm text-[#166534]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <ClaimsReview
        key={claimsKey}
        items={items}
        onDecided={async () => {
          await onDataChanged();
        }}
      />

      <LostReportsReview key={`reports-${claimsKey}`} items={items} />

      <section aria-label="Accounts" className={card}>
        <h2 className="font-display text-xl font-semibold text-[#111111]">Accounts ({accounts.length})</h2>
        {isFirebaseConfigured && (
          <p className="mt-1 text-xs text-[#6B6B80]">
            Firebase mode: removed accounts are blocked from logging in. To delete the login itself, use the Firebase console.
          </p>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm" aria-label="Account list">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-[#6B6B80] border-b border-[#ECE6F8]">
                <th className="py-2 pr-3 font-semibold">Email</th>
                <th className="py-2 pr-3 font-semibold">Role</th>
                <th className="py-2 pr-3 font-semibold">Added</th>
                <th className="py-2 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((acc) => {
                const locked = acc.owner || acc.email === user.email;
                return (
                  <tr key={acc.email} className="border-b border-[#F3EEFB] last:border-0">
                    <td className="py-2.5 pr-3 text-[#111111]">
                      <span className="inline-flex items-center gap-1.5">
                        {acc.email}
                        {acc.owner && (
                          <span title="Owner" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B45309]">
                            <Crown className="w-3 h-3" /> owner
                          </span>
                        )}
                        {acc.email === user.email && <span className="text-[11px] text-[#6B6B80]">(you)</span>}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <select
                        aria-label={`Role for ${acc.email}`}
                        value={acc.role}
                        disabled={locked || busy !== null}
                        onChange={(e) => void handleRole(acc, e.target.value as Role)}
                        className="rounded-lg border border-[#E2DAF5] bg-white px-2 py-1 text-sm disabled:bg-[#F7F5FC] disabled:text-[#6B6B80]"
                      >
                        <option value="user">user</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td className="py-2.5 pr-3 text-[#6B6B80] whitespace-nowrap">
                      {acc.createdAt.slice(0, 10)}
                      {acc.createdBy && <span className="text-xs"> by {acc.createdBy}</span>}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemove(acc)}
                        disabled={locked || busy !== null}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleAdd} aria-label="Add account" className="mt-5 pt-5 border-t border-[#ECE6F8] grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-5 text-xs font-semibold text-[#111111]">
            Email
            <input id="admin-new-email" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className={`${input} mt-1`} required />
          </label>
          <label className="md:col-span-3 text-xs font-semibold text-[#111111]">
            Password
            <input id="admin-new-password" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={`${input} mt-1`} minLength={MIN_PASSWORD_LENGTH} required />
          </label>
          <label className="md:col-span-2 text-xs font-semibold text-[#111111]">
            Role
            <select id="admin-new-role" value={newRole} onChange={(e) => setNewRole(e.target.value as Role)} className={`${input} mt-1`}>
              <option value="user">user</option>
              <option value="admin">admin</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={busy !== null}
            className="md:col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#6C5CE7] text-white text-sm font-semibold hover:bg-[#5D4CE0] cursor-pointer disabled:opacity-50"
          >
            {busy === 'add' ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
            Add account
          </button>
        </form>
      </section>

      <section aria-label="Stored data" className={card}>
        <h2 className="font-display text-xl font-semibold text-[#111111]">Stored Data</h2>
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {dataRows.map((row) => (
            <div key={row.key} className="rounded-[18px] border border-[#ECE6F8] p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[28px] font-mono-tabular text-[#111111] leading-none">{row.count ?? '-'}</p>
                <p className="mt-1 text-sm text-[#6B6B80] capitalize">{row.label}</p>
                {row.add && (
                  <button type="button" onClick={() => onNavigate(row.add!.page)} className="mt-1 text-xs font-semibold text-[#6C5CE7] cursor-pointer">
                    {row.add.label} &rarr;
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-label={`Delete all ${row.label}`}
                onClick={() => clearData(row.key, row.label, row.warning, row.clear)}
                disabled={busy !== null || !row.count}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#B91C1C] border border-[#E53935]/30 hover:bg-[#FEF2F2] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              >
                {busy === row.key ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                Delete all
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
