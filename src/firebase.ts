import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  AppLanguage,
  DailyTrackingData,
  HealthProfileOption,
  HistoryItem,
  ScanResult,
} from './types';

console.log('[SmartPack Auth] Initializing Firebase app for project:', firebaseConfig.projectId, 'authDomain:', firebaseConfig.authDomain);
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let persistencePromise: Promise<string> | null = null;

export function ensureAuthPersistence(): Promise<string> {
  if (!persistencePromise) {
    persistencePromise = (async () => {
      console.log('[SmartPack Auth] Configuring browserLocalPersistence...');
      try {
        await setPersistence(auth, browserLocalPersistence);
        console.log('[SmartPack Auth] Auth persistence set to browserLocalPersistence');
        return 'local';
      } catch (localErr) {
        console.warn('[SmartPack Auth] browserLocalPersistence unavailable, falling back to browserSessionPersistence:', localErr);
        try {
          await setPersistence(auth, browserSessionPersistence);
          console.log('[SmartPack Auth] Auth persistence set to browserSessionPersistence');
          return 'session';
        } catch (sessionErr) {
          console.warn('[SmartPack Auth] browserSessionPersistence unavailable, falling back to inMemoryPersistence:', sessionErr);
          await setPersistence(auth, inMemoryPersistence);
          console.log('[SmartPack Auth] Auth persistence set to inMemoryPersistence');
          return 'memory';
        }
      }
    })();
  }
  return persistencePromise;
}

void ensureAuthPersistence();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithEmail(email: string, password: string) {
  console.log('[SmartPack Auth] Starting email/password sign-in for:', email);
  await ensureAuthPersistence();
  const credential = await signInWithEmailAndPassword(auth, email, password);
  console.log('[SmartPack Auth] Email/password sign-in succeeded. UID:', credential.user.uid);
  return credential;
}

export async function signUpWithEmail(email: string, password: string, displayName?: string) {
  console.log('[SmartPack Auth] Starting email/password sign-up for:', email);
  await ensureAuthPersistence();
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  const trimmedName = displayName?.trim();
  if (trimmedName) {
    console.log('[SmartPack Auth] Setting displayName for new user:', credential.user.uid);
    try {
      await updateProfile(credential.user, { displayName: trimmedName.slice(0, 120) });
      await credential.user.reload();
      await credential.user.getIdToken(true);
    } catch (profileErr) {
      console.warn('[SmartPack Auth] Could not set displayName on profile:', profileErr);
    }
  }
  console.log('[SmartPack Auth] Email/password sign-up succeeded. UID:', credential.user.uid);
  return credential;
}

export async function signInWithGoogle() {
  console.log('[SmartPack Auth] Starting Google popup sign-in. Origin:', window.location.origin);
  await ensureAuthPersistence();
  const credential = await signInWithPopup(auth, googleProvider);
  console.log('[SmartPack Auth] Google sign-in succeeded. UID:', credential.user.uid);
  return credential;
}

export async function signOutUser() {
  console.log('[SmartPack Auth] Calling Firebase signOut for UID:', auth.currentUser?.uid ?? 'none');
  await signOut(auth);
  console.log('[SmartPack Auth] Firebase signOut succeeded');
}

