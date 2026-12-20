import React, { useEffect, useMemo, useState } from "react";
import { SidebarAccordion, NavCategory } from "./SidebarAccordion";

export type NavSection = "play" | "profile" | "history";
export type PlaySub = "online" | "bot" | "local" | "bvb";
export type ProfileSub = "elo" | "friends" | "password";

interface Props {
  isOpen?: boolean;
  isMobile?: boolean;
  onClose?: () => void;
  activeSection: NavSection | string;
  playSub?: PlaySub | string;
  profileSub?: ProfileSub | string;
  activePlaySub?: PlaySub | string;
  activeProfileSub?: ProfileSub | string;
  isLoggedIn?: boolean;
  incomingFriendsCount?: number;
  onSelectPlay: (sub?: PlaySub) => void;
  onSelectProfile: (sub?: ProfileSub) => void;
  onSelectHistory: () => void;
  onOpenProfile?: (username: string) => void;
  onOpenPlayerProfile?: (username: string) => void;
}

export function AppSidebar({
  isOpen = true,
  isMobile = false,
  onClose,
  activeSection,
  playSub,
  profileSub,
  activePlaySub,
  activeProfileSub,
  isLoggedIn = false,
  incomingFriendsCount = 0,
  onSelectPlay,
  onSelectProfile,
  onSelectHistory,
  onOpenProfile,
  onOpenPlayerProfile,
}: Props) {
  const effectivePlaySub = playSub ?? activePlaySub;
  const effectiveProfileSub = profileSub ?? activeProfileSub;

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
        label: isLoggedIn ? "2. Profile" : "2. Profile (Guest)",
        items: [
          { id: "elo", label: "ELO & Overview" },
          {
            id: "friends",
            label: incomingFriendsCount > 0 ? `Friends (${incomingFriendsCount})` : "Friends",
          },
          { id: "password", label: "Change Password" },
        ],
      },
      {
        id: "history",
        label: "3. Game History",
        items: [{ id: "all", label: "All Games" }],
      },
    ],
    [isLoggedIn, incomingFriendsCount]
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
      ? effectivePlaySub ?? null
      : activeSection === "profile"
      ? effectiveProfileSub ?? null
      : activeSection === "history"
      ? "all"
      : null;

  const handleToggleCategory = (categoryId: string) => {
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
    if (isMobile) onClose?.();
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = playerQuery.trim();
    if (!trimmed) return;
    setOpenCategory("profile");
    const openProfileFn = onOpenPlayerProfile ?? onOpenProfile;
    if (openProfileFn) {
      openProfileFn(trimmed);
    } else {
      onSelectProfile("elo");
    }
    if (isMobile) onClose?.();
  };

  if (isMobile && !isOpen) {
    return null;
  }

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
        ...(isMobile
          ? {
              position: "fixed",
              top: 0,
              left: 0,
              bottom: 0,
              zIndex: 50,
            }
          : {}),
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
