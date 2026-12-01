import type { Metadata } from "next";
import Link from "next/link";
import { Megaphone } from "lucide-react";
import { PageHeader, SectionHeading } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AnnouncementForm } from "@/features/announcements/components/announcement-form";
import {
  ArchiveItemButton,
  UnarchiveButton,
} from "@/features/communications/components/archive-forms";
import { listDispatcherAnnouncements } from "@/features/communications/queries";
import { listAllTaskerRecipients } from "@/features/announcements/queries";
import { requireDispatcher } from "@/features/auth/session";
import { getDb } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Broadcasts" };
export const dynamic = "force-dynamic";

const VIEWS = [
  { key: "active", label: "Active", href: "/announcements" },
  { key: "archived", label: "Archived", href: "/announcements?view=archived" },
] as const;

export default async function AnnouncementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user } = await requireDispatcher();
  const params = await searchParams;
  const view = params.view === "archived" ? "archived" : "active";
  const db = getDb();
  const [taskers, announcements] = await Promise.all([
    listAllTaskerRecipients(db, user.orgId),
    listDispatcherAnnouncements(db, user.orgId, user.id, { view, limit: 50 }),
  ]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Broadcasts"
        description={
          view === "archived"
            ? "Broadcasts you archived. Restore one to put it back on the dashboard feed."
            : "Send a short announcement to all or selected taskers. Read broadcasts can be archived to keep the dashboard focused."
        }
      />

      {view === "active" ? (
        <Card className="stat-sheen">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-lg bg-primary/[0.07] text-primary ring-1 ring-inset ring-primary/10">
                <Megaphone className="size-3.5" aria-hidden />
              </span>
              New announcement
            </CardTitle>
          </CardHeader>
          <CardContent>
            <AnnouncementForm taskers={taskers} />
          </CardContent>
        </Card>
      ) : null}

      <section className="space-y-2.5">
        <SectionHeading
          title={view === "archived" ? "Archived broadcasts" : "Recent broadcasts"}
          action={
            <div className="inline-flex rounded-lg border border-border/80 bg-muted/60 p-0.5 text-xs font-medium">
              {VIEWS.map((tab) => (
                <Link
                  key={tab.key}
                  href={tab.href}
                  aria-current={view === tab.key ? "page" : undefined}
                  className={cn(
                    "rounded-md px-3 py-1.5 transition-colors",
                    view === tab.key
                      ? "bg-card text-foreground shadow-[0_1px_2px_rgb(18_26_22/0.08)]"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab.label}
                </Link>
              ))}
            </div>
          }
        />
        {announcements.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border bg-card/40 px-4 py-5 text-sm text-muted-foreground">
            {view === "archived"
              ? "Nothing archived yet. Read broadcasts you archive from the dashboard appear here."
              : "No announcements sent yet."}
          </p>
        ) : (
          <div className="space-y-2.5">
            {announcements.map(({ announcement, senderName, recipients, readCount, fullyRead }) => {
              const readLabel =
                recipients === 0
                  ? "No recipients"
                  : fullyRead
                    ? "Read by all"
                    : `${readCount}/${recipients} read`;

              return (
                <Card key={announcement.id}>
                  <CardContent className="p-4">
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">
                      {announcement.body}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] text-muted-foreground">
                        {senderName ?? "Dispatch"} · {formatDateTime(announcement.createdAt)} ·{" "}
                        {recipients} recipient{recipients === 1 ? "" : "s"}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <Badge variant={fullyRead ? "muted" : "default"}>{readLabel}</Badge>
                        {view === "archived" ? (
                          <UnarchiveButton kind="announcement" id={announcement.id} />
                        ) : fullyRead ? (
                          <ArchiveItemButton kind="announcement" id={announcement.id} />
                        ) : null}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
