import { useCallback, useEffect, useState, type MutableRefObject } from "react";
import type { NavSection, PlaySub, ProfileSub } from "../components/AppSidebar";
import { useRouter } from "./useRouter";

interface UseAppNavigationParams {
  isReviewMode: boolean;
  setIsReviewMode: (v: boolean) => void;
  pendingReviewRef: MutableRefObject<boolean>;
}

export function useAppNavigation({
  isReviewMode,
  setIsReviewMode,
  pendingReviewRef,
}: UseAppNavigationParams) {
  const { pathname, navigate } = useRouter();

  const [navSection, setNavSection] = useState<NavSection>(() =>
    window.location.pathname.startsWith("/player") || window.location.pathname.startsWith("/profile")
      ? "profile"
      : window.location.pathname.startsWith("/game-history")
        ? "history"
        : window.location.pathname.startsWith("/game")
          ? "play"
          : "home"
  );
  const [playSub, setPlaySub] = useState<PlaySub>("online");
  const [profileSub, setProfileSub] = useState<ProfileSub>("elo");
  const [profileTarget, setProfileTarget] = useState<string | null>(() => {
    const m = window.location.pathname.match(/^\/player\/([^/]+)$/);
    return m ? decodeURIComponent(m[1]) : null;
  });

  const [screen, setScreen] = useState<"home" | "puzzles" | "setup" | "game" | "profile">(() => {
    if (
      window.location.pathname === "/player" ||
      window.location.pathname === "/profile" ||
      window.location.pathname.startsWith("/game-history")
    ) {
      return "profile";
    }
    if (window.location.pathname.startsWith("/puzzles")) return "puzzles";
    if (window.location.pathname.startsWith("/game")) return "game";
    return "home";
  });
  const [prevScreen, setPrevScreen] = useState<"home" | "puzzles" | "setup" | "game">("home");

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 767px)").matches : false
  );
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? !window.matchMedia("(max-width: 767px)").matches : true
  );

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const onChange = () => {
      setIsMobile(mq.matches);
      setSidebarOpen(!mq.matches);
    };
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (window.location.pathname.startsWith("/game-review/") && pendingReviewRef.current) return;
    const target = isReviewMode
      ? "/game-review"
      : screen === "profile"
        ? navSection === "history"
          ? "/game-history"
          : "/player"
        : screen === "puzzles"
          ? "/puzzles"
          : screen === "game"
            ? "/game"
            : "/";
    if (window.location.pathname !== target && !window.location.pathname.startsWith(target + "/")) {
      navigate(target);
    }
  }, [screen, navSection, isReviewMode, navigate, pendingReviewRef]);

  useEffect(() => {
    if (pathname === "/player" || pathname === "/profile") {
      setProfileTarget(null);
      setNavSection("profile");
      setScreen("profile");
    } else if (pathname.startsWith("/player/")) {
      const uname = decodeURIComponent(pathname.slice("/player/".length));
      setProfileTarget(uname || null);
      setNavSection("profile");
      setScreen("profile");
    } else if (pathname === "/game-history") {
      setProfileTarget(null);
      setNavSection("history");
      setScreen("profile");
    } else if (pathname === "/puzzles") {
      setProfileTarget(null);
      setNavSection("puzzles");
      setScreen("puzzles");
    } else if (pathname === "/") {
      setProfileTarget(null);
      setNavSection("home");
      setScreen("home");
    }
  }, [pathname]);

  const openPlayerProfile = useCallback(
    (username: string) => {
      setProfileTarget(username);
      setNavSection("profile");
      setProfileSub("elo");
      setIsReviewMode(false);
      if (screen !== "profile") setPrevScreen(screen);
      setScreen("profile");
      navigate(`/player/${encodeURIComponent(username)}`);
    },
    [navigate, screen, setIsReviewMode]
  );

  const handleGoHome = useCallback(() => {
    setNavSection("home");
    setScreen("home");
    setProfileTarget(null);
    if (window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  }, []);

  return {
    pathname,
    navigate,
    navSection,
    setNavSection,
    playSub,
    setPlaySub,
    profileSub,
    setProfileSub,
    profileTarget,
    setProfileTarget,
    screen,
    setScreen,
    prevScreen,
    setPrevScreen,
    isMobile,
    sidebarOpen,
    setSidebarOpen,
    openPlayerProfile,
    handleGoHome,
  };
}
