import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database.types";
import type { RecordSessionInput } from "@/lib/types/domain";
import { recordStudySession, updateStudySession, deleteStudySession } from "@/lib/data/study";
import { idbAvailable, idbGetAll, idbPut, idbDelete, idbGet } from "@/lib/offline/db";

type Client = SupabaseClient<Database>;

/** A write made offline, replayed verbatim on reconnect. */
export type OutboxOp =
  | { id: string; kind: "record"; createdAt: number; clientId: string; input: RecordSessionInput }
  | { id: string; kind: "update"; createdAt: number; sessionId: string; input: RecordSessionInput }
  | { id: string; kind: "delete"; createdAt: number; sessionId: string };

export async function enqueue(op: OutboxOp): Promise<void> {
  if (!idbAvailable()) return;
  await idbPut("outbox", op);
}

export async function outboxCount(): Promise<number> {
  if (!idbAvailable()) return 0;
  return (await idbGetAll<OutboxOp>("outbox")).length;
}

/** Replay queued ops in order. Idempotent server-side: records carry a
 *  client id, deletes no-op when already gone (see 04_offline_review.sql).
 *  Stops on the first failure and leaves the rest queued. */
export async function flushOutbox(supabase: Client): Promise<{ synced: number; remaining: number }> {
  if (!idbAvailable()) return { synced: 0, remaining: 0 };
  const ops = (await idbGetAll<OutboxOp>("outbox")).sort((a, b) => a.createdAt - b.createdAt);
  let synced = 0;
  for (const op of ops) {
    try {
      if (op.kind === "record") {
        await recordStudySession(supabase, op.input, op.clientId);
      } else if (op.kind === "update") {
        await updateStudySession(supabase, op.sessionId, op.input);
      } else {
        await deleteStudySession(supabase, op.sessionId);
      }
      await idbDelete("outbox", op.id);
      synced++;
    } catch {
      // network/server error — keep this and remaining ops for the next attempt
      break;
    }
  }
  return { synced, remaining: await outboxCount() };
}

/** Snapshot cache so the app renders when the network is unavailable. */
export async function saveSnapshot(key: string, value: unknown): Promise<void> {
  if (!idbAvailable()) return;
  await idbPut("cache", { key, value, at: Date.now() });
}

export async function loadSnapshot<T>(key: string): Promise<T | null> {
  if (!idbAvailable()) return null;
  const row = await idbGet<{ key: string; value: T }>("cache", key);
  return row ? row.value : null;
}
