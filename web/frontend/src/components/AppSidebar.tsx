import React, { useEffect, useMemo, useState } from "react";
import { SidebarAccordion, NavCategory } from "./SidebarAccordion";

export type PlaySub = "online" | "bot" | "local" | "bvb";
export type ProfileSub = "elo" | "friends" | "password";

interface Props {
  activeSection: "play" | "profile" | "history" | string;
  activePlaySub?: PlaySub | string;
  activeProfileSub?: ProfileSub | string;
  onSelectPlay: (sub?: PlaySub) => void;
  onSelectProfile: (sub?: ProfileSub) => void;
  onSelectHistory: () => void;
  onOpenProfile?: (username: string) => void;
}

export function AppSidebar({
  activeSection,
  activePlaySub,
  activeProfileSub,
  onSelectPlay,
  onSelectProfile,
  onSelectHistory,
  onOpenProfile,
}: Props) {
  const categories: NavCategory[] = useMemo(
    () => [
      {
        id: "play",
        label: "1. Play",
        items: [
          { id: "online", label: "Play Online" },
          { id: "bot", label: "Play vs Bot" },
          { id: "local", label: "Local 2 Players" },
          { id: "bvb", label: "Bot vs Bot" },
        ],
      },
      {
        id: "profile",
        label: "2. Profile",
        items: [
          { id: "elo", label: "ELO & Overview" },
          { id: "friends", label: "Friends" },
          { id: "password", label: "Change Password" },
        ],
      },
      {
        id: "history",
        label: "3. Game History",
        items: [{ id: "all", label: "All Games" }],
      },
    ],
    []
  );

  const [openCategory, setOpenCategory] = useState<string | null>(activeSection || "play");
  const [playerQuery, setPlayerQuery] = useState("");

  useEffect(() => {
    if (activeSection) {
      setOpenCategory(activeSection);
    }
  }, [activeSection]);

  const activeSub =
    activeSection === "play"
      ? activePlaySub ?? null
      : activeSection === "profile"
      ? activeProfileSub ?? null
      : activeSection === "history"
      ? "all"
      : null;

  const handleToggleCategory = (categoryId: string) => {
    // Exkluzivní akordeon: otevření jedné kategorie zavře ostatní.
    // Samotné kliknutí na kategorii nepřepíná obsah vpravo.
    setOpenCategory((prev) => (prev === categoryId ? null : categoryId));
  };

  const handleSelectSub = (catId: string, subId: string) => {
    setOpenCategory(catId);
    if (catId === "play") {
      onSelectPlay(subId as PlaySub);
    } else if (catId === "profile") {
      onSelectProfile(subId as ProfileSub);
    } else if (catId === "history") {
      onSelectHistory();
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = playerQuery.trim();
    if (!trimmed) return;
    setOpenCategory("profile");
    if (onOpenProfile) {
      onOpenProfile(trimmed);
    } else {
      onSelectProfile("elo");
    }
  };

  return (
    <aside
      style={{
        width: 240,
        minWidth: 240,
        background: "#1c1a18",
        borderRight: "1px solid #33302b",
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <form onSubmit={handleSearchSubmit}>
        <input
          type="search"
          value={playerQuery}
          onChange={(e) => setPlayerQuery(e.target.value)}
          placeholder="Find player..."
          aria-label="Find player"
          style={{
            width: "100%",
            boxSizing: "border-box",
            padding: "8px 10px",
            borderRadius: 8,
            border: "1px solid #3c3934",
            background: "#262320",
            color: "#f5f5f4",
            fontSize: 13,
          }}
        />
      </form>

      <div style={{ fontSize: 11, letterSpacing: 1.1, color: "#78716c", paddingLeft: 6 }}>
        NAVIGATION
      </div>

      <SidebarAccordion
        categories={categories}
        openCategory={openCategory}
        activeCategory={activeSection}
        activeSub={activeSub}
        onToggleCategory={handleToggleCategory}
        onSelectSub={handleSelectSub}
      />
    </aside>
  );
}
