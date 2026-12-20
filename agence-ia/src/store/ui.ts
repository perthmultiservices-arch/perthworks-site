"use client";

import { create } from "zustand";

export type View = "channel" | "team" | "docs" | "memory" | "tasks" | "dashboard" | "connectors" | "settings" | "commercial" | "simulator" | "standard";

interface UiState {
  view: View;
  channelId: string | null;
  /** fiche salarié ouverte (id) ou "new" pour une recrue */
  profileId: string | null;
  meetingDialog: null | "reunion" | "mission";
  sidebarOpen: boolean;
  go: (view: View) => void;
  openChannel: (id: string) => void;
  openProfile: (id: string | null) => void;
  openMeetingDialog: (mode: UiState["meetingDialog"]) => void;
  setSidebar: (open: boolean) => void;
}

export const useUi = create<UiState>()((set) => ({
  view: "channel",
  channelId: null,
  profileId: null,
  meetingDialog: null,
  sidebarOpen: false,
  go: (view) => set({ view, sidebarOpen: false }),
  openChannel: (channelId) => set({ view: "channel", channelId, sidebarOpen: false }),
  openProfile: (profileId) => set({ profileId }),
  openMeetingDialog: (meetingDialog) => set({ meetingDialog }),
  setSidebar: (sidebarOpen) => set({ sidebarOpen }),
}));
