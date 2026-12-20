"use client";

import { PageHeader, Pill } from "./ui";
import { CONNECTOR_STATE_LABEL, CONNECTORS, connectorState, type ConnectorInfo } from "@/lib/connectors";
import { PROVIDER_ORDER, PROVIDERS } from "@/lib/models";
import { useWorkspace } from "@/store/workspace";

const CATEGORIES: ConnectorInfo["category"][] = ["IA & recherche", "Google", "Productivité", "Réseaux sociaux", "Web & code", "E-commerce & paiement"];

function Env({ names }: { names: string[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {names.map((n) => (
        <code key={n} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
          {n}
        </code>
      ))}
    </span>
  );
}

export default function ConnectorsView() {
  const status = useWorkspace((s) => s.status);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader
        title="Connecteurs"
        subtitle="État réel, lu sur le serveur. Une connexion n'est jamais affichée comme active si elle ne l'est pas."
      />
      <div className="flex-1 overflow-y-auto bg-slate-50 px-6 py-5">
        <div className="mx-auto max-w-4xl space-y-6">
          {!status && <p className="text-sm text-slate-500">Lecture de l&apos;état du serveur…</p>}

          <section>
            <h2 className="mb-2 text-sm font-bold text-slate-800">Cerveaux (IA)</h2>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              {PROVIDER_ORDER.map((p) => {
                const info = PROVIDERS[p];
                const on = status?.providers[p];
                return (
                  <div key={p} className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3 last:border-0">
                    <span className="h-3 w-3 rounded-full" style={{ background: info.color }} />
                    <div className="min-w-40 flex-1">
                      <p className="text-sm font-semibold">
                        {info.label} <span className="font-normal text-slate-500">· {info.company}</span>
                      </p>
                      <p className="text-xs text-slate-500">modèle par défaut : {status?.defaults?.[p] ?? info.defaultModel}</p>
                    </div>
                    <Env names={[info.envKey]} />
                    <Pill color={on ? "#16a34a" : "#64748b"}>{on ? "branché" : status?.demo ? "pas de clé (démo : réponses simulées)" : "pas de clé"}</Pill>
                    {!on && (
                      <a href={info.keyUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-600 hover:underline">
                        obtenir une clé ↗
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Les clés restent sur le serveur (variables d&apos;environnement Vercel) : elles ne sont jamais envoyées au navigateur. Si le cerveau d&apos;un salarié n&apos;est pas branché, un remplaçant répond à sa place et c&apos;est indiqué sous le message.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-sm font-bold text-slate-800">Espace et sécurité</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-sm font-semibold">Mot de passe</p>
                <Pill color={status?.auth ? "#16a34a" : "#dc2626"}>{status?.auth ? "protégé" : "non défini"}</Pill>
                <div className="mt-2">
                  <Env names={["WORKSPACE_PASSWORD", "SESSION_SECRET"]} />
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-sm font-semibold">Synchronisation (Upstash Redis)</p>
                <Pill color={status?.storage ? "#16a34a" : "#64748b"}>{status?.storage ? "active" : "navigateur seulement"}</Pill>
                <div className="mt-2">
                  <Env names={["KV_REST_API_URL", "KV_REST_API_TOKEN"]} />
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-sm font-semibold">Mode démo</p>
                <Pill color={status?.demo ? "#d97706" : "#64748b"}>{status?.demo ? "activé (réponses simulées)" : "désactivé"}</Pill>
                <div className="mt-2">
                  <Env names={["DEMO_MODE"]} />
                </div>
              </div>
            </div>
          </section>

          {CATEGORIES.map((cat) => (
            <section key={cat}>
              <h2 className="mb-2 text-sm font-bold text-slate-800">{cat}</h2>
              <div className="space-y-2">
                {CONNECTORS.filter((c) => c.category === cat).map((c) => {
                  const st = connectorState(c, status?.connectors);
                  const label = CONNECTOR_STATE_LABEL[st];
                  return (
                    <details key={c.id} className="group rounded-xl border border-slate-200 bg-white px-4 py-3">
                      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">{c.name}</span>
                        <Pill color={label.color}>{label.label}</Pill>
                        <span className="ml-auto text-xs text-slate-400 group-open:hidden">détails ▾</span>
                      </summary>
                      <div className="mt-3 space-y-2 text-sm text-slate-700">
                        <p>
                          <b>À quoi ça sert :</b> {c.uses}
                        </p>
                        <p>
                          <b>Ce qu&apos;il faut :</b> {c.needs}
                        </p>
                        {c.env.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <b>Variables :</b> <Env names={c.env} />
                          </div>
                        )}
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
