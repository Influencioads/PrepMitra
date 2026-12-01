import type { AuthSession } from '@prepmitra/shared';
import {
  DEFAULT_SETTINGS, DEMO_PROFILE, EMPTY_PROFILE, SEED_NOTIFICATIONS, SEED_SUBSCRIPTION, createSeedHistory, createSeedInterview,
  createSeedPracticeLog,
} from '@prepmitra/shared';
import { useAuthStore } from './authStore';
import { useExamStore } from './examStore';
import { useInterviewStore } from './interviewStore';
import { useNotificationStore } from './notificationStore';
import { useProfileStore } from './profileStore';
import { NEW_USER_SUBSCRIPTION, useSubscriptionStore } from './subscriptionStore';
import { syncFromBackend } from './sync';
import { USE_MOCK } from '@/services/mock';
import { clearCatalogCache } from '@/services/backend';

/**
 * Signs the user in and prepares local demo data (same rules as the web app).
 * Returning users get seeded history; new sign-ups start empty with a free
 * trial. Data already on this device for the same user is kept.
 */
export function signInWithDemoData(session: AuthSession) {
  const uid = session.user.id;
  if (!USE_MOCK) {
    // Live API: start from empty stores for a new owner, then load everything from the backend.
    if (useProfileStore.getState().ownerId !== uid) {
      useProfileStore.getState().reset(uid, EMPTY_PROFILE, DEFAULT_SETTINGS);
      useExamStore.getState().reset(uid, [], []);
      useInterviewStore.getState().reset(uid, [], []);
      useSubscriptionStore.getState().reset(uid, NEW_USER_SUBSCRIPTION);
      useNotificationStore.getState().reset(uid, []);
    }
    useAuthStore.getState().signIn(session);
    void syncFromBackend();
    return;
  }
  if (useProfileStore.getState().ownerId !== uid) {
    if (session.isNewUser) {
      useProfileStore.getState().reset(uid, EMPTY_PROFILE, DEFAULT_SETTINGS);
      useExamStore.getState().reset(uid, [], []);
      useInterviewStore.getState().reset(uid, [], []);
      useSubscriptionStore.getState().reset(uid, NEW_USER_SUBSCRIPTION);
      useNotificationStore.getState().reset(uid, [
        {
          id: 'welcome',
          type: 'system',
          title: 'Welcome to PrepMithra',
          read: false,
          createdAt: new Date().toISOString(),
          body: 'Your free 30-minute mini mock is ready. Finish your profile and start practising.',
          link: '/exams/general-aptitude',
        },
      ]);
    } else {
      const { attempts, reports } = createSeedHistory();
      const interview = createSeedInterview();
      useProfileStore.getState().reset(uid, DEMO_PROFILE, DEFAULT_SETTINGS);
      useExamStore.getState().reset(uid, attempts, reports, createSeedPracticeLog());
      useInterviewStore.getState().reset(uid, [interview.session], [interview.report]);
      useSubscriptionStore.getState().reset(uid, SEED_SUBSCRIPTION);
      useNotificationStore.getState().reset(uid, SEED_NOTIFICATIONS);
    }
  }
  // Sign in last so route guards flip only after the data is in place.
  useAuthStore.getState().signIn(session);
}

/** Clears every demo store on this device (used by "Delete account"). */
export async function wipeLocalData() {
  await Promise.all([
    ...[useProfileStore, useExamStore, useInterviewStore, useSubscriptionStore, useNotificationStore].map((store) =>
      store.persist.clearStorage(),
    ),
    clearCatalogCache(),
  ]);
  useProfileStore.setState({ ownerId: null, profile: EMPTY_PROFILE, settings: DEFAULT_SETTINGS, draft: null });
  useExamStore.setState({ ownerId: null, attempts: {}, reports: {}, practiceLog: {} });
  useInterviewStore.setState({ ownerId: null, sessions: {}, reports: {} });
  useSubscriptionStore.setState({ ownerId: null, sub: NEW_USER_SUBSCRIPTION, orders: [] });
  useNotificationStore.setState({ ownerId: null, items: [] });
  useAuthStore.getState().signOut();
}
