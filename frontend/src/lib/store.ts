import { useState, useEffect } from "react";
import { Artifact, Source, primarySource, artifacts as initialArtifacts } from "@/data/demo";
import { TransformationResponse, saveDbRun, saveDbSource, fetchDbRuns, fetchDbSources } from "./api";

export interface CustomSource {
  id: string;
  title: string;
  type: string;
  pages: number;
  size: string;
  rawText?: string | undefined;
  file?: File | undefined;
  summary?: string | undefined;
  facts?: Array<{ id: string; text: string; confidence: number; evidence: { id: string; page: number; excerpt: string } }>;
}

export interface GeneratedRun {
  id: string;
  sourceTitle: string;
  date: string;
  audience: string;
  tone: string;
  status: "ready" | "processing" | "failed";
  outputs: TransformationResponse[];
  artifacts: Artifact[];
  summary?: any;
  sourceText?: string | undefined;
}

const ACTIVE_SOURCE_KEY = "transform_ai_active_source";
const ACTIVE_FILE_SESSION_KEY = "transform_ai_active_file";
const GENERATED_RUNS_KEY = "transform_ai_generated_runs";

// Keep the active File object in memory across client-side route transitions.
let inMemoryActiveFile: { id: string; file: File } | null = null;

function hasLocalStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function hasSessionStorage(): boolean {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

function persistFileToSession(id: string, file: File) {
  if (!hasSessionStorage() || file.size > 3 * 1024 * 1024) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      if (typeof reader.result !== "string") return;
      window.sessionStorage.setItem(
        ACTIVE_FILE_SESSION_KEY,
        JSON.stringify({ id, name: file.name, type: file.type, dataUrl: reader.result }),
      );
    } catch {
      // Ignore quota errors; inMemoryActiveFile still works for SPA navigation.
    }
  };
  reader.readAsDataURL(file);
}

function restoreFileFromSession(id: string): File | undefined {
  if (!hasSessionStorage()) return undefined;
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_FILE_SESSION_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { id?: string; name?: string; type?: string; dataUrl?: string };
    if (parsed.id !== id || !parsed.dataUrl || !parsed.name) return undefined;
    const [header, base64] = parsed.dataUrl.split(",");
    if (!header || !base64) return undefined;
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], parsed.name, { type: parsed.type || "application/pdf" });
  } catch {
    return undefined;
  }
}

export function getActiveSource(): CustomSource {
  try {
    if (!hasLocalStorage()) return {
      id: primarySource.id,
      title: primarySource.title,
      type: primarySource.type,
      pages: primarySource.pages,
      size: primarySource.size,
      summary: primarySource.summary,
    };
    const saved = window.localStorage.getItem(ACTIVE_SOURCE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as CustomSource;
      if (!parsed.file) {
        if (inMemoryActiveFile && inMemoryActiveFile.id === parsed.id) {
          parsed.file = inMemoryActiveFile.file;
        } else {
          const restored = restoreFileFromSession(parsed.id);
          if (restored) {
            inMemoryActiveFile = { id: parsed.id, file: restored };
            parsed.file = restored;
          }
        }
      }
      return parsed;
    }
  } catch (e) {
    console.error("Failed to parse active source", e);
  }
  return {
    id: primarySource.id,
    title: primarySource.title,
    type: primarySource.type,
    pages: primarySource.pages,
    size: primarySource.size,
    summary: primarySource.summary,
  };
}

export function setActiveSource(source: CustomSource) {
  try {
    if (source.file) {
      inMemoryActiveFile = { id: source.id, file: source.file };
      persistFileToSession(source.id, source.file);
    } else {
      inMemoryActiveFile = null;
      if (hasSessionStorage()) window.sessionStorage.removeItem(ACTIVE_FILE_SESSION_KEY);
    }

    if (!hasLocalStorage()) return;
    const dataToSave = { ...source };
    delete dataToSave.file; // Don't serialize binary File to localStorage
    if (source.file) {
      delete dataToSave.rawText;
    }
    window.localStorage.setItem(ACTIVE_SOURCE_KEY, JSON.stringify(dataToSave));
    saveDbSource(dataToSave).catch((err) => console.warn("Could not sync source to database:", err));
  } catch (e) {
    console.error("Failed to save active source", e);
  }
}

export function clearGeneratedRuns() {
  try {
    if (!hasLocalStorage()) return;
    window.localStorage.removeItem(GENERATED_RUNS_KEY);
  } catch (e) {
    console.error("Failed to clear generated runs", e);
  }
}

export function getStoredRuns(): GeneratedRun[] {
  try {
    if (!hasLocalStorage()) return [];
    const saved = window.localStorage.getItem(GENERATED_RUNS_KEY);
    if (saved) return JSON.parse(saved);
  } catch (e) {
    console.error("Failed to parse runs", e);
  }
  return [];
}

export function saveRun(run: GeneratedRun) {
  const runs = getStoredRuns();
  const existingIndex = runs.findIndex((r) => r.id === run.id);
  if (existingIndex >= 0) {
    runs[existingIndex] = run;
  } else {
    runs.unshift(run);
  }
  try {
    if (!hasLocalStorage()) return;
    window.localStorage.setItem(GENERATED_RUNS_KEY, JSON.stringify(runs));
    saveDbRun(run).catch((err) => console.warn("Could not sync run to database:", err));
  } catch (e) {
    console.error("Failed to save run", e);
  }
}

export function getRunById(id: string): GeneratedRun | undefined {
  const runs = getStoredRuns();
  return runs.find((r) => r.id === id);
}

export function getArtifactById(id: string): Artifact | undefined {
  const runs = getStoredRuns();
  for (const r of runs) {
    const found = r.artifacts.find((a) => a.id === id);
    if (found) return found;
  }
  return initialArtifacts.find((a) => a.id === id);
}

export function getRunForArtifact(id: string): GeneratedRun | undefined {
  const runs = getStoredRuns();
  return runs.find((r) => r.artifacts && r.artifacts.some((a) => a.id === id));
}

export function getLatestRun(): GeneratedRun | undefined {
  const runs = getStoredRuns();
  return runs.length > 0 ? runs[0] : undefined;
}
