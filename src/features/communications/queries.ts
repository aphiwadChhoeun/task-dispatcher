import "server-only";
import { and, desc, eq, gt, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import {
  announcements,
  communicationArchives,
  messageThreads,
  messages,
  tasks,
  users,
  type TaskStatus,
} from "@/lib/db/schema";
import { unreadCountsForUser } from "@/features/tasks/queries";

export type CommunicationView = "active" | "archived";

export type DispatcherAnnouncementRow = {
  announcement: typeof announcements.$inferSelect;
  senderName: string | null;
  recipients: number;
  readCount: number;
  fullyRead: boolean;
  archivedAt: Date | null;
};

export type DispatcherConversationRow = {
  threadId: string;
  taskId: string;
  taskTitle: string;
  taskStatus: TaskStatus;
  lastBody: string;
  lastSenderId: string | null;
  lastSenderName: string | null;
  lastMessageAt: Date;
  hasAttachment: boolean;
  unreadCount: number;
  archived: boolean;
};

const announcementRecipientCount = sql<number>`(
  SELECT count(*) FROM announcement_recipients ar
  WHERE ar.announcement_id = ${announcements.id}
)`;

const announcementReadCount = sql<number>`(
  SELECT count(*) FROM announcement_recipients ar
  WHERE ar.announcement_id = ${announcements.id} AND ar.read_at IS NOT NULL
)`;

/**
 * Broadcasts for the dispatcher console. `active` hides items this dispatcher
 * archived; `archived` shows only those items.
 */
export async function listDispatcherAnnouncements(
  db: Db,
  orgId: string,
  userId: string,
  options: { view?: CommunicationView; limit?: number } = {},
): Promise<DispatcherAnnouncementRow[]> {
  const view = options.view ?? "active";
  const limit = options.limit ?? 50;

  const rows = await db
    .select({
      announcement: announcements,
      senderName: users.name,
      recipients: announcementRecipientCount,
      readCount: announcementReadCount,
      archivedAt: communicationArchives.archivedAt,
    })
    .from(announcements)
    .leftJoin(users, eq(announcements.senderId, users.id))
    .leftJoin(
      communicationArchives,
      and(
        eq(communicationArchives.orgId, orgId),
        eq(communicationArchives.userId, userId),
        eq(communicationArchives.itemType, "announcement"),
        eq(communicationArchives.itemId, announcements.id),
      ),
    )
    .where(
      and(
        eq(announcements.orgId, orgId),
        view === "archived"
          ? isNotNull(communicationArchives.archivedAt)
          : isNull(communicationArchives.archivedAt),
      ),
    )
    .orderBy(desc(announcements.createdAt))
    .limit(limit);

  return rows.map((row) => {
    const recipients = Number(row.recipients);
    const readCount = Number(row.readCount);
    return {
      announcement: row.announcement,
      senderName: row.senderName,
      recipients,
      readCount,
      fullyRead: recipients > 0 && readCount >= recipients,
      archivedAt: row.archivedAt,
    };
  });
}

/**
 * Task conversations for the dispatcher console, newest activity first. An
 * archived conversation returns to the active feed when a newer message lands.
 */
export async function listDispatcherConversations(
  db: Db,
  orgId: string,
  userId: string,
  options: { view?: CommunicationView; limit?: number } = {},
): Promise<DispatcherConversationRow[]> {
  const view = options.view ?? "active";
  const limit = options.limit ?? 8;

  const lastMessageId = sql<string>`(
    SELECT m2.id FROM messages m2
    WHERE m2.thread_id = ${messageThreads.id}
    ORDER BY m2.created_at DESC, m2.id DESC
    LIMIT 1
  )`;

  const rows = await db
    .select({
      threadId: messageThreads.id,
      taskId: messageThreads.taskId,
      taskTitle: tasks.title,
      taskStatus: tasks.status,
      lastBody: messages.body,
      lastSenderId: messages.senderId,
      lastSenderName: users.name,
      lastMessageAt: messages.createdAt,
      lastAttachments: messages.attachments,
      archivedAt: communicationArchives.archivedAt,
    })
    .from(messageThreads)
    .innerJoin(tasks, eq(tasks.id, messageThreads.taskId))
    .innerJoin(messages, eq(messages.id, lastMessageId))
    .leftJoin(users, eq(users.id, messages.senderId))
    .leftJoin(
      communicationArchives,
      and(
        eq(communicationArchives.orgId, orgId),
        eq(communicationArchives.userId, userId),
        eq(communicationArchives.itemType, "message_thread"),
        eq(communicationArchives.itemId, messageThreads.id),
      ),
    )
    .where(
      and(
        eq(messageThreads.orgId, orgId),
        view === "archived"
          ? and(
              isNotNull(communicationArchives.archivedAt),
              lte(messages.createdAt, communicationArchives.archivedAt),
            )
          : or(
              isNull(communicationArchives.archivedAt),
              gt(messages.createdAt, communicationArchives.archivedAt),
            ),
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(limit);

  const unread = await unreadCountsForUser(db, orgId, userId);

  return rows.map((row) => ({
    threadId: row.threadId,
    taskId: row.taskId,
    taskTitle: row.taskTitle,
    taskStatus: row.taskStatus,
    lastBody: row.lastBody,
    lastSenderId: row.lastSenderId,
    lastSenderName: row.lastSenderName,
    lastMessageAt: row.lastMessageAt,
    hasAttachment: Boolean(row.lastAttachments),
    unreadCount: unread.get(row.taskId) ?? 0,
    archived: view === "archived",
  }));
}

/** Broadcast IDs where every recipient has read the announcement. */
export async function listArchivableAnnouncementIds(
  db: Db,
  orgId: string,
  userId: string,
): Promise<string[]> {
  const rows = await db
    .select({
      id: announcements.id,
      recipients: announcementRecipientCount,
      readCount: announcementReadCount,
    })
    .from(announcements)
    .leftJoin(
      communicationArchives,
      and(
        eq(communicationArchives.orgId, orgId),
        eq(communicationArchives.userId, userId),
        eq(communicationArchives.itemType, "announcement"),
        eq(communicationArchives.itemId, announcements.id),
      ),
    )
    .where(
      and(
        eq(announcements.orgId, orgId),
        isNull(communicationArchives.archivedAt),
      ),
    );

  return rows
    .filter((row) => {
      const recipients = Number(row.recipients);
      return recipients > 0 && Number(row.readCount) >= recipients;
    })
    .map((row) => row.id);
}

/** Threads with at least one message that the dispatcher has fully read. */
export async function listArchivableThreadIds(
  db: Db,
  orgId: string,
  userId: string,
): Promise<string[]> {
  const unread = await unreadCountsForUser(db, orgId, userId);
  const lastMessageId = sql<string>`(
    SELECT m2.id FROM messages m2
    WHERE m2.thread_id = ${messageThreads.id}
    ORDER BY m2.created_at DESC, m2.id DESC
    LIMIT 1
  )`;

  const rows = await db
    .select({ threadId: messageThreads.id, taskId: messageThreads.taskId })
    .from(messageThreads)
    .innerJoin(tasks, eq(tasks.id, messageThreads.taskId))
    .innerJoin(messages, eq(messages.id, lastMessageId))
    .leftJoin(
      communicationArchives,
      and(
        eq(communicationArchives.orgId, orgId),
        eq(communicationArchives.userId, userId),
        eq(communicationArchives.itemType, "message_thread"),
        eq(communicationArchives.itemId, messageThreads.id),
      ),
    )
    .where(
      and(
        eq(messageThreads.orgId, orgId),
        or(
          isNull(communicationArchives.archivedAt),
          gt(messages.createdAt, communicationArchives.archivedAt),
        ),
      ),
    );

  return rows
    .filter((row) => (unread.get(row.taskId) ?? 0) === 0)
    .map((row) => row.threadId);
}

export async function isAnnouncementFullyRead(
  db: Db,
  orgId: string,
  announcementId: string,
): Promise<boolean | null> {
  const [row] = await db
    .select({
      id: announcements.id,
      recipients: announcementRecipientCount,
      readCount: announcementReadCount,
    })
    .from(announcements)
    .where(and(eq(announcements.orgId, orgId), eq(announcements.id, announcementId)))
    .limit(1);

  if (!row) return null;
  const recipients = Number(row.recipients);
  return recipients > 0 && Number(row.readCount) >= recipients;
}

export async function isThreadFullyRead(
  db: Db,
  orgId: string,
  userId: string,
  threadId: string,
): Promise<boolean | null> {
  const [thread] = await db
    .select({ taskId: messageThreads.taskId })
    .from(messageThreads)
    .innerJoin(tasks, eq(tasks.id, messageThreads.taskId))
    .where(and(eq(messageThreads.orgId, orgId), eq(messageThreads.id, threadId)))
    .limit(1);

  if (!thread) return null;
  const unread = await unreadCountsForUser(db, orgId, userId);
  return (unread.get(thread.taskId) ?? 0) === 0;
}
