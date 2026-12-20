import { passwordConfigured, sessionSecretStatus } from "@/lib/server/auth";
import { encryptionStatus } from "@/lib/server/crypto";
import { getHalt } from "@/lib/server/guard";
import { kvShared } from "@/lib/server/kv";
import { connectorStatus, defaultModels, isDemo, providerStatus } from "@/lib/server/providers";
import { getRedis } from "@/lib/server/storage";
import type { StatusResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const halt = await getHalt().catch(() => ({ on: false }));
  const body: StatusResponse = {
    providers: providerStatus(),
    defaults: defaultModels(),
    connectors: connectorStatus(),
    storage: getRedis() !== null,
    auth: passwordConfigured(),
    demo: isDemo(),
    halted: halt.on,
    security: { sessionSecret: sessionSecretStatus(), encryption: encryptionStatus(), sharedKv: kvShared() },
  };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}
