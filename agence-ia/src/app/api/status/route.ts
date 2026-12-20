import { passwordConfigured, sessionSecretStatus } from "@/lib/server/auth";
import { encryptionStatus } from "@/lib/server/crypto";
import { getHalt } from "@/lib/server/guard";
import { kvShared } from "@/lib/server/kv";
import { connectorStatus, defaultModels, isDemo, providerStatus } from "@/lib/server/providers";
import { getRedis } from "@/lib/server/storage";
import { listCalls } from "@/lib/server/telephony/calls";
import type { StatusResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const halt = await getHalt().catch(() => ({ on: false }));
  const phonePending: Record<string, number> = {};
  if (getRedis()) {
    for (const c of await listCalls(100).catch(() => [])) if (c.companyId && c.lead?.need && !c.handled) phonePending[c.companyId] = (phonePending[c.companyId] ?? 0) + 1;
  }
  const body: StatusResponse = {
    providers: providerStatus(),
    defaults: defaultModels(),
    connectors: connectorStatus(),
    storage: getRedis() !== null,
    auth: passwordConfigured(),
    demo: isDemo(),
    halted: halt.on,
    phonePending,
    security: { sessionSecret: sessionSecretStatus(), encryption: encryptionStatus(), sharedKv: kvShared() },
  };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}
