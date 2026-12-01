import "server-only";
import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "@/lib/db";
import {
  announcementRecipients,
  announcements,
  memberships,
  users,
} from "@/lib/db/schema";

export async function listAnnouncementsForTasker(
  db: Db,
  orgId: string,
  userId: string,
  limit = 10,
  markRead = true,
) {
  const rows = await db
    .select({
      announcement: announcements,
      senderName: users.name,
      readAt: announcementRecipients.readAt,
    })
    .from(announcementRecipients)
    .innerJoin(announcements, eq(announcements.id, announcementRecipients.announcementId))
    .leftJoin(users, eq(announcements.senderId, users.id))
    .where(
      and(
        eq(announcements.orgId, orgId),
        eq(announcementRecipients.userId, userId),
        eq(announcementRecipients.orgId, orgId),
      ),
    )
    .orderBy(desc(announcements.createdAt))
    .limit(limit);

  if (markRead && rows.length > 0) {
    await db
      .update(announcementRecipients)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(announcementRecipients.userId, userId),
          eq(announcementRecipients.orgId, orgId),
          inArray(
            announcementRecipients.announcementId,
            rows.map((row) => row.announcement.id),
          ),
        ),
      );
  }

  return rows;
}

export async function countUnreadAnnouncements(
  db: Db,
  orgId: string,
  userId: string,
): Promise<number> {
  const [row] = await db
    .select({ n: count(announcementRecipients.announcementId) })
    .from(announcementRecipients)
    .where(
      and(
        eq(announcementRecipients.orgId, orgId),
        eq(announcementRecipients.userId, userId),
        isNull(announcementRecipients.readAt),
      ),
    );

  return Number(row?.n ?? 0);
}

export async function listAllTaskerRecipients(db: Db, orgId: string) {
  return db
    .select({ id: users.id, name: users.name })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.role, "tasker"),
        eq(memberships.status, "active"),
      ),
    )
    .orderBy(asc(users.name));
}
