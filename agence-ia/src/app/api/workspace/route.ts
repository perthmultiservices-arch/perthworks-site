import { getRedis, MEMORY_KEY, META_KEY, msgKey, USAGE_KEY } from "@/lib/server/storage";
import type { Memory, Message, UsageRecord, WorkspaceData } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Meta = Omit<WorkspaceData, "messages" | "memories" | "usage">;

interface PutBody {
  meta?: Meta;
  messages?: Record<string, Message[]>;
  memories?: Memory[];
  usage?: UsageRecord[];
  deletedChannels?: string[];
}

const MAX_MESSAGES_PER_CHANNEL = 500;

export async function GET() {
  const redis = getRedis();
  if (!redis) return Response.json({ enabled: false });
  const [meta, memories, usage] = await Promise.all([
    redis.get<Meta>(META_KEY),
    redis.get<Memory[]>(MEMORY_KEY),
    redis.get<UsageRecord[]>(USAGE_KEY),
  ]);
  if (!meta) return Response.json({ enabled: true, data: null });
  const ids = Object.keys(meta.channels ?? {});
  const lists = ids.length ? await redis.mget<(Message[] | null)[]>(...ids.map(msgKey)) : [];
  const messages: Record<string, Message[]> = {};
  ids.forEach((id, i) => {
    messages[id] = lists[i] ?? [];
  });
  return Response.json({ enabled: true, data: { ...meta, messages, memories: memories ?? [], usage: usage ?? [] } satisfies WorkspaceData });
}

export async function PUT(request: Request) {
  const redis = getRedis();
  if (!redis) return Response.json({ enabled: false }, { status: 400 });
  const body = (await request.json().catch(() => null)) as PutBody | null;
  if (!body) return Response.json({ error: "Requête invalide." }, { status: 400 });

  const pipeline = redis.pipeline();
  if (body.meta) pipeline.set(META_KEY, body.meta);
  if (body.memories) pipeline.set(MEMORY_KEY, body.memories);
  if (body.usage) pipeline.set(USAGE_KEY, body.usage.slice(-5000));
  for (const [id, list] of Object.entries(body.messages ?? {})) {
    pipeline.set(
      msgKey(id),
      list.slice(-MAX_MESSAGES_PER_CHANNEL).filter((m) => m.status !== "streaming"),
    );
  }
  for (const id of body.deletedChannels ?? []) pipeline.del(msgKey(id));
  await pipeline.exec();
  return Response.json({ ok: true, savedAt: Date.now() });
}
