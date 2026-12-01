import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  ClipboardList,
  MapPin,
  Megaphone,
  MessageSquare,
  Plus,
  ShieldAlert,
  Users,
} from "lucide-react";
import { PageHeader, SectionHeading } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { StatusBadge } from "@/components/status-badges";
import {
  ArchiveItemButton,
  ArchiveReadButton,
} from "@/features/communications/components/archive-forms";
import {
  listArchivableAnnouncementIds,
  listArchivableThreadIds,
  listDispatcherAnnouncements,
  listDispatcherConversations,
} from "@/features/communications/queries";
import { TaskFiltersBar } from "@/features/tasks/components/task-filters";
import { TaskKanban } from "@/features/tasks/components/task-kanban";
import { TaskList } from "@/features/tasks/components/task-card";
import { LiveMap } from "@/features/location/components/live-map";
import { GrievanceCard } from "@/features/grievances/components/grievance-card";
import { requireDispatcher } from "@/features/auth/session";
import { getDb } from "@/lib/db";
import {
  getDashboardStats,
  listActiveTasksForMap,
  listPresence,
  listTaskerOptions,
  listTasks,
  unreadCountsForUser,
} from "@/features/tasks/queries";
import { taskFiltersFromSearchParams, taskFiltersToQuery } from "@/features/tasks/schemas";
import { listGrievances } from "@/features/grievances/queries";
import { formatDateTime, formatRelative } from "@/lib/format";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, organization } = await requireDispatcher();
  const params = await searchParams;
  const filters = taskFiltersFromSearchParams(params);
  const view = filters.view ?? "kanban";
  const db = getDb();

  const [
    tasks,
    taskers,
    presence,
    stats,
    unread,
    openGrievances,
    broadcasts,
    conversations,
    archivableBroadcastIds,
    archivableThreadIds,
  ] = await Promise.all([
    listTasks(db, user.orgId, { ...filters, view }),
    listTaskerOptions(db, user.orgId),
    listPresence(db, user.orgId),
    getDashboardStats(db, user.orgId),
    unreadCountsForUser(db, user.orgId, user.id),
    listGrievances(db, user.orgId, { status: "open_queue" }),
    listDispatcherAnnouncements(db, user.orgId, user.id, { limit: 4 }),
    listDispatcherConversations(db, user.orgId, user.id, { limit: 4 }),
    listArchivableAnnouncementIds(db, user.orgId, user.id),
    listArchivableThreadIds(db, user.orgId, user.id),
  ]);
  const archivableCount = archivableBroadcastIds.length + archivableThreadIds.length;

  const conversationPreview = (body: string, hasAttachment: boolean) => {
    const text = body.trim().replace(/\s+/g, " ");
    if (!text) return hasAttachment ? "Sent an attachment" : "No message text";
    return text.length > 110 ? `${text.slice(0, 107)}…` : text;
  };

  const activeTasks = await listActiveTasksForMap(db, user.orgId);
  const mapTasks = activeTasks
    .filter((row) => row.task.lat != null && row.task.lng != null)
    .map((row) => ({
      id: row.task.id,
      title: row.task.title,
      status: row.task.status,
      priority: row.task.priority,
      taskerId: row.task.taskerId,
      lat: row.task.lat as number,
      lng: row.task.lng as number,
      addressCity: row.task.addressCity,
      addressStreet: row.task.addressStreet,
    }));

  const statCards = [
    {
      label: "Active tasks",
      value: (stats.byStatus.assigned ?? 0) + (stats.byStatus.accepted ?? 0) + (stats.byStatus.en_route ?? 0) + (stats.byStatus.in_progress ?? 0) + (stats.byStatus.on_hold ?? 0),
      icon: ClipboardList,
      href: "/tasks?status=active",
    },
    {
      label: "In the field",
      value: (stats.byStatus.en_route ?? 0) + (stats.byStatus.in_progress ?? 0),
      icon: Activity,
      href: "/tasks?status=in_progress",
    },
    {
      label: "Sharing location",
      value: stats.sharingNow,
      icon: MapPin,
      href: "/live",
    },
    {
      label: "Open grievances",
      value: stats.openGrievances,
      icon: ShieldAlert,
      href: "/grievances?status=open_queue",
    },
    {
      label: "Active taskers",
      value: stats.activeTaskers,
      icon: Users,
      href: "/taskers",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dispatch console"
        title="Today at a glance"
        description={formatDateTime(new Date())}
        actions={
          <Link href="/tasks/new" className={buttonVariants()}>
            <Plus className="size-4" aria-hidden />
            New task
          </Link>
        }
      />

      {taskers.length === 0 ? (
        <Card className="border-primary/20 bg-primary/[0.035]">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/[0.09] text-primary ring-1 ring-inset ring-primary/15">
                <Users className="size-4" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-semibold">Welcome to {organization.name}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Invite your first tasker so you can assign work and start tracking the field.
                </p>
              </div>
            </div>
            <Link href="/taskers" className={buttonVariants({ size: "sm", className: "shrink-0" })}>
              Invite a tasker
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {statCards.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link
              key={stat.label}
              href={stat.href}
              className="group relative overflow-hidden rounded-2xl border border-border/85 bg-card p-4 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-lift"
            >
              <span className="stat-sheen absolute inset-0" aria-hidden />
              <div className="relative flex items-start justify-between gap-2">
                <span className="flex size-9 items-center justify-center rounded-xl bg-primary/[0.07] text-primary ring-1 ring-inset ring-primary/10">
                  <Icon className="size-4" aria-hidden />
                </span>
              </div>
              <p className="relative mt-4 text-[1.75rem] font-semibold leading-none tracking-[-0.03em] tabular-nums">
                {stat.value}
              </p>
              <p className="relative mt-1.5 text-xs font-medium text-muted-foreground">
                {stat.label}
              </p>
            </Link>
          );
        })}
      </div>

      <section aria-labelledby="communications-heading" className="space-y-3">
        <SectionHeading
          id="communications-heading"
          title="Communications"
          action={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Link
                href="/announcements?view=archived"
                title="Archived broadcasts"
                className="text-xs font-semibold text-primary hover:underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center"
              >
                View archive
              </Link>
              <ArchiveReadButton count={archivableCount} />
            </div>
          }
        />
        <div className="grid gap-2.5 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2.5">
              <CardTitle className="flex items-center gap-2">
                <span className="flex size-7 items-center justify-center rounded-lg bg-primary/[0.07] text-primary ring-1 ring-inset ring-primary/10">
                  <Megaphone className="size-3.5" aria-hidden />
                </span>
                Broadcasts
              </CardTitle>
              <Link
                href="/announcements"
                className="text-[11px] font-semibold text-primary hover:underline"
              >
                Manage
              </Link>
            </CardHeader>
            <CardContent className="space-y-2 pt-0">
              {broadcasts.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border bg-card/40 px-3 py-4 text-xs text-muted-foreground">
                  No broadcasts to review.
                </p>
              ) : (
                broadcasts.map((row) => {
                  const readLabel =
                    row.recipients === 0
                      ? "No recipients"
                      : row.fullyRead
                        ? "Read by all"
                        : `${row.readCount}/${row.recipients} read`;
                  return (
                    <div
                      key={row.announcement.id}
                      className="rounded-xl border border-border/70 bg-muted/20 p-3"
                    >
                      <p className="line-clamp-2 text-sm leading-relaxed">
                        {row.announcement.body}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-muted-foreground">
                          {row.senderName ?? "Dispatch"} ·{" "}
                          {formatRelative(row.announcement.createdAt)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={row.fullyRead ? "muted" : "default"}>{readLabel}</Badge>
                          {row.fullyRead ? (
                            <ArchiveItemButton kind="announcement" id={row.announcement.id} />
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2.5">
              <CardTitle className="flex items-center gap-2">
                <span className="flex size-7 items-center justify-center rounded-lg bg-primary/[0.07] text-primary ring-1 ring-inset ring-primary/10">
                  <MessageSquare className="size-3.5" aria-hidden />
                </span>
                Messages
              </CardTitle>
              <Link href="/tasks" className="text-[11px] font-semibold text-primary hover:underline">
                Tasks
              </Link>
            </CardHeader>
            <CardContent className="space-y-2 pt-0">
              {conversations.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border bg-card/40 px-3 py-4 text-xs text-muted-foreground">
                  No task conversations yet.
                </p>
              ) : (
                conversations.map((row) => (
                  <div
                    key={row.threadId}
                    className="rounded-xl border border-border/70 bg-muted/20 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/tasks/${row.taskId}`} className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{row.taskTitle}</p>
                        <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                          <span className="font-medium text-foreground/70">
                            {row.lastSenderName ?? "Dispatch"}:
                          </span>{" "}
                          {conversationPreview(row.lastBody, row.hasAttachment)}
                        </p>
                      </Link>
                      {row.unreadCount > 0 ? (
                        <Badge>{row.unreadCount} new</Badge>
                      ) : (
                        <ArchiveItemButton kind="message_thread" id={row.threadId} />
                      )}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <StatusBadge
                        status={row.taskStatus}
                        className="px-2 py-0 text-[10px]"
                      />
                      <span>{formatRelative(row.lastMessageAt)}</span>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </section>

      <section aria-labelledby="live-heading">
        <SectionHeading
          id="live-heading"
          title="Live field map"
          action={
            <Link href="/live" className="text-xs font-semibold text-primary hover:underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
              Full map
            </Link>
          }
        />
        <div className="overflow-hidden rounded-2xl shadow-card">
          <LiveMap initialPresence={presence} tasks={mapTasks} />
        </div>
      </section>

      <section aria-labelledby="tasks-heading" className="space-y-3">
        <SectionHeading
          id="tasks-heading"
          title="Tasks"
          action={
            <div className="flex rounded-lg border border-border/80 bg-muted/60 p-0.5 text-xs font-medium">
              <Link
                href={`/dashboard${taskFiltersToQuery(filters, "kanban")}`}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  view === "kanban"
                    ? "bg-card text-foreground shadow-[0_1px_2px_rgb(18_26_22/0.08)]"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Kanban
              </Link>
              <Link
                href={`/dashboard${taskFiltersToQuery(filters, "list")}`}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  view === "list"
                    ? "bg-card text-foreground shadow-[0_1px_2px_rgb(18_26_22/0.08)]"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                List
              </Link>
            </div>
          }
        />

        <TaskFiltersBar action="/dashboard" filters={filters} taskers={taskers} view={view} />

        {tasks.length === 0 ? (
          <EmptyState
            title="No tasks match these filters"
            description="Try clearing filters or create a new task."
            action={
              <Link href="/tasks/new" className={buttonVariants({ size: "sm" })}>
                Create task
              </Link>
            }
          />
        ) : view === "list" ? (
          <TaskList tasks={tasks} unread={unread} hrefBase="/tasks" />
        ) : (
          <TaskKanban tasks={tasks} />
        )}
      </section>

      <section aria-labelledby="grievances-heading">
        <SectionHeading
          id="grievances-heading"
          title="Grievance queue"
          action={
            <Link href="/grievances" className="text-xs font-semibold text-primary hover:underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
              View queue
            </Link>
          }
        />
        {openGrievances.length === 0 ? (
          <Card>
            <CardContent className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
              <ShieldAlert className="size-4" aria-hidden />
              No open grievances.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {openGrievances.slice(0, 4).map((row) => (
              <GrievanceCard key={row.grievance.id} row={row} href={`/grievances/${row.grievance.id}`} />
            ))}
          </div>
        )}
      </section>

      <Card className="stat-sheen">
        <CardHeader className="pb-2">
          <CardTitle>Quick actions</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Link href="/announcements" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Send a broadcast
          </Link>
          <Link href="/taskers" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Manage taskers
          </Link>
          <Link href="/live" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Open live map
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
