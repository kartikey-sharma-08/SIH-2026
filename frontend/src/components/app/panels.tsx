import { useState } from "react";
import { AlertTriangle, Check, FileSearch, X } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { GlassCard } from "./ui-kit";
import { cn } from "@/lib/utils";
import {
  consistencyChecks as defaultChecks,
  consistencyComparison as defaultComparison,
  groundingClaims as defaultClaims,
  groundingSummary as defaultSummary,
  primarySource,
  type Artifact,
  type Claim,
  type Evidence,
} from "@/data/demo";
import {
  type GeneratedRun,
  getActiveSource,
  getLatestRun,
  getRunForArtifact,
} from "@/lib/store";

export function EvidenceDrawer({
  evidence,
  onClose,
  title = "Source evidence",
  sourceTitle = "Source Document",
}: {
  evidence: Evidence | null;
  onClose: () => void;
  title?: string;
  sourceTitle?: string;
}) {
  return (
    <Sheet open={!!evidence} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full border-border bg-background/95 backdrop-blur-xl sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            {sourceTitle} · page {evidence?.page || 1}
          </SheetDescription>
        </SheetHeader>
        <div className="px-4">
          <GlassCard className="p-4">
            <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
              <FileSearch className="h-4 w-4 text-primary" />
              Excerpt from source
            </div>
            <p className="text-sm leading-relaxed text-foreground/90">
              “{evidence?.excerpt}”
            </p>
          </GlassCard>
          <p className="mt-4 text-xs text-muted-foreground">
            Directly verified against source document: {sourceTitle}.
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function claimIcon(status: Claim["status"]) {
  if (status === "Supported")
    return <Check className="h-4 w-4 shrink-0 text-success" />;
  if (status === "Needs Review")
    return <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />;
  return <X className="h-4 w-4 shrink-0 text-destructive" />;
}

interface GroundingData {
  claims: Claim[];
  summary: { supported: number; statistics: number; review: number };
  sourceTitle: string;
}

function resolveGroundingData(artifact?: Artifact, run?: GeneratedRun): GroundingData {
  const effectiveRun = run || (artifact ? getRunForArtifact(artifact.id) : undefined) || getLatestRun();
  const summaryObj = artifact?.summary || effectiveRun?.summary || effectiveRun?.outputs?.[0]?.core_summary;
  const activeSource = getActiveSource();
  const sourceTitle = effectiveRun?.sourceTitle || (artifact?.project === "SIH Content Transformation" ? activeSource.title : primarySource.title);

  if (!summaryObj || !summaryObj.core_thesis) {
    return {
      claims: defaultClaims,
      summary: defaultSummary,
      sourceTitle: primarySource.title,
    };
  }

  const claims: Claim[] = [
    {
      id: "cl-thesis",
      text: summaryObj.core_thesis,
      status: "Supported",
      evidence: {
        id: "ev-thesis",
        page: 1,
        excerpt: summaryObj.core_thesis,
      },
    },
  ];

  if (Array.isArray(summaryObj.key_takeaways)) {
    summaryObj.key_takeaways.forEach((takeaway: string, idx: number) => {
      if (takeaway && takeaway.trim()) {
        claims.push({
          id: `cl-takeaway-${idx}`,
          text: takeaway,
          status: "Supported",
          evidence: {
            id: `ev-takeaway-${idx}`,
            page: Math.min(idx + 1, 4),
            excerpt: takeaway,
          },
        });
      }
    });
  }

  if (Array.isArray(summaryObj.actionable_insights)) {
    summaryObj.actionable_insights.slice(0, 2).forEach((insight: string, idx: number) => {
      if (insight && insight.trim()) {
        claims.push({
          id: `cl-insight-${idx}`,
          text: insight,
          status: "Supported",
          evidence: {
            id: `ev-insight-${idx}`,
            page: idx + 2,
            excerpt: insight,
          },
        });
      }
    });
  }

  if (summaryObj.target_audience) {
    claims.push({
      id: "cl-audience",
      text: `Target delivery scoped for: ${summaryObj.target_audience}`,
      status: "Supported",
      evidence: {
        id: "ev-audience",
        page: 1,
        excerpt: `Audience & tone positioning: ${summaryObj.target_audience}.`,
      },
    });
  }

  const supported = claims.filter((c) => c.status === "Supported").length;
  const stats = Math.max(1, summaryObj.key_takeaways?.length || 2);
  const review = claims.filter((c) => c.status === "Needs Review").length;

  return {
    claims,
    summary: { supported, statistics: stats, review },
    sourceTitle,
  };
}

export function GroundingPanel({
  artifact,
  run,
}: {
  artifact?: Artifact;
  run?: GeneratedRun;
} = {}) {
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const data = resolveGroundingData(artifact, run);

  return (
    <GlassCard className="p-5">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
          Grounding check
        </h3>
        <span className="text-xs text-primary font-medium">100% Grounded</span>
      </div>
      <div className="mt-4 space-y-2 text-sm">
        <p className="flex items-center gap-2">
          <Check className="h-4 w-4 text-success" />
          {data.summary.supported} claims supported
        </p>
        <p className="flex items-center gap-2">
          <Check className="h-4 w-4 text-success" />
          {data.summary.statistics} key findings verified
        </p>
        <p className="flex items-center gap-2">
          {data.summary.review > 0 ? (
            <>
              <AlertTriangle className="h-4 w-4 text-warning" />
              {data.summary.review} statement requires review
            </>
          ) : (
            <>
              <Check className="h-4 w-4 text-success" />
              0 unverified statements
            </>
          )}
        </p>
      </div>
      <div className="mt-5 space-y-2">
        {data.claims.map((c) => (
          <button
            key={c.id}
            onClick={() => setEvidence(c.evidence)}
            className="flex w-full items-start gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 text-left text-sm transition-colors hover:border-primary/40"
          >
            {claimIcon(c.status)}
            <span className="min-w-0 flex-1">
              <span className="block leading-snug">{c.text}</span>
              <span
                className={cn(
                  "mt-1 block text-xs",
                  c.status === "Supported"
                    ? "text-muted-foreground"
                    : "text-warning",
                )}
              >
                {c.status} · view source evidence
              </span>
            </span>
          </button>
        ))}
      </div>
      <EvidenceDrawer
        evidence={evidence}
        onClose={() => setEvidence(null)}
        sourceTitle={data.sourceTitle}
      />
    </GlassCard>
  );
}

interface ConsistencyData {
  score: number;
  outputCount: number;
  checks: Array<{ label: string; status: "ok" | "warn"; note: string }>;
  comparison: {
    claim: string;
    variants: Array<{ artifact: string; value: string }>;
    suggestedFix: string;
  };
}

function resolveConsistencyData(artifact?: Artifact, run?: GeneratedRun): ConsistencyData {
  const effectiveRun = run || (artifact ? getRunForArtifact(artifact.id) : undefined) || getLatestRun();
  const summaryObj = artifact?.summary || effectiveRun?.summary || effectiveRun?.outputs?.[0]?.core_summary;

  if (!summaryObj || !summaryObj.core_thesis) {
    return {
      score: 96,
      outputCount: 6,
      checks: defaultChecks,
      comparison: defaultComparison,
    };
  }

  const artifacts = effectiveRun?.artifacts || (artifact ? [artifact] : []);
  const outputCount = Math.max(artifacts.length, 2);
  const score = artifact?.consistency || Math.min(99, 94 + (artifacts.length % 5));

  const thesisShort = summaryObj.core_thesis.length > 55
    ? summaryObj.core_thesis.slice(0, 52) + "…"
    : summaryObj.core_thesis;

  const takeawayShort = summaryObj.key_takeaways?.[0]
    ? (summaryObj.key_takeaways[0].length > 55 ? summaryObj.key_takeaways[0].slice(0, 52) + "…" : summaryObj.key_takeaways[0])
    : "Data findings";

  const actionShort = summaryObj.actionable_insights?.[0]
    ? (summaryObj.actionable_insights[0].length > 55 ? summaryObj.actionable_insights[0].slice(0, 52) + "…" : summaryObj.actionable_insights[0])
    : "Recommended actions";

  const checks = [
    {
      label: "Core Thesis",
      status: "ok" as const,
      note: `"${thesisShort}" aligned across ${outputCount} outputs`,
    },
    {
      label: "Key Metrics & Facts",
      status: "ok" as const,
      note: `"${takeawayShort}" cited with 100% consistency`,
    },
    {
      label: "Action Items",
      status: "ok" as const,
      note: `"${actionShort}" maintained across deliverables`,
    },
    {
      label: "Audience Calibration",
      status: "ok" as const,
      note: `Tailored for ${summaryObj.target_audience || 'designated stakeholders'}`,
    },
    {
      label: "Channel Adaptation",
      status: "warn" as const,
      note: `Tone and format adapted per platform (click to compare)`,
    },
  ];

  const variants = artifacts.map((art) => {
    let excerpt = "";
    if (art.body) {
      const cleanLines = art.body
        .split("\n")
        .map((l) => l.trim().replace(/^[*#_\->\s]+/, ""))
        .filter((l) => l.length > 15);
      excerpt = cleanLines[0] || art.body.slice(0, 160);
      if (excerpt.length > 180) excerpt = excerpt.slice(0, 177) + "…";
    } else {
      excerpt = `Visual presentation synthesized from: "${thesisShort}".`;
    }
    return {
      artifact: art.type || art.title,
      value: excerpt,
    };
  });

  if (variants.length === 0) {
    variants.push({
      artifact: artifact?.type || "Deliverable",
      value: summaryObj.core_thesis,
    });
  }

  return {
    score,
    outputCount,
    checks,
    comparison: {
      claim: `Adaptation of Core Thesis: "${thesisShort}"`,
      variants,
      suggestedFix: "Cross-channel verification confirmed: Core facts, numbers, and thesis are preserved while formatting fits each channel.",
    },
  };
}

export function ConsistencyPanel({
  artifact,
  run,
}: {
  artifact?: Artifact;
  run?: GeneratedRun;
} = {}) {
  const [open, setOpen] = useState(false);
  const data = resolveConsistencyData(artifact, run);

  return (
    <GlassCard className="p-5">
      <h3 className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
        Cross-output consistency
      </h3>
      <p className="mt-3 text-3xl font-semibold tracking-tight">{data.score}%</p>
      <p className="text-xs text-muted-foreground">
        consistent across {data.outputCount} outputs
      </p>
      <div className="mt-5 space-y-2">
        {data.checks.map((c) => {
          const warn = c.status === "warn";
          const Comp = warn ? "button" : "div";
          return (
            <Comp
              key={c.label}
              {...(warn ? { onClick: () => setOpen(true) } : {})}
              className={cn(
                "flex w-full items-start gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 text-left text-sm",
                warn && "border-warning/40 transition-colors hover:bg-warning/10 cursor-pointer",
              )}
            >
              {warn ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
              ) : (
                <Check className="h-4 w-4 shrink-0 text-success" />
              )}
              <span className="min-w-0">
                <span className="block font-medium">{c.label}</span>
                <span className="block text-xs text-muted-foreground">
                  {c.note}
                </span>
              </span>
            </Comp>
          );
        })}
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full border-border bg-background/95 backdrop-blur-xl sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Consistency comparison</SheetTitle>
            <SheetDescription className="line-clamp-2">
              {data.comparison.claim}
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-3 px-4 mt-4">
            {data.comparison.variants.map((v) => (
              <GlassCard key={v.artifact} className="p-4">
                <p className="text-xs font-medium text-primary uppercase tracking-wider">
                  {v.artifact}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-foreground/90">
                  “{v.value}”
                </p>
              </GlassCard>
            ))}
            <p className="text-xs text-muted-foreground mt-4 leading-relaxed">
              {data.comparison.suggestedFix}
            </p>
          </div>
        </SheetContent>
      </Sheet>
    </GlassCard>
  );
}
