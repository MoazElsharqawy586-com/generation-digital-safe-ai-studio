import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { entries, users } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, displayName?: string | null) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(displayName !== undefined ? { displayName } : {}),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getEntriesForFirebaseUid(uid: string) {
  try {
    return await db
      .select({
        id: entries.id,
        title: entries.title,
        content: entries.content,
        date: entries.date,
        createdAt: entries.createdAt,
      })
      .from(entries)
      .innerJoin(users, eq(entries.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(entries.createdAt));
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createEntryForFirebaseUid(
  uid: string,
  email: string,
  input: { title?: string | null; content: string; date: string; displayName?: string | null },
) {
  try {
    const userRecord = await getOrCreateUser(uid, email, input.displayName);
    if (!userRecord) {
      throw new Error('User record unavailable');
    }
    const inserted = await db
      .insert(entries)
      .values({
        userId: userRecord.id,
        title: input.title ?? null,
        content: input.content,
        date: input.date,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database insert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteEntryForFirebaseUid(uid: string, entryId: number) {
  try {
    const userRows = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    const userRecord = userRows[0];
    if (!userRecord) return false;
    const deleted = await db
      .delete(entries)
      .where(and(eq(entries.id, entryId), eq(entries.userId, userRecord.id)))
      .returning({ id: entries.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database delete failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
