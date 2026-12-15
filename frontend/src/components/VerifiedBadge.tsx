import { AlertTriangle, CheckCircle2 } from "lucide-react";
import type { NumberVerification } from "../types";

interface VerifiedBadgeProps {
  verification?: NumberVerification;
}

export function VerifiedBadge({ verification }: VerifiedBadgeProps) {
  if (!verification || verification.total === 0) return null;

  const allGood = verification.unverified.length === 0;

  if (allGood) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-gain/30 bg-gain/10 px-2 py-1 font-mono text-[11px] font-medium text-gain">
        <CheckCircle2 size={13} strokeWidth={1.75} className="shrink-0 text-gain" />
        <span>
          {verification.verified}/{verification.total} cifras verificadas en DynamoDB
        </span>
      </span>
    );
  }

  return (
    <span
      title={`Cifras no encontradas exactamente en DynamoDB: ${verification.unverified.join(", ")}`}
      className="inline-flex items-center gap-1.5 rounded-md border border-warn/35 bg-warn/10 px-2 py-1 font-mono text-[11px] font-medium text-warn"
    >
      <AlertTriangle size={13} strokeWidth={1.75} className="shrink-0 text-warn" />
      <span>
        {verification.verified}/{verification.total} verificadas · revisar:{" "}
        {verification.unverified.slice(0, 3).join(", ")}
      </span>
    </span>
  );
}
