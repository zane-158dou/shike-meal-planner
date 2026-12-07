import { cloudDb } from './cloud-boundary';
import { completeTask, initialOnboarding, reduceOnboarding, stateSchema, type Command, type State, type Task } from './onboarding';
import { ApiError } from './server-helpers';

type Row = { revision: number; returning: 0 | 1; state: string | null };
type Snapshot = { state: State; returning: boolean };
const unavailable = () => new ApiError('新手引导暂不可用，请稍后重试。', 503, 'ONBOARDING_UNAVAILABLE');

async function stored<T>(fn: (db: D1Database) => Promise<T>) {
  try { return await fn(await cloudDb()); }
  catch (error) { if (error instanceof ApiError) throw error; throw unavailable(); }
}

async function load(db: D1Database, id: string): Promise<Row> {
  const read = () => db.prepare('SELECT revision, "returning", state FROM account_onboarding WHERE account_id=?').bind(id).first<Row>();
  const current = await read();
  if (current) return current;
  // Legacy accounts with activity were classified once by the migration. A missing row
  // must initialize as new regardless of activity since then. Never recreate a deleted account.
  const result = await db.prepare(`INSERT INTO account_onboarding(account_id)
    SELECT id FROM auth_accounts WHERE id=? ON CONFLICT(account_id) DO NOTHING`).bind(id).run();
  if (!result.success) throw unavailable();
  const row = await read();
  if (!row) throw new ApiError('请重新确认登录账户。', 401, 'AUTH_REQUIRED');
  return row;
}

function snapshot(row: Row): Snapshot {
  const returning = row.returning === 1;
  if (row.state !== null) return { state: stateSchema.parse(JSON.parse(row.state)), returning };
  const state = initialOnboarding();
  if (returning) { state.welcome = 'skipped'; state.checklistDismissed = true; }
  return { state, returning };
}

export function getOnboarding(id: string) {
  return stored(async db => snapshot(await load(db, id)));
}

function update(id: string, change: (state: State) => State) {
  return stored(async db => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const row = await load(db, id);
      const previous = snapshot(row);
      const state = change(previous.state);
      if (state === previous.state) return previous;
      const result = await db.prepare(`UPDATE account_onboarding SET state=?, revision=revision+1
        WHERE account_id=? AND revision=?`).bind(JSON.stringify(state), id, row.revision).run();
      if (!result.success) throw unavailable();
      if (result.meta.changes === 1) return { state, returning: previous.returning };
      // Reapply the operation, never a stale full snapshot, after a competing command/event.
    }
    throw new ApiError('引导进度已在其他页面更新，请重试。', 409, 'ONBOARDING_CONFLICT');
  });
}

export function applyOnboardingCommand(id: string, command: Command) {
  const now = Date.now();
  return update(id, state => reduceOnboarding(state, command, now));
}

/** Only call with the authenticated owner after a verified server-side milestone. */
export function recordOnboardingTask(id: string, task: Task) {
  return update(id, state => completeTask(state, task));
}

/** Await when possible so an immediate client GET observes the write, without failing the business action. */
export async function tryOnboardingTask(id: string | null | undefined, task: Task) {
  if (!id) return;
  try { await recordOnboardingTask(id, task); }
  catch { console.warn('Onboarding milestone not recorded:', task); }
}
