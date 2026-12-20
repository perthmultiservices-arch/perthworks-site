"use client";

import { useEffect, useState } from "react";
import ChannelView from "./ChannelView";
import ConnectorsView from "./ConnectorsView";
import DashboardView from "./DashboardView";
import DocsView from "./DocsView";
import MeetingDialog from "./MeetingDialog";
import MemoryView from "./MemoryView";
import ProfileEditor from "./ProfileEditor";
import SettingsView from "./SettingsView";
import CommercialView from "./CommercialView";
import SimulatorView from "./SimulatorView";
import StandardView from "./StandardView";
import Sidebar from "./Sidebar";
import TasksView from "./TasksView";
import TeamView from "./TeamView";
import { Button, Field, inputCls, Modal } from "./ui";
import { generalChannelId } from "@/lib/defaults";
import { startSync } from "@/lib/sync";
import { useUi } from "@/store/ui";
import { useWorkspace, visibleTo } from "@/store/workspace";

function Welcome() {
  const settings = useWorkspace((s) => s.settings);
  const status = useWorkspace((s) => s.status);
  const updateSettings = useWorkspace((s) => s.updateSettings);
  const [agency, setAgency] = useState(settings.agencyName);
  const [boss, setBoss] = useState(settings.bossName);
  const providers = status ? Object.values(status.providers).filter(Boolean).length : 0;
  const finish = () => updateSettings({ agencyName: agency.trim() || settings.agencyName, bossName: boss.trim() || settings.bossName, onboarded: true });
  return (
    <Modal title="Bienvenue dans ton agence 👋" onClose={finish} footer={<Button onClick={finish}>C&apos;est parti</Button>}>
      <div className="space-y-4 text-sm text-slate-700">
        <p>
          Ton équipe de salariés IA est prête : 18 personnages avec chacun leur métier, leur caractère et leur cerveau (Claude, ChatGPT, Grok, Gemini, DeepSeek…). Ils partagent un espace commun, une mémoire et un dossier, entreprise par entreprise.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Nom de ton groupe">
            <input className={inputCls} value={agency} onChange={(e) => setAgency(e.target.value)} />
          </Field>
          <Field label="Comment l'équipe t'appelle">
            <input className={inputCls} value={boss} onChange={(e) => setBoss(e.target.value)} placeholder="ex. ton prénom" />
          </Field>
        </div>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <b>Remplis la fiche de chaque entreprise</b> dans le Dossier commun : c&apos;est ce que l&apos;équipe lit avant de répondre.
          </li>
          <li>
            Écris dans <b>#général</b> : la bonne personne répond. Appelle quelqu&apos;un avec <b>@prénom</b>, ou tout le monde avec <b>@equipe</b>.
          </li>
          <li>
            Pour un gros travail, lance une <b>mission</b> : découpage, exécution, contrôle qualité, livraison.
          </li>
        </ul>
        {status && !status.demo && providers === 0 && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
            Aucune clé d&apos;IA n&apos;est encore branchée : ajoute au moins <code>ANTHROPIC_API_KEY</code> (ou une autre) dans Vercel, puis redéploie. Détails dans Connecteurs.
          </p>
        )}
      </div>
    </Modal>
  );
}

export default function AppShell() {
  const storeReady = useWorkspace((s) => s.hydrated);
  // le serveur n'a pas accès à la sauvegarde du navigateur : on attend d'être monté côté client
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const hydrated = mounted && storeReady;
  const channels = useWorkspace((s) => s.channels);
  const activeCompany = useWorkspace((s) => s.activeCompany);
  const onboarded = useWorkspace((s) => s.settings.onboarded);
  const { view, channelId, profileId, meetingDialog, sidebarOpen, openChannel, setSidebar } = useUi();

  useEffect(() => {
    if (!hydrated) return;
    // une séance « en cours » à l'ouverture a été coupée (page fermée) : on la marque arrêtée
    const s = useWorkspace.getState();
    for (const ch of Object.values(s.channels)) {
      if (ch.meeting?.status === "running" && !s.busy[ch.id]) s.updateMeeting(ch.id, { status: "stopped" });
    }
    void startSync();
  }, [hydrated]);

  // le canal affiché doit exister et appartenir à l'entreprise active
  useEffect(() => {
    if (!hydrated) return;
    const ch = channelId ? channels[channelId] : undefined;
    if (!ch || !visibleTo(activeCompany, ch.companyId) || ch.companyId !== activeCompany) {
      const fallback = generalChannelId(activeCompany);
      if (channels[fallback] && channelId !== fallback) useUi.setState({ channelId: fallback });
    }
  }, [hydrated, channelId, channels, activeCompany, openChannel]);

  if (!hydrated) {
    return (
      <div className="flex h-full items-center justify-center bg-ink text-slate-400">
        <span className="animate-pulse">Ouverture des bureaux…</span>
      </div>
    );
  }

  const content = (() => {
    switch (view) {
      case "team":
        return <TeamView />;
      case "docs":
        return <DocsView />;
      case "memory":
        return <MemoryView />;
      case "tasks":
        return <TasksView />;
      case "dashboard":
        return <DashboardView />;
      case "connectors":
        return <ConnectorsView />;
      case "settings":
        return <SettingsView />;
      case "commercial":
        return <CommercialView />;
      case "simulator":
        return <SimulatorView />;
      case "standard":
        return <StandardView />;
      default:
        return channelId && channels[channelId] ? <ChannelView channelId={channelId} /> : null;
    }
  })();

  return (
    <div className="flex h-full overflow-hidden">
      <div className="hidden md:block">
        <Sidebar />
      </div>
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <Sidebar />
          <button className="flex-1 bg-slate-950/50" onClick={() => setSidebar(false)} aria-label="Fermer le menu" />
        </div>
      )}
      <main className="relative flex min-w-0 flex-1 flex-col">
        {view !== "channel" && (
          <button
            className="absolute left-3 top-3 z-10 rounded-md bg-white/80 px-2 py-1 text-slate-600 shadow md:hidden"
            onClick={() => setSidebar(true)}
            aria-label="Menu"
          >
            ☰
          </button>
        )}
        {content}
      </main>
      {profileId && <ProfileEditor key={profileId} id={profileId} />}
      {meetingDialog && <MeetingDialog mode={meetingDialog} />}
      {!onboarded && <Welcome />}
    </div>
  );
}
