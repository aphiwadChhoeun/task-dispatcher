import "server-only";
import { and, count, desc, eq, gt, isNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import {
  messageThreads,
  messages,
  tasks,
  threadReads,
  users,
  type TaskStatus,
} from "@/lib/db/schema";
import { unreadCountsForUser } from "@/features/tasks/queries";

export type TaskerConversation = {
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
};

/**
 * Every task thread that belongs to this tasker, ordered by the latest
 * message. Only threads that contain at least one message are returned so the
 * communication inbox stays free of empty placeholders.
 */
export async function listTaskerConversations(
  db: Db,
  orgId: string,
  taskerId: string,
  limit = 40,
): Promise<TaskerConversation[]> {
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
    })
    .from(messageThreads)
    .innerJoin(tasks, eq(tasks.id, messageThreads.taskId))
    .innerJoin(messages, eq(messages.id, lastMessageId))
    .leftJoin(users, eq(users.id, messages.senderId))
    .where(and(eq(messageThreads.orgId, orgId), eq(tasks.taskerId, taskerId)))
    .orderBy(desc(messages.createdAt))
    .limit(limit);

  const unread = await unreadCountsForUser(db, orgId, taskerId);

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
  }));
}

/** Unread messages across all of a tasker's task threads. */
export async function countUnreadMessagesForTasker(
  db: Db,
  orgId: string,
  taskerId: string,
): Promise<number> {
  const [row] = await db
    .select({ n: count(messages.id) })
    .from(messages)
    .innerJoin(messageThreads, eq(messages.threadId, messageThreads.id))
    .innerJoin(tasks, eq(tasks.id, messageThreads.taskId))
    .leftJoin(
      threadReads,
      and(
        eq(threadReads.threadId, messageThreads.id),
        eq(threadReads.userId, taskerId),
        eq(threadReads.orgId, orgId),
      ),
    )
    .where(
      and(
        eq(messageThreads.orgId, orgId),
        eq(tasks.taskerId, taskerId),
        ne(messages.senderId, taskerId),
        or(isNull(threadReads.lastReadAt), gt(messages.createdAt, threadReads.lastReadAt)),
      ),
    );

  return Number(row?.n ?? 0);
}
