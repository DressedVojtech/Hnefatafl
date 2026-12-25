export type TimeCategory = "Bullet" | "Blitz" | "Rapid" | "Classical" | "Unlimited";

export interface TimePreset {
  label: string;
  timeSec: number;
  incrementSec: number;
  category: TimeCategory;
}

export const TIME_PRESETS: TimePreset[] = [
  // Bullet
  { label: "1 min", timeSec: 60, incrementSec: 0, category: "Bullet" },
  { label: "1 + 1", timeSec: 60, incrementSec: 1, category: "Bullet" },
  { label: "2 + 1", timeSec: 120, incrementSec: 1, category: "Bullet" },
  // Blitz
  { label: "3 min", timeSec: 180, incrementSec: 0, category: "Blitz" },
  { label: "3 + 2", timeSec: 180, incrementSec: 2, category: "Blitz" },
  { label: "5 min", timeSec: 300, incrementSec: 0, category: "Blitz" },
  { label: "5 + 3", timeSec: 300, incrementSec: 3, category: "Blitz" },
  // Rapid
  { label: "10 min", timeSec: 600, incrementSec: 0, category: "Rapid" },
  { label: "10 + 5", timeSec: 600, incrementSec: 5, category: "Rapid" },
  { label: "15 + 10", timeSec: 900, incrementSec: 10, category: "Rapid" },
  // Classical
  { label: "30 min", timeSec: 1800, incrementSec: 0, category: "Classical" },
  { label: "60 min", timeSec: 3600, incrementSec: 0, category: "Classical" },
  { label: "3 h", timeSec: 10800, incrementSec: 0, category: "Classical" },
  // Unlimited
  { label: "Unlimited", timeSec: 0, incrementSec: 0, category: "Unlimited" },
];

export const TIME_CATEGORIES: TimeCategory[] = [
  "Bullet",
  "Blitz",
  "Rapid",
  "Classical",
  "Unlimited",
];

/**
 * Zařadí jakýkoliv čas (včetně custom) do kategorie.
 * Používá běžnou estimaci pro 40 tahů: baseSec + 40 * incrementSec.
 */
export function categorizeTimeControl(timeSec: number, incrementSec = 0): TimeCategory {
  if (timeSec <= 0) return "Unlimited";
  const estimated = timeSec + 40 * Math.max(0, incrementSec);
  if (estimated < 180) return "Bullet";
  if (estimated < 600) return "Blitz";
  if (estimated < 1800) return "Rapid";
  return "Classical";
}

export function formatTimeControl(timeSec: number, incrementSec = 0): string {
  if (timeSec <= 0) return "Unlimited";
  if (incrementSec > 0) {
    const mins = Math.round(timeSec / 60);
    return `${mins} + ${incrementSec}`;
  }
  if (timeSec >= 3600 && timeSec % 3600 === 0) {
    return `${timeSec / 3600} h`;
  }
  const mins = timeSec / 60;
  return Number.isInteger(mins) ? `${mins} min` : `${mins.toFixed(1)} min`;
}
