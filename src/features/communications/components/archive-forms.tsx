"use client";

import { Archive, ArchiveRestore } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  archiveCommunicationAction,
  archiveReadCommunicationsAction,
  unarchiveCommunicationAction,
} from "@/features/communications/actions";

type ItemKind = "announcement" | "message_thread";

export function ArchiveReadButton({ count }: { count: number }) {
  return (
    <form action={archiveReadCommunicationsAction}>
      <SubmitButton
        variant="outline"
        size="sm"
        pendingLabel="Archiving…"
        disabled={count === 0}
        title={
          count === 0
            ? "Nothing read to archive"
            : `Archive ${count} read item${count === 1 ? "" : "s"}`
        }
      >
        <Archive className="size-4" aria-hidden />
        Archive read{count > 0 ? ` (${count})` : ""}
      </SubmitButton>
    </form>
  );
}

export function ArchiveItemButton({ kind, id }: { kind: ItemKind; id: string }) {
  return (
    <form action={archiveCommunicationAction}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <SubmitButton
        variant="ghost"
        size="sm"
        pendingLabel="Archiving…"
        className="h-8 min-h-8 px-2 text-[11px] text-muted-foreground"
        title="Archive this item"
      >
        <Archive className="size-3.5" aria-hidden />
        Archive
      </SubmitButton>
    </form>
  );
}

export function UnarchiveButton({ kind, id }: { kind: ItemKind; id: string }) {
  return (
    <form action={unarchiveCommunicationAction}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <SubmitButton
        variant="ghost"
        size="sm"
        pendingLabel="Restoring…"
        className="h-8 min-h-8 px-2 text-[11px] text-muted-foreground"
        title="Return this item to the active feed"
      >
        <ArchiveRestore className="size-3.5" aria-hidden />
        Unarchive
      </SubmitButton>
    </form>
  );
}
