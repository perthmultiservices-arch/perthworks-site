import { passwordConfigured } from "@/lib/server/auth";
import { connectorStatus, defaultModels, isDemo, providerStatus } from "@/lib/server/providers";
import { getRedis } from "@/lib/server/storage";
import type { StatusResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

export function GET() {
  const body: StatusResponse = {
    providers: providerStatus(),
    defaults: defaultModels(),
    connectors: connectorStatus(),
    storage: getRedis() !== null,
    auth: passwordConfigured(),
    demo: isDemo(),
  };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}
