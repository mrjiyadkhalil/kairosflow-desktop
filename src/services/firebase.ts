import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  initializeFirestore,
  persistentLocalCache,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  Firestore,
  Unsubscribe,
} from 'firebase/firestore';
import { UserCloudDocument, TaskItem, SessionRecord } from '../types';
import { DEFAULT_SETTINGS, DEFAULT_STATS } from '../constants';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    !firebaseConfig.apiKey.includes('your_firebase')
);

let app: FirebaseApp | null = null;
let db: Firestore | null = null;

if (isFirebaseConfigured) {
  try {
    app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({}),
    });
  } catch (err) {
    console.warn('[KairosFlow] Firestore initialization warning:', err);
  }
}

export { db };

export async function fetchUserDataFromFirestore(
  clerkUserId: string
): Promise<Partial<UserCloudDocument> | null> {
  if (!db || !clerkUserId) return null;
  try {
    const docRef = doc(db, 'users', clerkUserId);
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return snap.data() as Partial<UserCloudDocument>;
  } catch (err) {
    console.warn('[KairosFlow] Failed to fetch Firestore user doc:', err);
    return null;
  }
}

export async function syncUserDataToFirestore(
  clerkUserId: string,
  updateData: Partial<UserCloudDocument>
): Promise<boolean> {
  if (!db || !clerkUserId) return false;
  try {
    const docRef = doc(db, 'users', clerkUserId);
    await setDoc(
      docRef,
      {
        ...updateData,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    console.warn('[KairosFlow] Failed to sync to Firestore:', err);
    return false;
  }
}

export function subscribeToUserDoc(
  clerkUserId: string,
  onData: (data: Partial<UserCloudDocument>) => void
): Unsubscribe | null {
  if (!db || !clerkUserId) return null;
  try {
    const docRef = doc(db, 'users', clerkUserId);
    return onSnapshot(docRef, (snap) => {
      if (snap.exists() && !snap.metadata.hasPendingWrites) {
        onData(snap.data() as Partial<UserCloudDocument>);
      }
    });
  } catch (err) {
    console.warn('[KairosFlow] Failed to subscribe to Firestore:', err);
    return null;
  }
}

// Cleanly merges offline/guest local data with cloud Firestore data upon sign-in
export function mergeLocalAndCloudData(
  local: UserCloudDocument,
  cloud: Partial<UserCloudDocument> | null
): UserCloudDocument {
  if (!cloud) return local;

  // Settings: cloud takes precedence if present, filled with defaults
  const mergedSettings = {
    ...DEFAULT_SETTINGS,
    ...local.settings,
    ...(cloud.settings || {}),
  };

  // Tasks: union by id (preferring completed or newer)
  const taskMap = new Map<string, TaskItem>();
  for (const t of local.tasks || []) taskMap.set(t.id, t);
  for (const t of cloud.tasks || []) {
    const existing = taskMap.get(t.id);
    if (!existing) {
      taskMap.set(t.id, t);
    } else {
      taskMap.set(t.id, {
        ...existing,
        ...t,
        completed: existing.completed || t.completed,
        completedAt: t.completedAt || existing.completedAt,
      });
    }
  }

  // Sessions: union by id, sorted newest first
  const sessionMap = new Map<string, SessionRecord>();
  for (const s of local.sessions || []) sessionMap.set(s.id, s);
  for (const s of cloud.sessions || []) sessionMap.set(s.id, s);
  const mergedSessions = Array.from(sessionMap.values()).sort(
    (a, b) => new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime()
  );

  // Achievements: unique union
  const mergedAchievements = Array.from(
    new Set([...(local.achievements || []), ...(cloud.achievements || [])])
  );

  // Stats: merge daily history by taking max values per day, then recompute totals cleanly
  const dailyHistory = { ...(local.stats?.dailyHistory || {}) };
  for (const [dateKey, cloudDay] of Object.entries(cloud.stats?.dailyHistory || {})) {
    const localDay = dailyHistory[dateKey];
    if (!localDay) {
      dailyHistory[dateKey] = cloudDay;
    } else {
      dailyHistory[dateKey] = {
        date: dateKey,
        focusMinutes: Math.max(localDay.focusMinutes || 0, cloudDay.focusMinutes || 0),
        sessions: Math.max(localDay.sessions || 0, cloudDay.sessions || 0),
        necessaryAwaySeconds: Math.max(
          localDay.necessaryAwaySeconds || 0,
          cloudDay.necessaryAwaySeconds || 0
        ),
        unnecessaryAwaySeconds: Math.max(
          localDay.unnecessaryAwaySeconds || 0,
          cloudDay.unnecessaryAwaySeconds || 0
        ),
      };
    }
  }

  const totalFocusMinutes = Math.max(
    local.stats?.totalFocusMinutes || 0,
    cloud.stats?.totalFocusMinutes || 0,
    Object.values(dailyHistory).reduce((acc, d) => acc + (d.focusMinutes || 0), 0)
  );
  const totalSessions = Math.max(
    local.stats?.totalSessions || 0,
    cloud.stats?.totalSessions || 0,
    Object.values(dailyHistory).reduce((acc, d) => acc + (d.sessions || 0), 0)
  );

  const mergedStats = {
    ...DEFAULT_STATS,
    ...(local.stats || {}),
    ...(cloud.stats || {}),
    totalFocusMinutes,
    totalSessions,
    currentStreak: Math.max(local.stats?.currentStreak || 0, cloud.stats?.currentStreak || 0),
    longestStreak: Math.max(local.stats?.longestStreak || 0, cloud.stats?.longestStreak || 0),
    lastActiveDate:
      [local.stats?.lastActiveDate, cloud.stats?.lastActiveDate]
        .filter(Boolean)
        .sort()
        .pop() || null,
    dailyHistory,
  };

  return {
    settings: mergedSettings,
    stats: mergedStats,
    tasks: Array.from(taskMap.values()),
    activeTaskId: cloud.activeTaskId ?? local.activeTaskId ?? null,
    sessions: mergedSessions,
    achievements: mergedAchievements,
  };
}
