import React from "react";
import "../styles/sidebar-accordion.css";

export interface NavSubItem {
  id: string;
  label: string;
}

export interface NavCategory {
  id: string;
  label: string;
  items: NavSubItem[];
}

interface Props {
  categories: NavCategory[];
  openCategory: string | null;
  activeCategory: string | null;
  activeSub: string | null;
  onToggleCategory: (categoryId: string) => void;
  onSelectSub: (categoryId: string, subId: string) => void;
}

export function SidebarAccordion({
  categories,
  openCategory,
  activeCategory,
  activeSub,
  onToggleCategory,
  onSelectSub,
}: Props) {
  return (
    <nav aria-label="Navigation" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {categories.map((cat) => {
        const isOpen = openCategory === cat.id;
        return (
          <div
            key={cat.id}
            className="nav-accordion-group"
            data-open={isOpen ? "true" : "false"}
          >
            <button
              type="button"
              className="nav-accordion-trigger"
              aria-expanded={isOpen}
              onClick={() => onToggleCategory(cat.id)}
            >
              <span>{cat.label}</span>
              <span className="nav-accordion-chevron" aria-hidden="true">
                ›
              </span>
            </button>

            <div className="nav-accordion-panel">
              <div className="nav-accordion-inner">
                {cat.items.map((item) => {
                  const isActive = activeCategory === cat.id && activeSub === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectSub(cat.id, item.id)}
                      style={{
                        background: isActive ? "rgba(163, 230, 53, 0.14)" : "transparent",
                        color: isActive ? "#bef264" : "#d6d3cd",
                        border: "none",
                        borderRadius: 6,
                        padding: "7px 10px",
                        textAlign: "left",
                        cursor: "pointer",
                        fontSize: 13,
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </nav>
  );
}
