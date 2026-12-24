import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  computeDecrementedProfileTotals,
  normalizePracticedMapIds,
  type ProfileTotals,
} from '../utils/billing';
import { sanitizeDisplayName } from '../utils/quizLogic';

export interface StudentProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  studentClass: number;
  totalQuizzes: number;
  totalScore: number;
  totalMaxScore: number;
  totalCorrect: number;
  totalQuestions: number;
  totalTimeSeconds: number;
  practicedMapIds?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface QuizAttemptRecord {
  id: string;
  userId: string;
  mode: 'map' | 'mcq';
  regionId: string;
  regionName: string;
  subject: string;
  topic: string;
  classLevel: number;
  score: number;
  maxScore: number;
  correctCount: number;
  firstTryCount: number;
  totalQuestions: number;
  accuracy: number;
  timeSeconds: number;
  completedAtIso: string;
}

const LOCAL_PROFILE_KEY = 'atlasquiz_guest_profile_v1';
const LOCAL_ATTEMPTS_KEY = 'atlasquiz_guest_attempts_v1';

export function getDefaultGuestProfile(): StudentProfile {
  return {
    uid: 'guest-local',
    displayName: 'Student',
    email: '',
    studentClass: 9,
    totalQuizzes: 0,
    totalScore: 0,
    totalMaxScore: 0,
    totalCorrect: 0,
    totalQuestions: 0,
    totalTimeSeconds: 0,
    practicedMapIds: [],
  };
}

export function loadGuestState(): { profile: StudentProfile; attempts: QuizAttemptRecord[] } {
  try {
    const rawProfile = localStorage.getItem(LOCAL_PROFILE_KEY);
    const rawAttempts = localStorage.getItem(LOCAL_ATTEMPTS_KEY);
    const profile: StudentProfile = rawProfile
      ? { ...getDefaultGuestProfile(), ...JSON.parse(rawProfile) }
      : getDefaultGuestProfile();
    const attempts: QuizAttemptRecord[] = rawAttempts ? JSON.parse(rawAttempts) : [];
    return { profile, attempts: Array.isArray(attempts) ? attempts : [] };
  } catch {
    return { profile: getDefaultGuestProfile(), attempts: [] };
  }
}

export function saveGuestProfile(profile: StudentProfile): void {
  try {
    localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function saveGuestAttempt(
  attempt: Omit<QuizAttemptRecord, 'userId' | 'completedAtIso'>,
): { profile: StudentProfile; attempts: QuizAttemptRecord[] } {
  const current = loadGuestState();
  const record: QuizAttemptRecord = {
    ...attempt,
    userId: 'guest-local',
    completedAtIso: new Date().toISOString(),
  };
  const attempts = [record, ...current.attempts].slice(0, 100);
  const profile: StudentProfile = {
    ...current.profile,
    totalQuizzes: current.profile.totalQuizzes + 1,
    totalScore: current.profile.totalScore + record.score,
    totalMaxScore: current.profile.totalMaxScore + record.maxScore,
    totalCorrect: current.profile.totalCorrect + record.correctCount,
    totalQuestions: current.profile.totalQuestions + record.totalQuestions,
    totalTimeSeconds: current.profile.totalTimeSeconds + record.timeSeconds,
  };
  try {
    localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile));
    localStorage.setItem(LOCAL_ATTEMPTS_KEY, JSON.stringify(attempts));
  } catch {
    // Ignore storage quota errors
  }
  return { profile, attempts };
}

export function deleteGuestAttempt(attemptId: string): {
  profile: StudentProfile;
  attempts: QuizAttemptRecord[];
} {
  const current = loadGuestState();
  const nextAttempts = current.attempts.filter((a) => a.id !== attemptId);
  const nextProfile: StudentProfile = {
    ...current.profile,
    practicedMapIds: normalizePracticedMapIds([
      ...(current.profile.practicedMapIds ?? []),
      ...current.attempts.map((a) => a.regionId),
    ]),
    totalQuizzes: nextAttempts.length,
    totalScore: nextAttempts.reduce((sum, a) => sum + Math.max(0, a.score), 0),
    totalMaxScore: nextAttempts.reduce((sum, a) => sum + Math.max(0, a.maxScore), 0),
    totalCorrect: nextAttempts.reduce((sum, a) => sum + Math.max(0, a.correctCount), 0),
    totalQuestions: nextAttempts.reduce((sum, a) => sum + Math.max(0, a.totalQuestions), 0),
    totalTimeSeconds: nextAttempts.reduce((sum, a) => sum + Math.max(0, a.timeSeconds), 0),
  };
  try {
    localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(nextProfile));
    localStorage.setItem(LOCAL_ATTEMPTS_KEY, JSON.stringify(nextAttempts));
  } catch {
    // Ignore storage quota errors
  }
  return { profile: nextProfile, attempts: nextAttempts };
}