export async function syncUserPreferences(
  user: User,
  profiles: HealthProfileOption[],
  language: AppLanguage
): Promise<void> {
  const path = `users/${user.uid}`;
  const validProfiles = (profiles.length > 0 ? profiles : ['None']).slice(0, 8);
  try {
    await setDoc(doc(db, 'users', user.uid), {
      uid: user.uid,
      displayName: (user.displayName || '').slice(0, 120),
      photoURL: (user.photoURL || '').slice(0, 500),
      profiles: validProfiles,
      language,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserPreferences(
  userId: string,
  onData: (prefs: { profiles: HealthProfileOption[]; language: AppLanguage } | null) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `users/${userId}`;
  return onSnapshot(
    doc(db, 'users', userId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data();
      const profiles = Array.isArray(data.profiles) && data.profiles.length > 0
        ? (data.profiles as HealthProfileOption[])
        : (['None'] as HealthProfileOption[]);
      const language: AppLanguage =
        data.language === 'Tamil' || data.language === 'Hindi' || data.language === 'English'
          ? data.language
          : 'English';
      onData({ profiles, language });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

function sanitizeForFirestore<T>(value: T): T {
  if (value === undefined) return null as unknown as T;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestore(v);
      }
    }
    return out as T;
  }
  return value;
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function ensureDailyTrackingInitialized(
  userId: string,
  dateKey: string
): Promise<void> {
  const path = `users/${userId}/dailyTracking/${dateKey}`;
  const ref = doc(db, 'users', userId, 'dailyTracking', dateKey);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        userId,
        dateKey,
        totalSugarG: 0,
        totalSodiumMg: 0,
        scanCount: 0,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeDailyTracking(
  userId: string,
  dateKey: string,
  onData: (data: DailyTrackingData | null) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `users/${userId}/dailyTracking/${dateKey}`;
  return onSnapshot(
    doc(db, 'users', userId, 'dailyTracking', dateKey),
    (snap) => {
      if (!snap.exists()) {
        onData({
          dateKey,
          totalSugarG: 0,
          totalSodiumMg: 0,
          scanCount: 0,
        });
        return;
      }
      const d = snap.data();
      onData({
        dateKey: typeof d.dateKey === 'string' ? d.dateKey : dateKey,
        totalSugarG: typeof d.totalSugarG === 'number' ? d.totalSugarG : 0,
        totalSodiumMg: typeof d.totalSodiumMg === 'number' ? d.totalSodiumMg : 0,
        scanCount: typeof d.scanCount === 'number' ? d.scanCount : 0,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveScanWithDailyTracking(
  userId: string,
  scanId: string,
  result: ScanResult,
  sugarPerServingG: number,
  sodiumPerServingMg: number,
  profiles: HealthProfileOption[],
  language: AppLanguage,
  dateKey: string = getTodayDateKey()
): Promise<void> {
  const safeId = scanId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || `scan-${Date.now()}`;
  const scanPath = `users/${userId}/scans/${safeId}`;
  const productName = (result.product_name || 'Packaged Food Label').slice(0, 200);
  const clampedScore = Math.max(0, Math.min(100, Math.round(result.health_score || 0)));
  const clampedSugar = Math.max(0, Math.min(1000, Number(sugarPerServingG) || 0));
  const clampedSodium = Math.max(0, Math.min(50000, Number(sodiumPerServingMg) || 0));
  const validProfiles = (profiles.length > 0 ? profiles : ['None']).slice(0, 8);

  const scanRef = doc(db, 'users', userId, 'scans', safeId);
  const dailyRef = doc(db, 'users', userId, 'dailyTracking', dateKey);

  try {
    await runTransaction(db, async (tx) => {
      const dailySnap = await tx.get(dailyRef);
      const prevData = dailySnap.exists() ? dailySnap.data() : null;
      const prevSugar = typeof prevData?.totalSugarG === 'number' ? prevData.totalSugarG : 0;
      const prevSodium = typeof prevData?.totalSodiumMg === 'number' ? prevData.totalSodiumMg : 0;
      const prevCount = typeof prevData?.scanCount === 'number' ? prevData.scanCount : 0;

      const nextSugar = Math.min(5000, Math.round((prevSugar + clampedSugar) * 10) / 10);
      const nextSodium = Math.min(200000, Math.round(prevSodium + clampedSodium));
      const nextCount = Math.min(500, Math.floor(prevCount) + 1);

      tx.set(scanRef, {
        userId,
        productName,
        verdict: result.verdict,
        healthScore: clampedScore,
        sugarPerServingG: clampedSugar,
        sodiumPerServingMg: clampedSodium,
        profiles: validProfiles,
        language,
        result: sanitizeForFirestore(result),
        createdAt: serverTimestamp(),
      });

      tx.set(dailyRef, {
        userId,
        dateKey,
        totalSugarG: nextSugar,
        totalSodiumMg: nextSodium,
        scanCount: nextCount,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, scanPath);
  }
}

export function subscribeUserScans(
  userId: string,
  onData: (items: HistoryItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `users/${userId}/scans`;
  const q = query(
    collection(db, 'users', userId, 'scans'),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc'),
    limit(30)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: HistoryItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt as Timestamp | undefined;
        const millis = ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now();
        return {
          id: d.id,
          timestamp: millis,
          result: data.result as ScanResult,
          profiles: Array.isArray(data.profiles) ? (data.profiles as HealthProfileOption[]) : ['None'],
          language:
            data.language === 'Tamil' || data.language === 'Hindi' || data.language === 'English'
              ? data.language
              : 'English',
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function clearUserScansInFirestore(
  userId: string,
  scanIds: string[],
  dateKey: string = getTodayDateKey()
): Promise<void> {
  for (const id of scanIds) {
    const path = `users/${userId}/scans/${id}`;
    try {
      await deleteDoc(doc(db, 'users', userId, 'scans', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  const dailyPath = `users/${userId}/dailyTracking/${dateKey}`;
  try {
    await setDoc(doc(db, 'users', userId, 'dailyTracking', dateKey), {
      userId,
      dateKey,
      totalSugarG: 0,
      totalSodiumMg: 0,
      scanCount: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, dailyPath);
  }
}
