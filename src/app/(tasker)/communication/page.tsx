import type { Metadata } from "next";
import Link from "next/link";
import { Inbox, Megaphone, MessageSquare, ShieldAlert } from "lucide-react";
import { PageHeader, SectionHeading } from "@/components/ui/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/feedback";
import { ConversationInbox } from "@/features/messaging/components/conversation-inbox";
import { listTaskerConversations } from "@/features/messaging/queries";
import { listAnnouncementsForTasker } from "@/features/announcements/queries";
import { requireTasker } from "@/features/auth/session";
import { getDb } from "@/lib/db";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Communication" };
export const dynamic = "force-dynamic";

function Stat({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: number;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border bg-card px-3.5 py-3 shadow-card",
        highlight && value > 0 ? "border-primary/25" : "border-border/85",
      )}
    >
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-xl font-semibold tabular-nums tracking-[-0.02em]",
          highlight && value > 0 && "text-primary",
        )}
      >
        {value}
      </p>
    </div>
  );
}

export default async function CommunicationPage() {
  const { user } = await requireTasker();
  const db = getDb();
  const [announcements, conversations] = await Promise.all([
    listAnnouncementsForTasker(db, user.orgId, user.id, 30),
    listTaskerConversations(db, user.orgId, user.id),
  ]);

  const unreadBroadcasts = announcements.filter((row) => !row.readAt).length;
  const unreadMessages = conversations.reduce((total, item) => total + item.unreadCount, 0);
  const totalUnread = unreadBroadcasts + unreadMessages;

  const inbox = conversations.map((item) => ({
    taskId: item.taskId,
    taskTitle: item.taskTitle,
    taskStatus: item.taskStatus,
    lastBody: item.lastBody,
    lastSenderId: item.lastSenderId,
    lastSenderName: item.lastSenderName,
    lastMessageAt: item.lastMessageAt.toISOString(),
    hasAttachment: item.hasAttachment,
    unreadCount: item.unreadCount,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Communication"
        description={
          totalUnread > 0
            ? `${totalUnread} unread · broadcast messages, task comments, and conversations with dispatch in one place.`
            : "Broadcast messages, task comments, and every conversation with dispatch — in one place."
        }
        actions={
          <Link href="/my-tasks" className={buttonVariants({ variant: "outline", size: "sm", className: "whitespace-nowrap" })}>
            <Inbox className="size-4" aria-hidden />
            My tasks
          </Link>
        }
      />

      <div className="grid grid-cols-3 gap-2.5">
        <Stat label="Unread" value={totalUnread} highlight />
        <Stat label="Broadcasts" value={announcements.length} />
        <Stat label="Conversations" value={conversations.length} />
      </div>

      <section aria-labelledby="broadcasts-heading" className="space-y-2.5">
        <SectionHeading
          id="broadcasts-heading"
          title="Broadcast messages"
          action={
            <span className="text-xs tabular-nums text-muted-foreground">
              from dispatch
            </span>
          }
        />
        {announcements.length === 0 ? (
          <EmptyState
            title="No broadcasts yet"
            description="Announcements sent by dispatch to you will appear here."
            icon={<Megaphone className="size-7" aria-hidden />}
          />
        ) : (
          <div className="space-y-2.5">
            {announcements.map(({ announcement, senderName, readAt }) => (
              <div
                key={announcement.id}
                className="relative overflow-hidden rounded-2xl border border-border/85 bg-card p-4 shadow-card"
              >
                {!readAt ? (
                  <span
                    className="absolute inset-x-0 top-0 h-[2px] bg-[linear-gradient(90deg,var(--accent),transparent)]"
                    aria-hidden
                  />
                ) : null}
                <div className="flex items-start gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/[0.07] text-primary ring-1 ring-inset ring-primary/10">
                    <Megaphone className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{announcement.body}</p>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      {senderName ?? "Dispatch"} · {formatRelative(announcement.createdAt)}
                    </p>
                  </div>
                  {!readAt ? <Badge variant="default">New</Badge> : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="conversations-heading" className="space-y-2.5">
        <SectionHeading
          id="conversations-heading"
          title="Conversations with dispatch"
          action={
            <span className="text-xs tabular-nums text-muted-foreground">
              {conversations.length}
            </span>
          }
        />
        <ConversationInbox conversations={inbox} currentUserId={user.id} />
      </section>

      <div className="rounded-2xl border border-border/85 bg-muted/30 p-4 text-xs leading-relaxed text-muted-foreground">
        <p className="flex items-start gap-2">
          <MessageSquare className="mt-0.5 size-4 shrink-0" aria-hidden />
          Messages stay attached to the task they belong to, so dispatch always has the job
          context. Open a conversation above to reply or share a photo.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/my-grievances" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <ShieldAlert className="size-4" aria-hidden />
            My grievances
          </Link>
        </div>
      </div>
    </div>
  );
}