function generateAttemptId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `att_${ts}_${rand}`;
}

export function createAttemptId(): string {
  return generateAttemptId();
}

export async function ensureCloudProfile(user: User): Promise<StudentProfile> {
  const userPath = `users/${user.uid}`;
  const ref = doc(db, userPath);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: data.uid,
        displayName: data.displayName || sanitizeDisplayName(user.displayName || 'Student'),
        email: data.email || user.email || '',
        photoURL: data.photoURL || user.photoURL || undefined,
        studentClass: Number(data.studentClass) || 9,
        totalQuizzes: Number(data.totalQuizzes) || 0,
        totalScore: Number(data.totalScore) || 0,
        totalMaxScore: Number(data.totalMaxScore) || 0,
        totalCorrect: Number(data.totalCorrect) || 0,
        totalQuestions: Number(data.totalQuestions) || 0,
        totalTimeSeconds: Number(data.totalTimeSeconds) || 0,
        practicedMapIds: normalizePracticedMapIds(data.practicedMapIds),
      };
    }

    const displayName = sanitizeDisplayName(user.displayName || user.email?.split('@')[0] || 'Student');
    const photoURL = user.photoURL ? user.photoURL.slice(0, 500) : undefined;
    const payload: Record<string, unknown> = {
      uid: user.uid,
      displayName,
      email: (user.email || '').slice(0, 160),
      studentClass: 9,
      totalQuizzes: 0,
      totalScore: 0,
      totalMaxScore: 0,
      totalCorrect: 0,
      totalQuestions: 0,
      totalTimeSeconds: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoURL) {
      payload.photoURL = photoURL;
    }

    await setDoc(ref, payload);
    return {
      uid: user.uid,
      displayName,
      email: user.email || '',
      photoURL,
      studentClass: 9,
      totalQuizzes: 0,
      totalScore: 0,
      totalMaxScore: 0,
      totalCorrect: 0,
      totalQuestions: 0,
      totalTimeSeconds: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function updateCloudProfileDetails(
  userId: string,
  updates: { displayName: string; studentClass: number },
): Promise<void> {
  const userPath = `users/${userId}`;
  try {
    const cleanClass = Math.min(12, Math.max(7, Math.round(updates.studentClass)));
    await updateDoc(doc(db, userPath), {
      displayName: sanitizeDisplayName(updates.displayName),
      studentClass: cleanClass,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function updateCloudPracticedMapIds(
  userId: string,
  nextMapIds: string[],
): Promise<void> {
  const userPath = `users/${userId}`;
  try {
    const cleanIds = normalizePracticedMapIds(nextMapIds, 45);
    await updateDoc(doc(db, userPath), {
      practicedMapIds: cleanIds,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function fetchCloudAttempts(userId: string): Promise<QuizAttemptRecord[]> {
  const attemptsPath = `users/${userId}/attempts`;
  try {
    const q = query(
      collection(db, attemptsPath),
      where('userId', '==', userId),
      orderBy('completedAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const ts = data.completedAt?.toDate ? data.completedAt.toDate().toISOString() : new Date().toISOString();
      return {
        id: data.id || d.id,
        userId: data.userId,
        mode: data.mode === 'map' ? 'map' : 'mcq',
        regionId: String(data.regionId || 'india'),
        regionName: String(data.regionName || 'India'),
        subject: String(data.subject || 'Geography'),
        topic: String(data.topic || 'General'),
        classLevel: Number(data.classLevel ?? 0),
        score: Number(data.score || 0),
        maxScore: Number(data.maxScore || 0),
        correctCount: Number(data.correctCount || 0),
        firstTryCount: Number(data.firstTryCount || 0),
        totalQuestions: Number(data.totalQuestions || 0),
        accuracy: Number(data.accuracy || 0),
        timeSeconds: Number(data.timeSeconds || 0),
        completedAtIso: ts,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, attemptsPath);
  }
}

export async function recordCloudAttempt(
  userId: string,
  attempt: Omit<QuizAttemptRecord, 'userId' | 'completedAtIso'>,
): Promise<QuizAttemptRecord> {
  const userPath = `users/${userId}`;
  const attemptPath = `users/${userId}/attempts/${attempt.id}`;
  try {
    const batch = writeBatch(db);
    const attemptData = {
      id: attempt.id,
      userId,
      mode: attempt.mode,
      regionId: attempt.regionId.slice(0, 40),
      regionName: attempt.regionName.slice(0, 60),
      subject: attempt.subject.slice(0, 60),
      topic: attempt.topic.slice(0, 80),
      classLevel: Math.round(attempt.classLevel),
      score: Math.max(0, Math.min(attempt.maxScore, Math.round(attempt.score))),
      maxScore: Math.max(1, Math.min(5000, Math.round(attempt.maxScore))),
      correctCount: Math.max(0, Math.min(attempt.totalQuestions, Math.round(attempt.correctCount))),
      firstTryCount: Math.max(0, Math.min(attempt.correctCount, Math.round(attempt.firstTryCount))),
      totalQuestions: Math.max(1, Math.min(50, Math.round(attempt.totalQuestions))),
      accuracy: Math.max(0, Math.min(100, Math.round(attempt.accuracy))),
      timeSeconds: Math.max(0, Math.min(7200, Math.round(attempt.timeSeconds))),
      completedAt: serverTimestamp(),
    };

    batch.set(doc(db, attemptPath), attemptData);
    batch.update(doc(db, userPath), {
      totalQuizzes: increment(1),
      totalScore: increment(attemptData.score),
      totalMaxScore: increment(attemptData.maxScore),
      totalCorrect: increment(attemptData.correctCount),
      totalQuestions: increment(attemptData.totalQuestions),
      totalTimeSeconds: increment(attemptData.timeSeconds),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return {
      ...attemptData,
      completedAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, attemptPath);
  }
}

export async function deleteCloudAttempt(
  userId: string,
  attempt: Pick<QuizAttemptRecord, 'id' | 'score' | 'maxScore' | 'correctCount' | 'totalQuestions' | 'timeSeconds'>,
  currentTotals?: ProfileTotals,
): Promise<ProfileTotals | null> {
  const attemptPath = `users/${userId}/attempts/${attempt.id}`;
  const userPath = `users/${userId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, attemptPath));

    let nextTotals: ProfileTotals | null = null;
    if (currentTotals && currentTotals.totalQuizzes >= 1) {
      nextTotals = computeDecrementedProfileTotals(currentTotals, attempt);
      batch.update(doc(db, userPath), {
        totalQuizzes: nextTotals.totalQuizzes,
        totalScore: nextTotals.totalScore,
        totalMaxScore: nextTotals.totalMaxScore,
        totalCorrect: nextTotals.totalCorrect,
        totalQuestions: nextTotals.totalQuestions,
        totalTimeSeconds: nextTotals.totalTimeSeconds,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return nextTotals;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, attemptPath);
  }
}

/**
 * Deletes all cloud data for a signed-in student (quiz attempts, billing token doc, and profile).
 * Used for Play Store & privacy account deletion compliance.
 */
export async function deleteAllUserCloudData(userId: string): Promise<void> {
  const attemptsPath = `users/${userId}/attempts`;
  try {
    // Delete attempts in bounded chunks
    const q = query(collection(db, attemptsPath), where('userId', '==', userId), limit(200));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }

    // Delete billing token doc if present
    try {
      await deleteDoc(doc(db, 'users', userId, 'billing', 'subscription'));
    } catch {
      // Ignore if absent
    }

    // Delete main profile doc
    await deleteDoc(doc(db, 'users', userId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${userId}`);
  }
}
