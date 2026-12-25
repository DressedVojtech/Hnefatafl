import { isOfflineEngineAvailable } from "../api/offlineEngine";
import "../styles/sidebar-accordion.css";
import { PlayerSearch } from "./PlayerSearch";
import { useEffect, useMemo, useState } from "react";
import { SidebarAccordion, NavCategory } from "./SidebarAccordion";

export type NavSection = "home" | "puzzles" | "play" | "profile" | "history";
export type PlaySub = "online" | "bot" | "friend" | "local" | "bvb" | "offline";
export type ProfileSub = "elo" | "history" | "friends" | "password";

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
  onSelectHome?: () => void;
  onSelectPuzzles?: () => void;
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
  onSelectHome,
  onSelectPuzzles,
  onSelectPlay,
  onSelectProfile,
  onSelectHistory,
  onOpenProfile,
  onOpenPlayerProfile,
}: Props) {
  const effectivePlaySub = playSub ?? activePlaySub;
  const effectiveProfileSub = profileSub ?? activeProfileSub;
  const normalizedSection = activeSection === "history" ? "profile" : activeSection;

  const categories: NavCategory[] = useMemo(
    () => [
      {
        id: "play",
        label: "Play",
        items: [
          { id: "online", label: "Play Online" },
          { id: "bot", label: "Play vs Bot" },
          { id: "friend", label: "Play with Friend" },
          { id: "local", label: "Local 2 Players" },
          ...(isOfflineEngineAvailable() ? [{ id: "offline", label: "Offline vs Bot" }] : []),
          { id: "bvb", label: "Bot vs Bot" },
        ],
      },
      {
        id: "profile",
        label: isLoggedIn ? "Profile" : "Profile (Guest)",
        items: [
          { id: "elo", label: "ELO & Overview" },
          { id: "history", label: "Game History" },
          {
            id: "friends",
            label: incomingFriendsCount > 0 ? `Friends (${incomingFriendsCount})` : "Friends",
          },
          { id: "password", label: "Profile Management" },
        ],
      },
    ],
    [isLoggedIn, incomingFriendsCount]
  );

  const [openCategory, setOpenCategory] = useState<string | null>(normalizedSection === "home" ? null : (normalizedSection || "play"));

  useEffect(() => {
    if (normalizedSection === "home") {
      setOpenCategory(null);
    } else if (normalizedSection) {
      setOpenCategory(normalizedSection);
    }
  }, [normalizedSection]);

  const activeSub =
    normalizedSection === "play"
      ? effectivePlaySub ?? null
      : normalizedSection === "profile"
      ? activeSection === "history"
        ? "history"
        : effectiveProfileSub ?? null
      : null;

  const handleToggleCategory = (categoryId: string) => {
    setOpenCategory((prev) => (prev === categoryId ? null : categoryId));
  };

  const handleSelectSub = (catId: string, subId: string) => {
    setOpenCategory(catId);
    if (catId === "play") {
      onSelectPlay(subId as PlaySub);
    } else if (catId === "profile") {
      if (subId === "history") {
        onSelectHistory();
      } else {
        onSelectProfile(subId as ProfileSub);
      }
    }
    if (isMobile) onClose?.();
  };

  return (
    <>
      {isMobile && (
        <div
          className="sidebar-backdrop"
          data-open={isOpen ? "true" : "false"}
          aria-hidden="true"
          onClick={() => onClose?.()}
        />
      )}
      <aside
        className="app-sidebar"
        data-mobile={isMobile ? "true" : "false"}
        data-open={isOpen ? "true" : "false"}
        aria-hidden={!isOpen}
      >
        <div className="app-sidebar-inner">
          <PlayerSearch
            onSelectPlayer={(username) => {
              setOpenCategory("profile");
              const openProfileFn = onOpenPlayerProfile ?? onOpenProfile;
              if (openProfileFn) {
                openProfileFn(username);
              } else {
                onSelectProfile("elo");
              }
              if (isMobile) onClose?.();
            }}
          />

          <div style={{ fontSize: 11, letterSpacing: 1.1, color: "#78716c", paddingLeft: 6 }}>
            NAVIGATION
          </div>

          <button
            type="button"
            onClick={() => {
              onSelectHome?.();
              if (isMobile) onClose?.();
            }}
            style={{
              display: "flex",
              alignItems: "center",
              width: "100%",
              padding: "9px 12px",
              borderRadius: 8,
              border: "none",
              background: normalizedSection === "home" ? "rgba(163, 230, 53, 0.14)" : "transparent",
              color: normalizedSection === "home" ? "#d9f99d" : "#e7e5e4",
              fontSize: 15,
              fontWeight: 500,
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            Home
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectPuzzles?.();
              if (isMobile) onClose?.();
            }}
            style={{
              display: "flex",
              alignItems: "center",
              width: "100%",
              padding: "9px 12px",
              borderRadius: 8,
              border: "none",
              background: normalizedSection === "puzzles" ? "rgba(163, 230, 53, 0.14)" : "transparent",
              color: normalizedSection === "puzzles" ? "#d9f99d" : "#e7e5e4",
              fontSize: 15,
              fontWeight: 500,
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            Puzzles
          </button>

          <SidebarAccordion
            categories={categories}
            openCategory={openCategory}
            activeCategory={normalizedSection}
            activeSub={activeSub}
            onToggleCategory={handleToggleCategory}
            onSelectSub={handleSelectSub}
          />
        </div>
      </aside>
    </>
  );
}
