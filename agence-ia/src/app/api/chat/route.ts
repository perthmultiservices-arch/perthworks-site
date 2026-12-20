import { stepCountIs, streamText } from "ai";
import { PROVIDERS } from "@/lib/models";
import { buildMessages, buildSystemPrompt } from "@/lib/server/prompts";
import { demoReply } from "@/lib/server/demo";
import { getModel, hasKey, isDemo, pickSubstitute, webSearchTools } from "@/lib/server/providers";
import type { ChatRequest, ProviderId, UsageReport } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Le flux renvoyé est du texte brut. Des blocs de contrôle peuvent suivre le texte,
 * séparés par \u0000 : « ERR:message » et « USAGE:{json} ».
 */
const SEP = "\u0000";
/** Mode démo : pause entre deux mots (ms), pour régler la vitesse de frappe simulée */
const DEMO_DELAY_MS = Math.min(200, Math.max(0, Number(process.env.DEMO_DELAY_MS) || 10));

function friendlyError(err: unknown): string {
  const e = err as { statusCode?: number; message?: string };
  const status = e?.statusCode;
  const raw = (e?.message || String(err)).slice(0, 300);
  if (status === 401 || status === 403) return "Clé API refusée : vérifie la clé dans les réglages Vercel.";
  if (status === 404) return `Modèle introuvable pour ce cerveau (${raw}). Choisis un autre modèle dans sa fiche.`;
  if (status === 429) return "Trop de demandes ou crédits API épuisés : réessaie dans un moment ou recharge les crédits.";
  if (status === 402 || /credit|billing|balance|quota/i.test(raw)) return "Crédits API insuffisants sur ce compte.";
  return raw || "Erreur inconnue";
}

function textResponse(stream: ReadableStream<Uint8Array>, headers: Record<string, string>) {
  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

function streamDemo(req: ChatRequest): Response {
  const text = demoReply(req);
  const encoder = new TextEncoder();
  const words = text.split(/(\s+)/);
  const usage: UsageReport = { provider: req.employee.provider, model: "demo", inputTokens: 0, outputTokens: 0 };
  return textResponse(
    new ReadableStream<Uint8Array>({
      async start(controller) {
        for (const w of words) {
          controller.enqueue(encoder.encode(w));
          await new Promise((r) => setTimeout(r, DEMO_DELAY_MS));
        }
        controller.enqueue(encoder.encode(`${SEP}USAGE:${JSON.stringify(usage)}`));
        controller.close();
      },
    }),
    { "X-Model": "demo", "X-Provider": req.employee.provider },
  );
}

export async function POST(request: Request) {
  let body: ChatRequest;
  try {
    body = (await request.json()) as ChatRequest;
  } catch {
    return Response.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (!body?.employee?.provider || !PROVIDERS[body.employee.provider] || !Array.isArray(body.history)) {
    return Response.json({ error: "Requête incomplète." }, { status: 400 });
  }

  if (isDemo()) return streamDemo(body);

  // Routeur : si le cerveau du salarié n'est pas branché, on prend le meilleur remplaçant disponible.
  let provider: ProviderId = body.employee.provider;
  let modelId = body.employee.model;
  let substituted = false;
  if (!hasKey(provider)) {
    const sub = pickSubstitute(provider, body.employee.model);
    if (!sub) {
      const info = PROVIDERS[provider];
      return Response.json(
        { error: `${body.employee.firstName} est en congé : aucune clé d'IA n'est configurée (il lui faut ${info.envKey} ou une autre clé).` },
        { status: 400 },
      );
    }
    provider = sub.provider;
    modelId = sub.model;
    substituted = true;
  }

  const { model, id } = getModel(provider, modelId);
  const tools = body.employee.webSearch ? webSearchTools(provider) : undefined;
  const result = streamText({
    model,
    instructions: buildSystemPrompt(body, provider, id),
    messages: buildMessages(body),
    maxOutputTokens: 8000,
    abortSignal: request.signal,
    ...(tools ? { tools, stopWhen: stepCountIs(5) } : {}),
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const sources = new Map<string, string>();
      let failed = false;
      try {
        for await (const part of result.fullStream) {
          if (part.type === "text-delta") controller.enqueue(encoder.encode(part.text.replaceAll(SEP, "")));
          else if (part.type === "source" && part.sourceType === "url") sources.set(part.url, part.title || part.url);
          else if (part.type === "error") {
            failed = true;
            controller.enqueue(encoder.encode(`${SEP}ERR:${friendlyError(part.error)}`));
          }
        }
        if (sources.size > 0 && !failed) {
          const list = Array.from(sources)
            .slice(0, 8)
            .map(([url, title]) => `- [${title.replace(/[[\]]/g, "")}](${url})`)
            .join("\n");
          controller.enqueue(encoder.encode(`\n\n**Sources**\n${list}`));
        }
        const u = await result.totalUsage;
        const usage: UsageReport = { provider, model: id, inputTokens: u.inputTokens ?? 0, outputTokens: u.outputTokens ?? 0 };
        controller.enqueue(encoder.encode(`${SEP}USAGE:${JSON.stringify(usage)}`));
      } catch (err) {
        if (!request.signal.aborted && !failed) controller.enqueue(encoder.encode(`${SEP}ERR:${friendlyError(err)}`));
      } finally {
        controller.close();
      }
    },
  });

  return textResponse(stream, {
    "X-Model": id,
    "X-Provider": provider,
    ...(substituted ? { "X-Substitute": "1" } : {}),
  });
}
