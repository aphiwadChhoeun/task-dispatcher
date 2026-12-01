"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { assertSameOrigin } from "@/lib/csrf";
import { getDb } from "@/lib/db";
import { communicationArchives } from "@/lib/db/schema";
import { AppError, NotFoundError } from "@/lib/errors";
import { requireDispatcher } from "@/features/auth/session";
import {
  isAnnouncementFullyRead,
  isThreadFullyRead,
  listArchivableAnnouncementIds,
  listArchivableThreadIds,
} from "./queries";

const itemSchema = z.object({
  kind: z.enum(["announcement", "message_thread"]),
  id: z.string().trim().min(1).max(64),
});

type ItemKind = z.infer<typeof itemSchema>["kind"];

/** D1 caps bound parameters per statement, so seed archives in small chunks. */
const ARCHIVE_CHUNK_SIZE = 20;

function revalidateCommunicationViews(): void {
  revalidatePath("/dashboard");
  revalidatePath("/announcements");
}

async function archiveItem(
  orgId: string,
  userId: string,
  kind: ItemKind,
  itemId: string,
): Promise<void> {
  const db = getDb();
  const now = new Date();
  await db
    .insert(communicationArchives)
    .values({ orgId, userId, itemType: kind, itemId, archivedAt: now })
    .onConflictDoUpdate({
      target: [
        communicationArchives.userId,
        communicationArchives.itemType,
        communicationArchives.itemId,
      ],
      set: { archivedAt: now },
    });
}

async function archiveMany(
  orgId: string,
  userId: string,
  kind: ItemKind,
  itemIds: string[],
): Promise<void> {
  if (itemIds.length === 0) return;
  const db = getDb();
  const now = new Date();

  for (let index = 0; index < itemIds.length; index += ARCHIVE_CHUNK_SIZE) {
    const chunk = itemIds.slice(index, index + ARCHIVE_CHUNK_SIZE);
    await db
      .insert(communicationArchives)
      .values(
        chunk.map((itemId) => ({
          orgId,
          userId,
          itemType: kind,
          itemId,
          archivedAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: [
          communicationArchives.userId,
          communicationArchives.itemType,
          communicationArchives.itemId,
        ],
        set: { archivedAt: now },
      });
  }
}

/** Archive one read broadcast or conversation from the current dispatcher's feed. */
export async function archiveCommunicationAction(formData: FormData): Promise<void> {
  const parsed = itemSchema.safeParse({
    kind: formData.get("kind"),
    id: formData.get("id"),
  });
  if (!parsed.success) throw new AppError("Unknown communication item", 422);

  await assertSameOrigin();
  const { user } = await requireDispatcher();
  const db = getDb();

  const fullyRead =
    parsed.data.kind === "announcement"
      ? await isAnnouncementFullyRead(db, user.orgId, parsed.data.id)
      : await isThreadFullyRead(db, user.orgId, user.id, parsed.data.id);

  if (fullyRead === null) throw new NotFoundError("Communication item not found");
  if (!fullyRead) {
    throw new AppError("Only items that have been read can be archived", 422);
  }

  await archiveItem(user.orgId, user.id, parsed.data.kind, parsed.data.id);
  revalidateCommunicationViews();
}

/** Archive every read broadcast and conversation for the current dispatcher. */
export async function archiveReadCommunicationsAction(): Promise<void> {
  await assertSameOrigin();
  const { user } = await requireDispatcher();
  const db = getDb();

  const [announcementIds, threadIds] = await Promise.all([
    listArchivableAnnouncementIds(db, user.orgId, user.id),
    listArchivableThreadIds(db, user.orgId, user.id),
  ]);

  await archiveMany(user.orgId, user.id, "announcement", announcementIds);
  await archiveMany(user.orgId, user.id, "message_thread", threadIds);

  revalidateCommunicationViews();
}

/** Restore an archived item to the dispatcher feed. */
export async function unarchiveCommunicationAction(formData: FormData): Promise<void> {
  const parsed = itemSchema.safeParse({
    kind: formData.get("kind"),
    id: formData.get("id"),
  });
  if (!parsed.success) throw new AppError("Unknown communication item", 422);

  await assertSameOrigin();
  const { user } = await requireDispatcher();
  const db = getDb();

  await db
    .delete(communicationArchives)
    .where(
      and(
        eq(communicationArchives.orgId, user.orgId),
        eq(communicationArchives.userId, user.id),
        eq(communicationArchives.itemType, parsed.data.kind),
        eq(communicationArchives.itemId, parsed.data.id),
      ),
    );

  revalidateCommunicationViews();
}
