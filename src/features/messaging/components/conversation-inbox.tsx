"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronRight,
  Loader2,
  MessageSquare,
  Paperclip,
} from "lucide-react";
import { Alert, EmptyState } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badges";
import { MessageThread } from "@/features/messaging/components/message-thread";
import type { Conversation } from "@/features/messaging/types";
import type { TaskStatus } from "@/lib/db/schema";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

export type InboxConversation = {
  taskId: string;
  taskTitle: string;
  taskStatus: TaskStatus;
  lastBody: string;
  lastSenderId: string | null;
  lastSenderName: string | null;
  lastMessageAt: string;
  hasAttachment: boolean;
  unreadCount: number;
};

function preview(item: InboxConversation): string {
  const text = item.lastBody.trim().replace(/\s+/g, " ");
  if (!text) return item.hasAttachment ? "Sent an attachment" : "No messages yet";
  return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

export function ConversationInbox({
  conversations,
  currentUserId,
}: {
  conversations: InboxConversation[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Record<string, Conversation>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<Set<string>>(() => new Set());

  if (conversations.length === 0) {
    return (
      <EmptyState
        title="No conversations yet"
        description="Conversations with dispatch are attached to your tasks. Open a task to ask a question or share an update."
        icon={<MessageSquare className="size-7" aria-hidden />}
        action={
          <Link
            href="/my-tasks"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            Go to my tasks
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        }
      />
    );
  }

  const load = async (taskId: string, hadUnread = false) => {
    setLoadingId(taskId);
    setError(null);
    try {
      const response = await fetch(`/api/v1/tasks/${taskId}/messages`, { cache: "no-store" });
      const data = (await response.json().catch(() => null)) as
        | Conversation
        | { error?: string }
        | null;
      if (!response.ok) {
        throw new Error(
          (data as { error?: string } | null)?.error ?? "Could not load this conversation",
        );
      }
      setLoaded((previous) => ({ ...previous, [taskId]: data as Conversation }));
      if (hadUnread) router.refresh();
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Could not load this conversation",
      );
    } finally {
      setLoadingId(null);
    }
  };

  const toggle = (taskId: string) => {
    if (openTaskId === taskId) {
      setOpenTaskId(null);
      return;
    }
    setOpenTaskId(taskId);
    setOpened((previous) => {
      if (previous.has(taskId)) return previous;
      const next = new Set(previous);
      next.add(taskId);
      return next;
    });
    if (!loaded[taskId]) {
      const item = conversations.find((conversation) => conversation.taskId === taskId);
      void load(taskId, (item?.unreadCount ?? 0) > 0);
    }
  };

  return (
    <div className="space-y-2.5">
      {error ? (
        <Alert variant="error" className="mb-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            {openTaskId ? (
              <button
                type="button"
                onClick={() => void load(openTaskId)}
                className="font-semibold underline underline-offset-2"
              >
                Try again
              </button>
            ) : null}
          </div>
        </Alert>
      ) : null}

      <ul className="space-y-2.5">
        {conversations.map((item) => {
          const open = openTaskId === item.taskId;
          const unread = opened.has(item.taskId) ? 0 : item.unreadCount;
          const sender = item.lastSenderId === currentUserId ? "You" : item.lastSenderName ?? "Dispatch";
          const conversation = loaded[item.taskId];

          return (
            <li
              key={item.taskId}
              className={cn(
                "overflow-hidden rounded-2xl border bg-card shadow-card transition-colors",
                unread > 0 ? "border-primary/25" : "border-border/85",
              )}
            >
              <button
                type="button"
                onClick={() => toggle(item.taskId)}
                aria-expanded={open}
                aria-controls={`conversation-${item.taskId}`}
                className="flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/40"
              >
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/[0.07] text-primary ring-1 ring-inset ring-primary/10">
                  <MessageSquare className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold">{item.taskTitle}</span>
                    {unread > 0 ? <Badge>{unread} new</Badge> : null}
                  </span>
                  <span className="flex items-baseline gap-1 text-xs text-muted-foreground">
                    <span className="shrink-0 font-medium text-foreground/70">{sender}:</span>
                    <span className="min-w-0 flex-1 truncate">{preview(item)}</span>
                    {item.hasAttachment ? (
                      <Paperclip className="size-3 shrink-0" aria-hidden />
                    ) : null}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                    <StatusBadge status={item.taskStatus} className="px-2 py-0 text-[10px]" />
                    <span>{formatRelative(item.lastMessageAt)}</span>
                  </span>
                </span>
                <ChevronDown
                  className={cn(
                    "mt-1.5 size-4 shrink-0 text-muted-foreground transition-transform",
                    open && "rotate-180",
                  )}
                  aria-hidden
                />
              </button>

              {open ? (
                <div
                  id={`conversation-${item.taskId}`}
                  className="border-t border-border/70 px-3 pb-3.5 pt-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2 px-1">
                    <span className="text-[11px] text-muted-foreground">Task conversation</span>
                    <Link
                      href={`/my-tasks/${item.taskId}#messages`}
                      className="inline-flex min-h-8 items-center gap-0.5 text-[11px] font-semibold text-primary hover:underline"
                    >
                      Open task
                      <ChevronRight className="size-3" aria-hidden />
                    </Link>
                  </div>
                  {loadingId === item.taskId ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      Loading conversation…
                    </div>
                  ) : conversation ? (
                    <MessageThread taskId={item.taskId} initial={conversation} />
                  ) : (
                    <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                      {error ? "Conversation unavailable." : "Loading conversation…"}
                    </div>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
