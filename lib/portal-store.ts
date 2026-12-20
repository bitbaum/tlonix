import { and, asc, count, eq } from "drizzle-orm";
import { getDb, type Database } from "@/lib/db/client";
import { librarySaved, profiles } from "@/lib/db/schema";
import { DEFAULT_MACHINE_PREFS, normaliseMachinePrefs, type MachinePrefs } from "@/lib/profile";

/** What the portal keeps for one person, beside the account itself. */
export interface Profile {
  avatarInitial: string | null;
  languages: string[];
  preferences: MachinePrefs;
}

export interface SavedWork {
  workId: string;
  savedAt: string;
}

export interface PortalStore {
  profile(userId: string): Promise<Profile>;
  saveProfile(userId: string, profile: Profile): Promise<void>;
  saved(userId: string): Promise<SavedWork[]>;
  countSaved(userId: string): Promise<number>;
  /** Saving twice is saving once; removing what is not there is fine. */
  setSaved(userId: string, workId: string, saved: boolean): Promise<void>;
}

export const EMPTY_PROFILE: Profile = {
  avatarInitial: null,
  languages: [],
  preferences: { ...DEFAULT_MACHINE_PREFS },
};

/**
 * The portal's rows in Postgres (drizzle/0001_portal.sql). Each table hangs
 * off `users.id` with ON DELETE CASCADE: deleting the account deletes these
 * in the same statement, so nothing here has a delete of its own.
 */
export function postgresPortalStore(db: () => Database = getDb): PortalStore {
  return {
    async profile(userId) {
      const [row] = await db()
        .select({
          avatarInitial: profiles.avatarInitial,
          languages: profiles.languages,
          preferences: profiles.preferences,
        })
        .from(profiles)
        .where(eq(profiles.userId, userId))
        .limit(1);
      if (!row) return { ...EMPTY_PROFILE, preferences: { ...DEFAULT_MACHINE_PREFS } };
      return {
        avatarInitial: row.avatarInitial,
        languages: row.languages,
        preferences: normaliseMachinePrefs(row.preferences) ?? { ...DEFAULT_MACHINE_PREFS },
      };
    },
    async saveProfile(userId, { avatarInitial, languages, preferences }) {
      await db()
        .insert(profiles)
        .values({ userId, avatarInitial, languages, preferences })
        .onConflictDoUpdate({
          target: profiles.userId,
          set: { avatarInitial, languages, preferences, updatedAt: new Date() },
        });
    },
    async saved(userId) {
      const rows = await db()
        .select({ workId: librarySaved.workId, savedAt: librarySaved.savedAt })
        .from(librarySaved)
        .where(eq(librarySaved.userId, userId))
        .orderBy(asc(librarySaved.savedAt));
      return rows.map((r) => ({ workId: r.workId, savedAt: r.savedAt.toISOString() }));
    },
    async countSaved(userId) {
      const [row] = await db()
        .select({ n: count() })
        .from(librarySaved)
        .where(eq(librarySaved.userId, userId));
      return row?.n ?? 0;
    },
    async setSaved(userId, workId, saved) {
      if (saved) {
        await db().insert(librarySaved).values({ userId, workId }).onConflictDoNothing();
      } else {
        await db()
          .delete(librarySaved)
          .where(and(eq(librarySaved.userId, userId), eq(librarySaved.workId, workId)));
      }
    },
  };
}
