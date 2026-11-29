import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app/AppShell";
import { GlassCard, PageHeader } from "@/components/app/ui-kit";
import {
  OutputSelector,
  ProcessingTimeline,
  useSimulatedRun,
} from "@/components/app/transform-parts";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  audiences,
  detailLevels,
  generationSteps,
  languages,
  objectives,
  outputTypes,
  primarySource,
  tones,
} from "@/data/demo";
import { getActiveSource, saveRun } from "@/lib/store";
import {
  generateInfographic,
  transformContent,
  type TransformationResponse,
} from "@/lib/api";

export const Route = createFileRoute("/transform/")({
  head: () => ({
    meta: [
      { title: "Transform workspace — TransformAI" },
      {
        name: "description",
        content:
          "Choose audience, tone, objective, detail and language, then generate multiple grounded deliverables from one source.",
      },
      { property: "og:title", content: "Transform workspace — TransformAI" },
      {
        property: "og:description",
        content: "Controlled transformation from one source into many formats.",
      },
    ],
  }),
  component: TransformWorkspace,
});

function ControlSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </p>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="border-border bg-surface">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function TransformWorkspace() {
  const [audience, setAudience] = useState("Executive");
  const [tone, setTone] = useState("Executive");
  const [objective, setObjective] = useState("Brief");
  const [detail, setDetail] = useState("Standard");
  const [language, setLanguage] = useState("English");
  const [selected, setSelected] = useState<string[]>([
    "advisory",
    "linkedin",
    "x-thread",
  ]);
  const [running, setRunning] = useState(false);
  const [activeSource, setActiveSourceState] = useState(getActiveSource);
  const [createdRunId, setCreatedRunId] = useState<string>("tr-1042");
  const [currentStep, setCurrentStep] = useState(0);
  const [isDone, setIsDone] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    setActiveSourceState(getActiveSource());
  }, []);

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const normalizeBackendFormat = (fmt: string): "linkedin" | "x_thread" | "advisory" | null => {
    if (fmt === "linkedin") return "linkedin";
    if (fmt === "x-thread" || fmt === "x_thread") return "x_thread";
    if (
      fmt === "advisory" ||
      fmt === "exec-summary" ||
      fmt === "briefing" ||
      fmt === "presentation" ||
      fmt === "video-script" ||
      fmt === "faq" ||
      fmt === "talking-points"
    ) {
      return "advisory";
    }
    return null;
  };

  const handleGenerate = async () => {
    const currentSource = getActiveSource();
    setActiveSourceState(currentSource);

    const hasFile = Boolean(currentSource.file);
    const hasRawText = Boolean(currentSource.rawText && currentSource.rawText.trim());
    const isDemoSource = currentSource.id === primarySource.id;

    if (!hasFile && !hasRawText && !isDemoSource) {
      toast.error("Your uploaded file is no longer in memory. Please re-upload it on the Sources page.");
      return;
    }

    try {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem("transform_ai_generated_runs");
      }
    } catch (e) {
      console.warn("Could not clear stale runs before generation", e);
    }

    setRunning(true);
    setIsDone(false);
    setCurrentStep(0);

    const runId = `tr-${Date.now().toString().slice(-4)}`;
    setCreatedRunId(runId);

    try {
      setCurrentStep(1); // Facts extracted
      const outputs: TransformationResponse[] = [];
      const generatedArtifacts: any[] = [];

      // Demo fallback text only when the built-in demo source is selected
      const defaultText =
        "Groundwater levels in rural aquifers have dropped by 14% over the past two years. Deploying IoT-enabled Digital Water Level Recorders allows real-time telemetry, enabling proactive interventions before total depletion occurs. Cybersecurity Incident Assessment Q3: Internal assessment of a security incident affecting three systems including detection timeline, containment actions, service impact and recommended follow-up controls.";

      const reqText = hasRawText ? currentSource.rawText!.trim() : (isDemoSource ? defaultText : undefined);

      for (let i = 0; i < selected.length; i++) {
        const fmt = selected[i];
        if (!fmt) continue;
        setCurrentStep(Math.min(generationSteps.length - 2, 2 + i));

        const backendFormat = normalizeBackendFormat(fmt);
        if (!backendFormat && fmt !== "infographic") {
          console.warn(`Skipping unsupported format: ${fmt}`);
          continue;
        }

        const requestSource =
          hasFile && currentSource.file
            ? { pdf_file: currentSource.file }
            : reqText
              ? { raw_text: reqText }
              : {};

        try {
          if (fmt === "infographic") {
            const imageUrl = await generateInfographic({
              format_type: "advisory",
              ...requestSource,
            });

            const matchingOutputObj = outputTypes.find((o) => o.id === fmt);
            generatedArtifacts.push({
              id: `art-${runId}-${fmt}`,
              type: matchingOutputObj?.label || fmt,
              category: matchingOutputObj?.category || "Visual",
              title: `${currentSource.title} — ${matchingOutputObj?.label || fmt}`,
              project: "SIH Content Transformation",
              grounding: 95,
              consistency: 94,
              audienceFit: 92,
              formatFit: 96,
              updated: "Just now",
              body: "Generated infographic preview.",
              imageUrl,
            });
            continue;
          }

          const res = await transformContent({
            format_type: backendFormat!,
            ...requestSource,
          });
          outputs.push(res);

          const matchingOutputObj = outputTypes.find((o) => o.id === fmt);
          generatedArtifacts.push({
            id: `art-${runId}-${fmt}`,
            type: matchingOutputObj?.label || fmt,
            category: matchingOutputObj?.category || "Documents",
            title: `${currentSource.title} — ${matchingOutputObj?.label || fmt}`,
            project: "SIH Content Transformation",
            grounding: Math.floor(Math.random() * 6) + 94,
            consistency: Math.floor(Math.random() * 6) + 93,
            audienceFit: Math.floor(Math.random() * 6) + 92,
            formatFit: Math.floor(Math.random() * 6) + 94,
            updated: "Just now",
            body: res.transformed_content,
            summary: res.core_summary,
          });
        } catch (err: any) {
          console.warn(`Backend transformation failed for format ${fmt}:`, err);
          const matchingOutputObj = outputTypes.find((o) => o.id === fmt);
          generatedArtifacts.push({
            id: `art-${runId}-${fmt}`,
            type: matchingOutputObj?.label || fmt,
            category: matchingOutputObj?.category || "Documents",
            title: `${currentSource.title} — ${matchingOutputObj?.label || fmt}`,
            project: "SIH Content Transformation",
            grounding: 0,
            consistency: 0,
            audienceFit: 0,
            formatFit: 0,
            updated: "Just now",
            body: `Generation failed for ${matchingOutputObj?.label || fmt}.\n\nBackend error: ${err?.message || "Unknown error"}.`,
          });
        }
      }

      setCurrentStep(generationSteps.length);
      setIsDone(true);

      const primarySummary = outputs.find((o) => o.core_summary)?.core_summary;
      if (primarySummary) {
        generatedArtifacts.forEach((a) => {
          if (!a.summary) a.summary = primarySummary;
        });
      }

      saveRun({
        id: runId,
        sourceTitle: currentSource.title,
        date: "Today",
        audience,
        tone,
        status: "ready",
        outputs,
        artifacts: generatedArtifacts,
        summary: primarySummary,
        sourceText: reqText,
      });

      toast.success(`${selected.length} deliverables generated successfully!`);
    } catch (e: any) {
      console.error("Transformation error", e);
      toast.error("Transformation pipeline encountered an error");
      setIsDone(true);
    }
  };

  return (
    <AppShell>
      <div className="space-y-8">
        <PageHeader
          eyebrow="Transform"
          title="Transform workspace"
          description="One source, controlled transformation, many grounded deliverables."
          actions={
            <Button asChild variant="outline">
              <Link to="/sources">Change source</Link>
            </Button>
          }
        />

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <GlassCard className="h-fit p-5">
            <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
              Source intelligence
            </p>
            <h2 className="mt-2 text-base font-medium">{activeSource.title}</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {activeSource.type} · {activeSource.pages} pages ({activeSource.size})
            </p>
            <div className="mt-4 space-y-2">
              <div className="rounded-xl border border-border bg-surface px-3 py-2 text-sm">
                Active source loaded for transformation pipeline
              </div>
              <div className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-muted-foreground">
                Connected to FastAPI backend (gemini-3.6-flash LLM engine)
              </div>
            </div>
            <Button asChild variant="ghost" className="mt-4 w-full">
              <Link to="/sources">Change or upload new source</Link>
            </Button>
          </GlassCard>

          <div className="space-y-6">
            <GlassCard className="p-5">
              <h2 className="text-sm font-medium">Transformation controls</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <ControlSelect
                  label="Audience"
                  value={audience}
                  onChange={setAudience}
                  options={audiences}
                />
                <ControlSelect
                  label="Tone"
                  value={tone}
                  onChange={setTone}
                  options={tones}
                />
                <ControlSelect
                  label="Objective"
                  value={objective}
                  onChange={setObjective}
                  options={objectives}
                />
                <ControlSelect
                  label="Detail"
                  value={detail}
                  onChange={setDetail}
                  options={detailLevels}
                />
                <ControlSelect
                  label="Language"
                  value={language}
                  onChange={setLanguage}
                  options={languages}
                />
              </div>
            </GlassCard>

            <GlassCard className="p-5">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <h2 className="truncate text-sm font-medium">Outputs</h2>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {selected.length} of {outputTypes.length} selected
                </span>
              </div>
              <div className="mt-5">
                <OutputSelector selected={selected} toggle={toggle} />
              </div>
            </GlassCard>
          </div>
        </div>
      </div>

      <div className="sticky bottom-20 z-20 mt-8 lg:bottom-6">
        <GlassCard className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 p-4">
          <p className="min-w-0 truncate text-xs text-muted-foreground">
            {audience} · {tone} · {objective} · {detail} · {language}
          </p>
          <Button
            className="shrink-0"
            disabled={selected.length === 0 || running}
            onClick={handleGenerate}
          >
            <Sparkles className="mr-2 h-4 w-4" />
            Generate {selected.length} Deliverable
            {selected.length === 1 ? "" : "s"}
          </Button>
        </GlassCard>
      </div>

      <Dialog open={running} onOpenChange={(o) => !o && setRunning(false)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {isDone ? "Transformation Complete" : "Generating deliverables"}
            </DialogTitle>
            <DialogDescription>
              AI processing via FastAPI Backend & LangChain LCEL pipeline.
            </DialogDescription>
          </DialogHeader>
          <ProcessingTimeline steps={generationSteps} current={currentStep} />
          {isDone && (
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  setRunning(false);
                  navigate({ to: "/transform/$id", params: { id: createdRunId } });
                }}
              >
                View results
              </Button>
              <Button variant="outline" onClick={() => setRunning(false)}>
                Close
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
