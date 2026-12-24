import type { GreetingId } from '../data/pixelGreetings';
import type { InitialOutcome } from './pixelChat';

export const preferenceKey = 'penuel.desktop.pixel.v1';
export const inactivityLimit = 30 * 86_400_000;
const minute = 60_000;
const hour = 60 * minute;
const refresh = [1, 2, 3, 4, 5] as const;
const quick = [6, 7, 8, 9, 10] as const;
const later = [11, 12, 13, 14, 15] as const;
const extended = [16, 17, 18, 19, 20] as const;
const humor = [21, 22, 23, 24, 25, 26] as const;
const callbacks = { direct: 27, corrected: 28, recovered: 29, 'let-in': 30 } as const;

type Decision = InitialOutcome | 'skipped';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Preference = {
  version: 1;
  onboardingStatus: 'skipped' | 'completed';
  initialOutcome: Decision;
  lastVisitAt: number;
  lastGreetingId: GreetingId | null;
  usedGreetingIds: GreetingId[];
  rapidRefreshCount: number;
  lastRefreshAt: number | null;
};

export type Visit =
  | { kind: 'first'; remember: (decision: Decision) => void }
  | { kind: 'return'; greeting: GreetingId | null };

type Options = {
  storage: () => Store;
  reload: boolean;
  now?: () => number;
  random?: () => number;
  locks?: Pick<LockManager, 'request'>;
  active?: () => boolean;
};

function validTime(t: unknown, now: number): t is number {
  return typeof t === 'number' && Number.isSafeInteger(t) && t > 0 && t <= now;
}

function validPreference(p: Preference, now: number) {
  if (!p || p.version !== 1 || !validTime(p.lastVisitAt, now)) return false;
  const skipped = p.initialOutcome === 'skipped';
  if (p.onboardingStatus !== (skipped ? 'skipped' : 'completed')) return false;
  if (typeof p.initialOutcome !== 'string' || (!skipped && !Object.hasOwn(callbacks, p.initialOutcome))) return false;
  const last = p.lastGreetingId;
  const ids = p.usedGreetingIds;
  return (last === null || (Number.isInteger(last) && last >= 1 && last <= 30)) &&
    Array.isArray(ids) && ids.length <= 26 && ids.every(id => Number.isInteger(id) && id > 0 && id <= 26) &&
    new Set(ids).size === ids.length &&
    Number.isInteger(p.rapidRefreshCount) && p.rapidRefreshCount >= 0 && p.rapidRefreshCount <= 3 &&
    (p.rapidRefreshCount === 0 ? p.lastRefreshAt === null : validTime(p.lastRefreshAt, p.lastVisitAt));
}

function read(store: Store, now: number): Preference | null {
  const raw = store.getItem(preferenceKey);
  if (raw === null) return null;
  try {
    const p = JSON.parse(raw);
    if (validPreference(p, now) && now - p.lastVisitAt < inactivityLimit) return p;
  } catch {
    // Only this preference is disposable. Never clear other site data.
  }
  store.removeItem(preferenceKey);
  return null;
}

// Draw without replacement. Reset just the chosen category when exhausted.
// The single eligible callback has its own slot and cannot repeat back to back.
function draw(p: Preference, pool: readonly GreetingId[], random: () => number) {
  let choices = pool.filter(id => !p.usedGreetingIds.includes(id));
  if (!choices.length) {
    p.usedGreetingIds = p.usedGreetingIds.filter(id => !pool.includes(id));
    choices = [...pool];
  }
  const alternatives = choices.filter(id => id !== p.lastGreetingId);
  if (alternatives.length) choices = alternatives;
  const id = choices[Math.floor(random() * choices.length)];
  p.usedGreetingIds.push(id);
  return id;
}

function choose(p: Preference, time: number, reload: boolean, random: () => number) {
  if (p.initialOutcome === 'skipped') return null;
  const elapsed = time - p.lastVisitAt;
  if (p.lastRefreshAt !== null && time - p.lastRefreshAt >= minute) {
    p.rapidRefreshCount = 0;
    p.lastRefreshAt = null;
  }
  if (reload && elapsed < minute) {
    p.lastRefreshAt = time;
    if (p.rapidRefreshCount === 3) return null;
    p.rapidRefreshCount++;
    return draw(p, refresh, random);
  }
  const callback = callbacks[p.initialOutcome];
  const roll = random();
  if (roll >= .9 && callback !== p.lastGreetingId) return callback;
  if (roll >= .6 || elapsed < minute) return draw(p, humor, random);
  return draw(p, elapsed < 6 * hour ? quick : elapsed < 24 * hour ? later : extended, random);
}

function save(store: Store, p: Preference) {
  // Whitelist fields even if storage was edited outside the app.
  const { initialOutcome, onboardingStatus, lastVisitAt, lastGreetingId, usedGreetingIds,
    rapidRefreshCount, lastRefreshAt } = p;
  store.setItem(preferenceKey, JSON.stringify({
    version: 1, initialOutcome, onboardingStatus, lastVisitAt, lastGreetingId, usedGreetingIds,
    rapidRefreshCount, lastRefreshAt
  }));
}

const stateless: Visit = { kind: 'first', remember() {} };

export function browserVisit(active: () => boolean) {
  let locks;
  try {
    locks = navigator.locks;
  } catch {
    // Storage-restricted contexts may also disallow Web Locks.
  }
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  return createDesktopVisit({
    storage: () => window.localStorage,
    reload: navigation?.type === 'reload',
    locks,
    active
  });
}

// Own one decision per document, even if React replays the startup effect.
// Each tab reads the latest preference inside the lock, never a cached snapshot.
export function createDesktopVisit({ storage, reload, now = Date.now, random = Math.random, locks, active }: Options) {
  let visit: Promise<Visit> | undefined;
  async function serialize<T>(work: () => T, fallback: T): Promise<T> {
    try {
      if (!locks) return work();
      return await locks.request(preferenceKey, { signal: AbortSignal.timeout(750) }, work);
    } catch {
      return fallback;
    }
  }

  function begin(): Visit {
    if (active && !active()) return stateless;
    const store = storage();
    const time = now();
    const p = read(store, time);
    if (p) {
      const greeting = choose(p, time, reload, random);
      p.lastVisitAt = time;
      if (greeting !== null) p.lastGreetingId = greeting;
      save(store, p);
      return { kind: 'return', greeting };
    }
    let decided = false;
    return {
      kind: 'first',
      remember(decision) {
        if (decided) return;
        decided = true;
        void serialize(() => {
          const at = now();
          // A different tab may have finished the original conversation first.
          if (read(store, at)) return;
          save(store, {
            version: 1, initialOutcome: decision, onboardingStatus: decision === 'skipped' ? 'skipped' : 'completed',
            lastVisitAt: at, lastGreetingId: null, usedGreetingIds: [], rapidRefreshCount: 0, lastRefreshAt: null
          });
        }, undefined);
      }
    };
  }
  return () => visit ??= serialize(begin, stateless);
}
