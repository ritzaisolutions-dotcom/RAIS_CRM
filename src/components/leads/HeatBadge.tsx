import { Flame } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { HEAT_LABEL, HEAT_TONE, heatTier } from "@/lib/sales/leads";
import { cn } from "@/lib/utils";

/** Heat Score als Badge (Heiß / Warm / Kalt + Zahl). Ohne Score: Strich. */
export function HeatBadge({ score, className }: { score: number | null | undefined; className?: string }) {
  const tier = heatTier(score);
  if (!tier) return <span className="text-fg-subtle">—</span>;
  return (
    <Badge
      tone={HEAT_TONE[tier]}
      className={cn("tabular-nums", className)}
      title={`Heat Score ${score} von 100: Kaufsignale, Status, Reaktion, ICP und Funkstille`}
    >
      <Flame className={cn("size-3", tier === "kalt" && "opacity-50")} />
      {HEAT_LABEL[tier]} {score}
    </Badge>
  );
}
