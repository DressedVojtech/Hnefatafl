import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";

interface UserSuggestion {
  id: number;
  username: string;
  elo: number;
  wins?: number;
  losses?: number;
  draws?: number;
}

interface Props {
  onSelectPlayer: (username: string) => void;
}

function renderHighlighted(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span style={{ color: "#bef264", fontWeight: 600 }}>
        {text.slice(idx, idx + q.length)}
      </span>
      {text.slice(idx + q.length)}
    </>
  );
}

export function PlayerSearch({ onSelectPlayer }: Props) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<UserSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSuggestions([]);
      setLoading(false);
      setError(null);
      setActiveIndex(-1);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/users/search?q=${encodeURIComponent(q)}`,
          { credentials: "include", signal: controller.signal }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const users: UserSuggestion[] = Array.isArray(data.users)
          ? data.users
          : [];
        setSuggestions(users);
        setActiveIndex(users.length > 0 ? 0 : -1);
      } catch (err) {
        if ((err as { name?: string }).name === "AbortError") return;
        setSuggestions([]);
        setError("Search failed");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const choose = (username: string) => {
    setQuery("");
    setSuggestions([]);
    setOpen(false);
    setActiveIndex(-1);
    onSelectPlayer(username);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    if (activeIndex >= 0 && suggestions[activeIndex]) {
      choose(suggestions[activeIndex].username);
    } else {
      choose(q);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) {
      if (e.key === "Escape") setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        prev <= 0 ? suggestions.length - 1 : prev - 1
      );
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  };

  const showDropdown = open && query.trim().length > 0;

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <form onSubmit={handleSubmit}>
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (query.trim()) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Find player..."
          aria-label="Find player"
          autoComplete="off"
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

      {showDropdown && (
        <div
          role="listbox"
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            zIndex: 40,
            background: "#262320",
            border: "1px solid #3c3934",
            borderRadius: 8,
            overflow: "hidden",
            boxShadow: "0 8px 20px rgba(0, 0, 0, 0.45)",
            maxHeight: 260,
            overflowY: "auto",
          }}
        >
          {loading && (
            <div style={{ padding: "8px 10px", fontSize: 12, color: "#a8a29e" }}>
              Searching…
            </div>
          )}
          {!loading && error && (
            <div style={{ padding: "8px 10px", fontSize: 12, color: "#fca5a5" }}>
              {error}
            </div>
          )}
          {!loading && !error && suggestions.length === 0 && (
            <div style={{ padding: "8px 10px", fontSize: 12, color: "#a8a29e" }}>
              No players found
            </div>
          )}
          {!loading &&
            !error &&
            suggestions.map((u, idx) => (
              <button
                key={u.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(u.username);
                }}
                style={{
                  width: "100%",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "8px 10px",
                  border: 0,
                  background:
                    idx === activeIndex
                      ? "rgba(163, 230, 53, 0.14)"
                      : "transparent",
                  color: "#f5f5f4",
                  fontSize: 13,
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                <span>{renderHighlighted(u.username, query)}</span>
                <span style={{ fontSize: 12, color: "#a8a29e" }}>{u.elo}</span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
