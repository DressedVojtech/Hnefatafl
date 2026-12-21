import type { Side } from "../../types/game";

export function RoleIcon({ side }: { side: Side }) {
  const isAtt = side === "attackers";
  return (
    <span
      title={isAtt ? "Attackers" : "Defenders"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: 26,
        height: 26,
        borderRadius: "50%",
        background: isAtt ? "#1c1917" : "#f5f5f4",
        color: isAtt ? "#f5f5f4" : "#1c1917",
        border: isAtt ? "1.5px solid #57534e" : "1.5px solid #a8a29e",
        fontSize: 14,
        lineHeight: 1,
      }}
    >
      {isAtt ? "⚔" : "🛡"}
    </span>
  );
}
