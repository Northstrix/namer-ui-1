=== PATH: toolcraft-main\examples\studio-room\src\toolcraft\runtime\model-import\canonical\model-document-input-reader.ts ===
import {
  modelDocumentFailure,
  type ToolcraftModelDocumentValidationFailure,
  type ToolcraftModelDocumentValidationFailureCode,
} from "./model-document-validation-result";

const modelDocumentInputFailures = new WeakSet<object>();

export class ToolcraftModelDocumentInputFailure extends Error {
  readonly failure: ToolcraftModelDocumentValidationFailure;

  constructor(failure: ToolcraftModelDocumentValidationFailure) {
    super(failure.message);
    this.name = "ToolcraftModelDocumentInputFailure";
    this.failure = failure;
    modelDocumentInputFailures.add(this);
  }
}

export function isToolcraftModelDocumentInputFailure(
  value: unknown,
): value is ToolcraftModelDocumentInputFailure {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    modelDocumentInputFailures.has(value)
  );
}

export function throwInputFailure(
  code: ToolcraftModelDocumentValidationFailureCode,
  path: string,
  message: string,
): never {
  throw new ToolcraftModelDocumentInputFailure(
    modelDocumentFailure(code, path, message),
  );
}

export function guardInputAccess<T>(
  path: string,
  operation: () => T,
): T {
  try {
    return operation();
  } catch (error) {
    if (isToolcraftModelDocumentInputFailure(error)) {
      throw error;
    }

    throwInputFailure(
      "input-access-failed",
      path,
      `Canonical input could not be inspected safely at ${path}.`,
    );
  }
}

export function safeArrayIsArray(value: unknown, path: string): boolean {
  return guardInputAccess(path, () => Array.isArray(value));
}

type OwnDataProperty =
  | { found: false }
  | { found: true; value: unknown };

export function readOwnDataProperty(
  value: object,
  property: PropertyKey,
  path: string,
): OwnDataProperty {
  const descriptor = guardInputAccess(path, () =>
    Object.getOwnPropertyDescriptor(value, property),
  );

  if (descriptor === undefined) {
    return { found: false };
  }

  if (!("value" in descriptor)) {
    throwInputFailure(
      "accessor-property",
      path,
      `Canonical input accessor at ${path} is not allowed.`,
    );
  }

  return { found: true, value: descriptor.value };
}

export function readOwnDataValue(
  value: object,
  property: PropertyKey,
  path: string,
): unknown {
  const result = readOwnDataProperty(value, property, path);
  return result.found ? result.value : undefined;
}

type SnapshotArrayOptions = {
  beforeAllocate?: (length: number) => void;
  limitCode?: ToolcraftModelDocumentValidationFailureCode;
  limitMessage?: string;
  maxLength?: number;
};

export function snapshotInputArray(
  value: unknown,
  path: string,
  transform: (entry: unknown, index: number) => unknown,
  options: SnapshotArrayOptions = {},
): unknown {
  if (!safeArrayIsArray(value, path)) {
    return value;
  }

  const lengthValue = readOwnDataValue(value as object, "length", `${path}.length`);
  if (!Number.isSafeInteger(lengthValue) || (lengthValue as number) < 0) {
    throwInputFailure(
      "input-access-failed",
      `${path}.length`,
      `${path}.length is not a safe array length.`,
    );
  }

  const length = lengthValue as number;
  if (options.maxLength !== undefined && length > options.maxLength) {
    throwInputFailure(
      options.limitCode ?? "max-references-exceeded",
      path,
      options.limitMessage ?? `${path} exceeds its protected length limit.`,
    );
  }

  options.beforeAllocate?.(length);
  const snapshot = new Array<unknown>(length);
  for (let index = 0; index < length; index += 1) {
    const entry = readOwnDataProperty(value as object, index, `${path}[${index}]`);
    if (entry.found) {
      snapshot[index] = transform(entry.value, index);
    }
  }

  return snapshot;
}

export function canSnapshotObject(value: unknown, path: string): value is object {
  return (
    value !== null &&
    typeof value === "object" &&
    !safeArrayIsArray(value, path)
  );
}


=== PATH: toolcraft-main\examples\studio-room\scripts\toolcraft-motion-reference-publication-isolation.test.mjs ===
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  writeCanonicalToolcraftMotionReferenceEvidence,
} from "../src/app/acceptance/motion-reference-evidence.mjs";
import {
  createToolcraftMotionPublicationEvidenceGroup,
} from "./toolcraft-motion-reference-publication.fixtures.mjs";
import {
  publishToolcraftMotionReferenceStudies,
} from "./toolcraft-motion-reference-publication.mjs";

async function exists(target) {
  return fs.stat(target).then(() => true, (error) => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
}

async function writeStudy(directory, evidence, sheetBytes) {
  await fs.mkdir(directory, { recursive: true });
  await Promise.all([
    fs.writeFile(path.join(directory, "contact-sheet.png"), sheetBytes),
    fs.writeFile(path.join(directory, "evidence.json"),
      writeCanonicalToolcraftMotionReferenceEvidence(evidence)),
  ]);
}

async function fixture(context) {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), "motion-isolation-"));
  context.after(() => fs.rm(rootDir, { force: true, recursive: true }));
  const finalRoot = path.join(rootDir, "src", "app", "reference-studies");
  const temporaryRoot = path.join(rootDir, ".toolcraft", "tmp");
  await Promise.all([
    fs.mkdir(finalRoot, { recursive: true }),
    fs.mkdir(temporaryRoot, { recursive: true }),
  ]);
  const createSource = async (sourceCharacter, count) => {
    const group = createToolcraftMotionPublicationEvidenceGroup({
      count, sourceCharacter,
    });
    const finalDirectories = group.evidences.map(({ studyId }) =>
      path.join(finalRoot, studyId));
    await Promise.all(group.evidences.map((evidence, index) =>
      writeStudy(finalDirectories[index], evidence, group.sheetBytes[index])));
    return {
      ...group,
      finalDirectories,
      finalRoot,
      lockDirectory: path.join(temporaryRoot, `${group.referenceId}.lock`),
      rootDir,
      temporaryRoot,
    };
  };
  return {
    a: await createSource("a", 2),
    b: await createSource("b", 1),
    finalRoot,
    rootDir,
  };
}

async function stage(source, label) {
  const stagingRoot = path.join(
    source.temporaryRoot, `work-${label}`, `${source.referenceId}.staging`,
  );
  const stagingDirectories = [];
  for (const [index, evidence] of source.evidences.entries()) {
    const directory = path.join(stagingRoot, evidence.studyId);
    await writeStudy(directory, evidence, source.sheetBytes[index]);
    stagingDirectories.push(directory);
  }
  return { ...source, stagingDirectories, stagingRoot };
}

function settings(source, fileSystem = fs) {
  return {
    fileSystem,
    lockLeaseMilliseconds: 500,
    lockDirectory: source.lockDirectory,
    now: () => 1_000,
    pid: 444,
    publicationGroup: {
      evidences: source.evidences,
      referenceStudiesRoot: source.finalRoot,
      rootDir: source.rootDir,
      stagingRoot: source.stagingRoot,
    },
    sourceIdentity: source.referenceId,
    tokenFactory: () => `token-${source.referenceId}`,
  };
}

function publish(source, fileSystem) {
  return publishToolcraftMotionReferenceStudies(
    source.finalDirectories.map((finalDirectory, index) => ({
      finalDirectory,
      stagingDirectory: source.stagingDirectories[index],
    })),
    settings(source, fileSystem),
  );
}

test("transaction backups stay outside the committed artifact root",
  async (context) => {
    const value = await fixture(context);
    const a = await stage(value.a, "a");
    const renames = [];
    await publish(a, {
      ...fs,
      rename: async (from, to) => {
        renames.push([from, to]);
        return fs.rename(from, to);
      },
    });
    const transactionRoot = path.join(
      a.temporaryRoot, `${a.referenceId}.transaction`,
    );
    assert.deepEqual(renames.filter(([from]) =>
      a.finalDirectories.includes(from)), a.finalDirectories.map((finalDirectory) => [
      finalDirectory, path.join(transactionRoot, path.basename(finalDirectory)),
    ]));
    assert.deepEqual((await fs.readdir(value.finalRoot)).sort(), [
      ...a.finalDirectories, ...value.b.finalDirectories,
    ].map((directory) => path.basename(directory)).sort());
  });

test("a partial real source transaction is invisible to another source",
  async (context) => {
    const value = await fixture(context);
    const a = await stage(value.a, "a");
    const b = await stage(value.b, "b");
    let releaseA;
    let reportPaused;
    const paused = new Promise((resolve) => { reportPaused = resolve; });
    const resume = new Promise((resolve) => { releaseA = resolve; });
    let held = false;
    const aFileSystem = {
      ...fs,
      rename: async (from, to) => {
        await fs.rename(from, to);
        if (!held && from === a.stagingDirectories[0] &&
            to === a.finalDirectories[0]) {
          held = true;
          reportPaused();
          await resume;
        }
      },
    };
    const aPublication = publish(a, aFileSystem);
    await paused;

    assert.equal(await exists(a.finalDirectories[0]), true);
    assert.equal(await exists(a.finalDirectories[1]), false);
    const bMutations = [];
    const bFileSystem = {
      ...fs,
      rename: async (from, to) => {
        bMutations.push([from, to]);
        return fs.rename(from, to);
      },
      rm: async (target, options) => {
        bMutations.push([target]);
        return fs.rm(target, options);
      },
    };
    await publish(b, bFileSystem);
    assert.equal(await exists(b.finalDirectories[0]), true);
    assert.equal(bMutations.some((paths) => paths.some((target) =>
      a.finalDirectories.includes(target) ||
      target.includes(`${a.referenceId}.transaction`))), false);

    releaseA();
    await aPublication;
    assert.deepEqual((await fs.readdir(value.finalRoot)).sort(), [
      ...a.finalDirectories, ...b.finalDirectories,
    ].map((directory) => path.basename(directory)).sort());
  });

test("retained cleanup residue is source-owned and cleaned by that source later",
  async (context) => {
    const value = await fixture(context);
    let a = await stage(value.a, "a-first");
    const b = await stage(value.b, "b");
    let retainedBackup;
    const cleanupFailure = {
      ...fs,
      rm: async (target, options) => {
        if (target.includes(`${a.referenceId}.transaction`) &&
            retainedBackup === undefined) {
          retainedBackup = target;
          throw Object.assign(new Error("retained A cleanup"), { code: "EBUSY" });
        }
        return fs.rm(target, options);
      },
    };
    const aResult = await publish(a, cleanupFailure);
    assert.equal(aResult.committed, true);
    assert.equal(await exists(retainedBackup), true);

    await publish(b);
    assert.equal(await exists(retainedBackup), true);

    a = await stage(value.a, "a-later");
    await publish(a);
    assert.equal(await exists(retainedBackup), false);
    assert.equal(await exists(value.b.finalDirectories[0]), true);
  });

test("same-source residue without its journal fails closed", async (context) => {
  const value = await fixture(context);
  let a = await stage(value.a, "a-first");
  let retainedBackup;
  await publish(a, {
    ...fs,
    rm: async (target, options) => {
      if (target.includes(`${a.referenceId}.transaction`) &&
          retainedBackup === undefined) {
        retainedBackup = target;
        throw Object.assign(new Error("retain backup"), { code: "EBUSY" });
      }
      return fs.rm(target, options);
    },
  });
  await fs.rm(`${a.lockDirectory}.publication.json`);
  a = await stage(value.a, "a-unexpected");

  await assert.rejects(() => publish(a), /unexplained transaction residue/iu);
  assert.equal(await exists(retainedBackup), true);
});


=== PATH: toolcraft-main\examples\work-with-masks\src\toolcraft\runtime\model-import\topology\apply-model-repair.ts ===
import type { ToolcraftModelDocument } from "../canonical/model-document";
import { deriveToolcraftModelRepair } from "./model-repair-execution";
import { analyzeToolcraftModelWithoutRepairPlanning } from "./model-topology-analysis";
import type {
  ToolcraftModelRepairOperation,
  ToolcraftModelRepairPlan,
} from "./model-repair-plan";

export function applyToolcraftModelRepair(
  document: ToolcraftModelDocument,
  plan: ToolcraftModelRepairPlan,
): ToolcraftModelDocument {
  const repaired = deriveToolcraftModelRepair(document, plan);
  const proof = analyzeToolcraftModelWithoutRepairPlanning(
    repaired,
    plan.profile,
  );
  const hasUnresolvedRepair = proof.diagnostics.some(({ severity }) =>
    severity === "fatal" || severity === "repairable"
  );
  if (hasUnresolvedRepair ||
      (plan.profile === "solid-mesh" && proof.outcome !== "clean")) {
    throw new Error(`Repair plan did not prove ${plan.profile} compliance.`);
  }
  return repaired;
}

export type {
  ToolcraftModelRepairOperation,
  ToolcraftModelRepairPlan,
};


=== PATH: toolcraft-main\examples\editorial-pattern-studio\docs\toolcraft\README.md ===
# Toolcraft Template Local Docs

This folder is the local operational reference for a standalone Toolcraft template app.

Use `../../AGENTS.md` as the entry contract, then read `workflow.md` before planning or editing app work. Use the remaining docs when a decision needs more detail:

The starter app itself is intentionally neutral. It should show the Toolcraft canvas/upload/toolbar baseline only until the product schema is authored. Demo controls, prompt inputs, layers, and timeline belong in tests/docs or in a real generated product that needs them.

## Core modules

`workflow.md` routes agents to these focused modules. Read every module listed for the task type; each module is intended to be small enough to read fully without relying on truncated terminal output.

- `core/runtime-boundary.md` — Toolcraft shell, allowed extension points, canvas boundary, and generated-app source boundary.
- `core/setup-export.md` — required Setup, canvas sizing, render scale, Timeline switch, Background, Image Export, Video Export, and sticky export actions.
- `core/control-selection.md` — built-in control fit, exact owners, compound controls, actions, collection actions, vector ownership, and custom control gate.
- `core/layout.md` — sections, dependency cohesion, headers, reset, spacing, dividers, labels, inline rows, actions layout, colors, select, and segmented fit.
- `core/media-upload.md` — file/image upload, multi-upload, sorting, transform actions, canvas source images, default assets, and source material behavior.
- `core/timeline-animation.md` — animation intent, timeline requirement, compact/extended timeline, seamless forward loops, duration changes, keyframes, and video timing.
- `core/performance.md` — verification triggers, workload fixtures, media/pixel workloads, render scale, live slider responsiveness, renderer pipeline inventory, and optimization evidence.
- `core/reference-study.md` — reference-runtime clone, feature inventory, reference study, Figma source, video references, acceptance mapping, and worklog evidence.

The broad docs below remain compatibility and topic references. They do not replace `workflow.md` routing or the `core/*` modules.

1. `workflow.md` — required preflight, task routing, worklog gate, and verification routing.
2. `assembly-workflow.md` — how the app must be assembled.
3. `decision-contract.md` — hard rules, defaults, heuristics, and escape hatches.
4. `schema-reference.md` — how to write `src/app/app-schema.ts`.
5. `component-rules.md` — component-specific layout and behavior rules.
6. `acceptance-testing.md` — how every visible entity proves it works.
7. `performance.md` — performance matrix and responsiveness gates.
8. `renderer-technique.md` — how to choose DOM, SVG, Canvas 2D, WebGL, WebGPU, or mixed rendering.
9. `agent-worklog.md` — implementation decision trail, evidence, verification, and risks.
10. `custom-controls.md` — how to register custom controls without editing `src/toolcraft`.

`agent-worklog.md` starts as a neutral starter template. Once the folder becomes a product, change it to `Mode: product`, add `Decision Trail` entries for significant implementation passes, and record concrete renderer, timeline, layers, controls, export, and performance decisions with evidence. Each iteration must explain the user-visible result, source/reference checked, contract rules applied, rejected alternatives, and state/output mapping so later debugging can reconstruct why the app was built that way. The final test gate fails if this worklog is missing, stale, lacks decision-trail fields, or lacks verification.

Every implementation pass must choose a verification tier before editing. Use the smallest tier that covers the changed surface, and move one tier higher when unsure.

| Tier | Use for | Typical command |
| --- | --- | --- |
| Tier 0 | Docs/copy only | targeted docs/typecheck |
| Tier 1 | One control or panel visual state | targeted test + focused browser check |
| Tier 2 | Schema, defaults, persistence, actions, product mapping | `npm run verify:quick` + relevant browser acceptance |
| Tier 3 | Renderer, canvas, timeline, layers, upload, export, zoom, heavy controls, or a touched performance-sensitive path | `npm run verify:quick` + targeted browser checks, plus targeted perf scenarios only for the touched path |
| Tier 4 | Final delivery, fresh export, runtime/template/contract changes, broad renderer/product rewrites | `npm run verify:final`; for the first working product version also run and pass a browser performance checkpoint with the agent-controlled browser when available, using `npm run verify:perf` only as fallback |

Run the full performance checkpoint only when the first working app version exists, or when the user explicitly asks to optimize performance, fix lag, remove jank, speed up animation, stabilize drag/zoom, or otherwise complains about performance. Prefer the current AI agent's controlled browser. Use `npm run verify:perf` only when no agent browser is available or in CI/non-agent automation.

Performance fixtures use `loadProfile` for reasoned workload ceilings: test the product hard limit first, and only lower the guaranteed `smoothTarget` in 10 percent steps with failed-measurement and optimization evidence. Ranges above the smooth target must be treated as experimental, not silently guaranteed.

The first working product app version is not complete until `npm run verify:final` and the required browser performance checkpoint have passed and the worklog records the runner as `agent-browser` or `playwright-fallback`. Do not report final delivery when required checks are failed, incomplete, pending, blocked, or listed as skipped. After the first working version, a skipped full performance run is valid only when the worklog explicitly says the full performance checkpoint is not required for a post-first-working non-performance edit.

Fresh folders or dependency changes need `npm install` before verification. Final delivery still starts the local app after the gate:

```bash
npm run verify:final
npm run verify:perf # Playwright fallback when no agent browser is available or in CI/non-agent automation
npm run dev
```

Do not kill existing local servers to free `3002` during a first start. Dev, preview, and browser verification prefer `3002`, then move to the next free port only while assigning this app's first saved port. After that, normal dev/preview starts use the saved port; if that port is already serving this app, report the existing URL instead of creating a second server. A launch is successful only after the selected port serves this app's Toolcraft server identity endpoint plus the `toolcraft-app-title` marker from `index.html`; never trust a port only because some server responds there. When restarting the same app server, use `npm run dev:restart` or `npm run preview:restart`; restart mode reuses the saved app port and stops only the listener on that exact port before starting again, forcing it only when the soft stop does not release the port, then verifies the identity before saving/reporting the port.


=== PATH: toolcraft-main\examples\studio-room\src\toolcraft\runtime\react\app-shell\toolcraft-pipeline-context.tsx ===
"use client";

import * as React from "react";

import {
  createToolcraftRendererPipelineRuntimeOwner,
  type AnyToolcraftRendererPipelineRegistration,
  type ToolcraftRendererPipelineClient,
} from "../../rendering";
import { ToolcraftPipelineEvidenceBridge } from "./toolcraft-pipeline-evidence";

export const ToolcraftPipelineContext =
  React.createContext<ToolcraftRendererPipelineClient | null>(null);

export function ToolcraftPipelineProvider({
  children,
  registration,
}: {
  children: React.ReactNode;
  registration: AnyToolcraftRendererPipelineRegistration;
}): React.JSX.Element {
  const owner = React.useMemo(
    () => createToolcraftRendererPipelineRuntimeOwner(registration),
    [registration],
  );
  const committedOwner = React.useRef(owner);

  React.useLayoutEffect(() => {
    const previousOwner = committedOwner.current;
    committedOwner.current = owner;
    if (previousOwner !== owner) {
      previousOwner.disposeAutomatically();
    }
  }, [owner]);

  React.useLayoutEffect(() => owner.acquire(), [owner]);

  return (
    <ToolcraftPipelineContext.Provider value={owner.client}>
      {children}
      <ToolcraftPipelineEvidenceBridge client={owner.client} />
    </ToolcraftPipelineContext.Provider>
  );
}


=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\ui\components\composites\table.tsx ===
import { sanitizeComposedHostProps, type SafeComposedHostElementProps } from "../primitives/sanitize-composed-host-props";

import { cn } from "../../lib/utils";
import {
} from "../primitives";

function Table({ className, ...props }: SafeComposedHostElementProps<"table">) {
  return (
    <div data-slot="table-container" className="relative w-full overflow-x-auto">
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-xs", className)}
        {...sanitizeComposedHostProps(props)}
      />
    </div>
  );
}

function TableHeader({ className, ...props }: SafeComposedHostElementProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn(
        "[&_tr]:border-b [&_tr]:border-[color:color-mix(in_oklab,var(--border)_10%,transparent)]",
        className,
      )}
      {...sanitizeComposedHostProps(props)}
    />
  );
}

function TableBody({ className, ...props }: SafeComposedHostElementProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...sanitizeComposedHostProps(props)}
    />
  );
}

function TableFooter({ className, ...props }: SafeComposedHostElementProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t border-[color:color-mix(in_oklab,var(--border)_10%,transparent)] bg-[color:color-mix(in_oklab,var(--muted)_50%,transparent)] font-medium [&>tr]:last:border-b-0",
        className,
      )}
      {...sanitizeComposedHostProps(props)}
    />
  );
}

function TableRow({ className, ...props }: SafeComposedHostElementProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b border-[color:color-mix(in_oklab,var(--border)_10%,transparent)] transition-colors hover:bg-[color:color-mix(in_oklab,var(--muted)_50%,transparent)] data-[state=selected]:bg-[color:var(--muted)]",
        className,
      )}
      {...sanitizeComposedHostProps(props)}
    />
  );
}

function TableHead({ className, ...props }: SafeComposedHostElementProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-[color:var(--foreground)] [&:has([role=checkbox])]:pr-0",
        className,
      )}
      {...sanitizeComposedHostProps(props)}
    />
  );
}

function TableCell({ className, ...props }: SafeComposedHostElementProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn("p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0", className)}
      {...sanitizeComposedHostProps(props)}
    />
  );
}

function TableCaption({ className, ...props }: SafeComposedHostElementProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-xs text-[color:var(--muted-foreground)]", className)}
      {...sanitizeComposedHostProps(props)}
    />
  );
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
};


=== PATH: toolcraft-main\examples\vesta-split-flap\src\creative-apps-kit\template-runtime\contracts\index.ts ===
export * from "./component-contracts";
export * from "./decision-contracts";
export * from "./types";


=== PATH: toolcraft-main\examples\vesta-split-flap\docs\superpowers\plans\2026-06-18-vestaboard-letter-speed-duration-implementation.md ===
# Vestaboard Letter Speed And Duration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace single-step phrase duration timing with duration spread plus launch speed so simultaneous outgoing letters are derived from overlap.

**Architecture:** Keep the existing Creative Apps Kit schema and DOM/Canvas renderer. Update only app-specific schema, model, acceptance/performance metadata, tests, browser scenarios, and worklog. The renderer continues to consume `buildVestaboardModel`; the timing schedule stays inside `vestaboard-model.ts`.

**Tech Stack:** TypeScript, Creative Apps Kit schema controls, Vitest, Playwright.

---

### Task 1: Schema And Metadata

**Files:**
- Modify: `src/app/app-schema.ts`
- Modify: `src/app/app-acceptance.ts`
- Modify: `src/app/app-performance.ts`
- Modify: `src/app/app-acceptance.test.ts`
- Modify: `src/app/app-schema.test.ts`

- [ ] **Step 1: Rename timing range and add speed control**

Change Board Message controls so `Duration spread` targets `board.text.letterDurationRange` and new `Letter speed` targets `board.text.letterSpeed`.

- [ ] **Step 2: Update acceptance and performance rows**

Replace "Cell duration" naming with "Duration spread" and add an acceptance/performance row for `Letter speed`.

- [ ] **Step 3: Update schema-order and metadata tests**

Expect both `board.text.letterDurationRange` and `board.text.letterSpeed` in product control order and workload targets.

### Task 2: Timing Model

**Files:**
- Modify: `src/app/vestaboard-model.ts`
- Modify: `src/app/app-schema.test.ts`

- [ ] **Step 1: Add settings fields**

Resolve `letterDurationRange` from `board.text.letterDurationRange`, falling back to legacy `board.text.cellDurationRange`, and resolve `letterSpeed` from `board.text.letterSpeed`.

- [ ] **Step 2: Replace single active removal phase**

Use a deterministic per-letter schedule: start time from speed-compressed launch window, duration from seeded range, active flicker while `start <= progress < end`, removed after `end`.

- [ ] **Step 3: Add tests**

Add Vitest coverage showing higher speed and longer duration produce more active outgoing letters at the same playback progress, while final target text remains correct.

### Task 3: Browser And Worklog

**Files:**
- Modify: `e2e/app-controls.spec.ts`
- Modify: `docs/creative-apps-kit/agent-worklog.md`

- [ ] **Step 1: Update browser controls**

Drag `Duration spread`, `Letter speed`, and existing `Outgoing opacity` in targeted browser tests.

- [ ] **Step 2: Run verification**

Run `pnpm verify:quick`, `pnpm build`, and targeted Playwright grep for timing and phrase animation.

- [ ] **Step 3: Record evidence**

Update worklog decisions and verification with the new timing model and commands.


=== PATH: toolcraft-main\examples\neon-globe\src\toolcraft\ui\components\composites\dropdown-menu.tsx ===
import * as React from "react";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";

import { cn } from "../../lib/utils";
import { PrimitiveArrowIcon } from "../primitives";
import { CheckIcon } from "@phosphor-icons/react";

function DropdownMenu({ ...props }: MenuPrimitive.Root.Props) {
  return <MenuPrimitive.Root data-slot="dropdown-menu" {...props} />;
}

function DropdownMenuPortal({
  ...props
}: MenuPrimitive.Portal.Props): React.JSX.Element {
  return <MenuPrimitive.Portal data-slot="dropdown-menu-portal" {...props} />;
}

function DropdownMenuTrigger({
  className,
  ...props
}: MenuPrimitive.Trigger.Props) {
  return (
    <MenuPrimitive.Trigger
      data-slot="dropdown-menu-trigger"
      className={cn(
        "[&:not(:focus):not([aria-expanded=true]):not([data-open]):not([data-popup-open]):not([data-state=open]):hover]:!border-[color:color-mix(in_oklab,var(--border)_20%,transparent)]",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuContent({
  align = "start",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  className,
  ...props
}: MenuPrimitive.Popup.Props &
  Pick<
    MenuPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset"
  >) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        className="isolate z-50 outline-none"
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
      >
        <MenuPrimitive.Popup
          data-slot="dropdown-menu-content"
          className={cn(
            "floating-popup-surface z-50 max-h-(--available-height) w-(--anchor-width) min-w-32 origin-(--transform-origin) overflow-x-hidden overflow-y-auto whitespace-nowrap rounded-lg border p-1 popup-text-xs-plus text-[color:var(--popover-foreground)] duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:overflow-hidden data-closed:fade-out-0 data-closed:zoom-out-95",
            className,
          )}
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

function DropdownMenuGroup({ ...props }: MenuPrimitive.Group.Props) {
  return <MenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />;
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: MenuPrimitive.GroupLabel.Props & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.GroupLabel
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={cn(
        "px-2 py-1.5 popup-text-xs-plus text-[color:color-mix(in_oklab,var(--foreground)_60%,transparent)] data-inset:pl-7.5",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuItem({
  className,
  inset,
  variant = "default",
  ...props
}: MenuPrimitive.Item.Props & {
  inset?: boolean;
  variant?: "default" | "destructive";
}) {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-inset={inset}
      data-variant={variant}
      className={cn(
        "group/dropdown-menu-item relative flex min-h-7 cursor-pointer items-center gap-2 rounded-md px-2 py-1 popup-text-xs-plus leading-normal tracking-tight font-medium outline-hidden select-none hover:bg-[color:color-mix(in_oklab,var(--foreground)_5%,transparent)] focus:bg-[color:color-mix(in_oklab,var(--foreground)_5%,transparent)] focus:text-[color:var(--accent-foreground)] not-data-[variant=destructive]:focus:**:text-[color:var(--accent-foreground)] data-inset:pl-7.5 data-[variant=destructive]:text-[color:var(--destructive)] data-[variant=destructive]:hover:bg-[color:color-mix(in_oklab,var(--destructive)_10%,transparent)] data-[variant=destructive]:focus:bg-[color:color-mix(in_oklab,var(--destructive)_10%,transparent)] data-[variant=destructive]:focus:text-[color:var(--destructive)] data-[variant=destructive]:[&_[data-slot=dropdown-menu-shortcut]]:text-[color:var(--destructive)] data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5 data-[variant=destructive]:*:[svg]:text-[color:var(--destructive)]",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuSub({ ...props }: MenuPrimitive.SubmenuRoot.Props) {
  return <MenuPrimitive.SubmenuRoot data-slot="dropdown-menu-sub" {...props} />;
}

function DropdownMenuSubTrigger({
  className,
  inset,
  children,
  ...props
}: MenuPrimitive.SubmenuTrigger.Props & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.SubmenuTrigger
      data-slot="dropdown-menu-sub-trigger"
      data-inset={inset}
      className={cn(
        "flex min-h-7 cursor-pointer items-center gap-2 rounded-md px-2 py-1 popup-text-xs-plus leading-normal tracking-tight font-medium outline-hidden select-none hover:bg-[color:color-mix(in_oklab,var(--foreground)_5%,transparent)] focus:bg-[color:color-mix(in_oklab,var(--foreground)_5%,transparent)] focus:text-[color:var(--accent-foreground)] not-data-[variant=destructive]:focus:**:text-[color:var(--accent-foreground)] data-inset:pl-7.5 data-popup-open:bg-[color:color-mix(in_oklab,var(--foreground)_5%,transparent)] data-popup-open:text-[color:var(--accent-foreground)] data-open:bg-[color:color-mix(in_oklab,var(--foreground)_5%,transparent)] data-open:text-[color:var(--accent-foreground)] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        className,
      )}
      {...props}
    >
      {children}
      <PrimitiveArrowIcon className="ml-auto" direction="right" />
    </MenuPrimitive.SubmenuTrigger>
  );
}

function DropdownMenuSubContent({
  align = "start",
  alignOffset = -3,
  side = "right",
  sideOffset = 0,
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuContent>) {
  return (
    <DropdownMenuContent
      data-slot="dropdown-menu-sub-content"
      className={cn("w-auto min-w-32", className)}
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

function DropdownMenuCheckboxItem({
  className,
  children,
  checked,
  inset,
  ...props
}: MenuPrimitive.CheckboxItem.Props & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      data-inset={inset}
      className={cn(
        "relative flex min-h-7 cursor-pointer items-center gap-2 rounded-md py-1.5 pr-8 pl-2 popup-text-xs-plus leading-normal tracking-tight font-medium outline-hidden select-none hover:bg-[color:color-mix(in_oklab,var(--foreground)_5%,transparent)] focus:bg-[color:color-mix(in_oklab,var(--foreground)_5%,transparent)] focus:text-[color:var(--accent-foreground)] focus:**:text-[color:var(--accent-foreground)] data-inset:pl-7.5 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        className,
      )}
      checked={checked}
      {...props}
    >
      <span
        className="pointer-events-none absolute right-2 flex items-center justify-center"
        data-slot="dropdown-menu-checkbox-item-indicator"
      >
        <MenuPrimitive.CheckboxItemIndicator>
          <CheckIcon />
        </MenuPrimitive.CheckboxItemIndicator>
      </span>
      {children}
    </MenuPrimitive.CheckboxItem>
  );
}

function DropdownMenuRadioGroup({ ...props }: MenuPrimitive.RadioGroup.Props) {
  return (
    <MenuPrimitive.RadioGroup
      data-slot="dropdown-menu-radio-group"
      {...props}
    />
  );
}

function DropdownMenuRadioItem({
  className,
  children,
  inset,
  ...props
}: MenuPrimitive.RadioItem.Props & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      data-inset={inset}
      className={cn(
        "relative flex min-h-7 cursor-pointer items-center gap-2 rounded-md py-1.5 pr-8 pl-2 popup-text-xs-plus leading-normal tracking-tight font-medium outline-hidden select-none hover:bg-[color:color-mix(in_oklab,var(--foreground)_5%,transparent)] focus:bg-[color:color-mix(in_oklab,var(--foreground)_5%,transparent)] focus:text-[color:var(--accent-foreground)] focus:**:text-[color:var(--accent-foreground)] data-inset:pl-7.5 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        className,
      )}
      {...props}
    >
      <span
        className="pointer-events-none absolute right-2 flex items-center justify-center"
        data-slot="dropdown-menu-radio-item-indicator"
      >
        <MenuPrimitive.RadioItemIndicator>
          <CheckIcon />
        </MenuPrimitive.RadioItemIndicator>
      </span>
      {children}
    </MenuPrimitive.RadioItem>
  );
}

function DropdownMenuSeparator({
  className,
  ...props
}: MenuPrimitive.Separator.Props) {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn("floating-popup-separator -mx-1 my-1 h-px", className)}
      {...props}
    />
  );
}

function DropdownMenuShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn(
        "ml-auto text-[0.625rem] tracking-widest text-[color:var(--muted-foreground)] group-focus/dropdown-menu-item:text-[color:var(--accent-foreground)]",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuSubText({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="dropdown-menu-subtext"
      className={cn(
        "text-xs font-normal !text-[color:color-mix(in_oklab,var(--foreground)_60%,transparent)]",
        className,
      )}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSubText,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
};


=== PATH: toolcraft-main\examples\frozen\src\app\frozen\frozen-source-controls.ts ===
import type { ToolcraftControlSectionSchema } from "@/toolcraft/runtime";

import { frozenDefaultSceneValues } from "./frozen-default-scene";
import {
  frozenModelTriangleBudgetMinimum,
  frozenSourceTriangleLimit,
} from "./frozen-model";

const modelVisibleWhen = { equals: "model", target: "source.mode" } as const;
const imageVisibleWhen = { equals: "image", target: "source.mode" } as const;

export const frozenSourceControlSection = {
  controls: {
    sourceMode: {
      defaultValue: frozenDefaultSceneValues["source.mode"],
      description: "Chooses an uploaded 3D mesh or a volumetric image slab.",
      label: "Type",
      options: [
        { label: "3D", value: "model" },
        { label: "Image", value: "image" },
      ],
      orderRole: "mode",
      performanceReason: "Switches between independently prepared source branches.",
      performanceRole: "responsiveness",
      semanticGroup: "active-source",
      target: "source.mode",
      type: "segmented",
    },
    modelFile: {
      accept:
        ".glb,.obj,.stl,.zip,model/gltf-binary,model/stl,text/plain,application/zip,application/x-zip-compressed,application/octet-stream",
      assetKind: "file",
      defaultValue: null,
      description:
        "Loads a textured GLB or a ZIP containing glTF/OBJ, material files, and textures. OBJ and STL without materials use a neutral fallback.",
      label: "Model package",
      orderRole: "input",
      performanceReason: "Import prepares source geometry bounded at 30,000 triangles once.",
      performanceRole: "responsiveness",
      semanticGroup: "active-source",
      target: "source.model",
      type: "fileDrop",
      visibleWhen: modelVisibleWhen,
    },
    modelTriangleBudget: {
      defaultValue: frozenDefaultSceneValues["source.modelTriangleBudget"],
      description:
        "Simplifies larger static meshes while preserving UVs and normals; set 30,000 to keep every accepted source triangle.",
      label: "Mesh budget",
      max: frozenSourceTriangleLimit,
      min: frozenModelTriangleBudgetMinimum,
      orderRole: "input",
      performanceReason:
        "Bounds source geometry reused by preview, Melt Brush projection, and export.",
      performanceRole: "workload",
      semanticGroup: "active-source",
      sliderValueKind: "continuous",
      step: 1_000,
      target: "source.modelTriangleBudget",
      type: "slider",
      visibleWhen: modelVisibleWhen,
    },
    modelExposure: {
      defaultValue: frozenDefaultSceneValues["source.modelExposure"],
      description:
        "Scales the final model and texture radiance before ACES tone mapping without changing the ice.",
      label: "Exposure",
      max: 3,
      min: -3,
      orderRole: "detail",
      performanceReason:
        "Updates one fixed-cost retained source-material uniform without rebuilding geometry or textures.",
      performanceRole: "responsiveness",
      semanticGroup: "active-source",
      sliderValueKind: "continuous",
      step: 0.1,
      target: "source.modelExposure",
      type: "slider",
      unit: "EV",
      visibleWhen: modelVisibleWhen,
    },
    imageFile: {
      accept:
        "image/png,image/jpeg,image/webp,image/avif,.png,.jpg,.jpeg,.webp,.avif",
      assetKind: "image",
      defaultValue: null,
      description:
        "Builds a rounded volumetric slab with the transformed image on both faces.",
      label: "Image",
      orderRole: "input",
      performanceReason: "Import decodes one bounded color texture per source image.",
      performanceRole: "responsiveness",
      semanticGroup: "active-source",
      target: "source.image",
      type: "fileDrop",
      visibleWhen: imageVisibleWhen,
    },
    imageThickness: {
      defaultValue: frozenDefaultSceneValues["source.imageThickness"],
      description: "Sets real slab depth relative to its shorter image edge.",
      label: "Thickness",
      max: 100,
      min: 1,
      performanceReason: "Rebuilds a bounded rounded slab and deterministic surface samples.",
      performanceRole: "responsiveness",
      semanticGroup: "active-source",
      sliderValueKind: "continuous",
      step: 1,
      target: "source.imageThickness",
      type: "slider",
      unit: "%",
      visibleWhen: imageVisibleWhen,
    },
    imageCornerRadius: {
      defaultValue: frozenDefaultSceneValues["source.imageCornerRadius"],
      description: "Rounds the image and slab silhouette together, independently from thickness.",
      label: "Round corners",
      max: 100,
      min: 0,
      performanceReason: "Rebuilds fixed-detail rounded extrusion and surface samples.",
      performanceRole: "responsiveness",
      semanticGroup: "active-source",
      sliderValueKind: "continuous",
      step: 1,
      target: "source.imageCornerRadius",
      type: "slider",
      unit: "%",
      visibleWhen: imageVisibleWhen,
    },
    imageBevel: {
      defaultValue: frozenDefaultSceneValues["source.imageBevel"],
      description: "Rounds the physical transition between the image face and side wall.",
      label: "Bevel",
      max: 100,
      min: 0,
      performanceReason: "Rebuilds fixed-detail extrusion bevels and surface samples.",
      performanceRole: "responsiveness",
      semanticGroup: "active-source",
      sliderValueKind: "continuous",
      step: 1,
      target: "source.imageBevel",
      type: "slider",
      unit: "%",
      visibleWhen: imageVisibleWhen,
    },
  },
  title: "Source",
} satisfies ToolcraftControlSectionSchema;


=== PATH: toolcraft-main\examples\vesta-split-flap\toolcraft-release.json ===
{
  "version": 1,
  "kind": "gallery-release",
  "slug": "vesta-split-flap",
  "initialDelivery": "accepted-existing-product",
  "evidence": {
    "kind": "owner-approval",
    "testsExecuted": false,
    "statement": "All current gallery apps are accepted as finished; copies continue with focused development without initial delivery.",
    "userRequest": "все приложения что у нас сейчас в галерее мы считаем законченными и деливери им не требуется"
  },
  "baseline": {
    "repositoryCommit": "a03de419cf00f1e842120c4cbf2a4ecb12316a3c",
    "productTree": "3e4251884546b1583138259f69bb9a98d06c6e0b"
  },
  "workflowVersion": 1,
  "workflowFiles": {
    "scripts/gallery-workflow/asset-loader.mjs": "f610f1b0c30c84c5ba56778c0efcfc70052e1aa4f5a2ad694ee6c4dbb6ee48a2",
    "scripts/gallery-workflow/delivery.mjs": "27a7458e06f1254eeb80f81db39e2ac9f5b4906ea0ee24864b5e0fc495ab2392",
    "scripts/gallery-workflow/feature.mjs": "9b2d58e8a33583ce220aad7a1b974794b1894705a0f4734002b8908ba1d96db8",
    "scripts/gallery-workflow/playwright.config.mjs": "570ff7fa0d748c705f275afc7d73b37fa73fe43471cf26eb78e78b31cec97959",
    "scripts/gallery-workflow/process.mjs": "3d6d8a330ac01e589313b5a606caa3ea1f8fbe5ba458994cb6b6ebadf9c8d97b",
    "scripts/gallery-workflow/register-assets.mjs": "b43a5f5816c7e644b1a21b6aec62cc22516dff630900ac88cc308c8aef5b91cc",
    "scripts/gallery-workflow/release.mjs": "98a77ec7ba74bd17284c57315f856bd9d99e84bb33c092b1ebf95aecb8b4bedc",
    "scripts/gallery-workflow/reporter.mjs": "e63a8c96956f9a702250f719f5738ab6c65190780a4402949e20c0388440fc36",
    "scripts/gallery-workflow/selection.mjs": "cd0b739ecf2f55c6f6d64ec5a8d51fe756925d8f4c4c64e18ed41433ceb2ea00",
    "scripts/gallery-workflow/source-child.mjs": "5e51e1529ac0d55b57bba8c54fcf0ad44604877c6e5f96b3e7b3d523b199f39b",
    "AGENTS.md": "69edfbc7416ac49944c8071feb660155d7533fb7022d4ebd0fd123169507a00e",
    "docs/toolcraft/gallery-workflow.md": "70a0d4fce0aa82ec7799d23e7103a81dd808f5639896dd1b6fe88f6192a04394"
  },
  "packageScripts": {
    "verify:delivery": "node scripts/gallery-workflow/delivery.mjs",
    "test:feature": "node scripts/gallery-workflow/feature.mjs",
    "verify:final": "node scripts/gallery-workflow/delivery.mjs"
  },
  "signature": "Hn5iVOe1lGPFtnOdLYsvZQH+h4GruiGdJtOUf7YyInnlxShBad9BT7sRHyLMO1t+YXpK+UTfbwNH3GzSS4Y1AQ=="
}


=== PATH: toolcraft-main\examples\frozen\scripts\toolcraft-product-dependency-resolution.mjs ===
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
let compilerLoadAttempted = false;
let typescriptCompiler;

function getTypeScriptCompiler() {
  if (compilerLoadAttempted) return typescriptCompiler;
  compilerLoadAttempted = true;
  try {
    const importedCompiler = require("typescript");
    typescriptCompiler = importedCompiler.default ?? importedCompiler;
  } catch (error) {
    if (error?.code !== "MODULE_NOT_FOUND") throw error;
  }
  return typescriptCompiler;
}

export function isToolcraftDependencyCompilerAvailable() {
  return Boolean(getTypeScriptCompiler());
}

export const toolcraftModuleExtensions = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
];

const javascriptToTypeScriptExtensions = new Map([
  [".js", [".ts", ".tsx"]],
  [".jsx", [".tsx", ".ts"]],
  [".mjs", [".mts"]],
  [".cjs", [".cts"]],
]);

function compareCodeUnits(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function scriptKind(filePath, ts) {
  if (/\.tsx$/iu.test(filePath)) return ts.ScriptKind.TSX;
  if (/\.jsx$/iu.test(filePath)) return ts.ScriptKind.JSX;
  if (/\.[cm]?js$/iu.test(filePath)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function importDeclarationIsTypeOnly(node, ts) {
  const clause = node.importClause;
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  if (clause.name || !clause.namedBindings) return false;
  return (
    ts.isNamedImports(clause.namedBindings) &&
    clause.namedBindings.elements.length > 0 &&
    clause.namedBindings.elements.every((element) => element.isTypeOnly)
  );
}

function exportDeclarationIsTypeOnly(node, ts) {
  if (node.isTypeOnly) return true;
  return (
    node.exportClause &&
    ts.isNamedExports(node.exportClause) &&
    node.exportClause.elements.length > 0 &&
    node.exportClause.elements.every((element) => element.isTypeOnly)
  );
}

export function collectToolcraftStaticModuleSpecifiers(filePath, source) {
  const ts = getTypeScriptCompiler();
  if (!ts) return [];
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(filePath, ts),
  );
  const specifiers = new Set();

  function visit(node) {
    if (
      ts.isImportDeclaration(node) &&
      !importDeclarationIsTypeOnly(node, ts) &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      specifiers.add(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      !exportDeclarationIsTypeOnly(node, ts) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      specifiers.add(node.moduleSpecifier.text);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      !node.isTypeOnly &&
      ts.isExternalModuleReference(node.moduleReference) &&
      node.moduleReference.expression &&
      ts.isStringLiteralLike(node.moduleReference.expression)
    ) {
      specifiers.add(node.moduleReference.expression.text);
    } else if (
      ts.isCallExpression(node) &&
      node.arguments.length === 1 &&
      ts.isStringLiteralLike(node.arguments[0]) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require"))
    ) {
      specifiers.add(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return [...specifiers].sort(compareCodeUnits);
}

function getExportTarget(value) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  for (const key of ["types", "default", "import", "browser", "development"]) {
    const target = getExportTarget(value[key]);
    if (target) return target;
  }
  return null;
}

function getPackageExportEntries(exportsField) {
  if (typeof exportsField === "string") return [[".", exportsField]];
  if (!exportsField || typeof exportsField !== "object" || Array.isArray(exportsField)) {
    return [];
  }
  const entries = Object.entries(exportsField);
  return entries.some(([key]) => key.startsWith("."))
    ? entries.filter(([key]) => key.startsWith("."))
    : [[".", exportsField]];
}

export async function loadToolcraftLocalModuleAliases({
  packageDirectories = [],
  rootDir,
  tsconfigPaths = [],
}) {
  const aliases = [];
  const ts = getTypeScriptCompiler();
  if (ts) {
    for (const configEntry of tsconfigPaths) {
      const relativeConfigPath =
        typeof configEntry === "string" ? configEntry : configEntry.path;
      const importerPrefix =
        typeof configEntry === "string" ? undefined : configEntry.importerPrefix;
      const configPath = path.resolve(rootDir, relativeConfigPath);
      const result = ts.readConfigFile(configPath, ts.sys.readFile);
      if (result.error) continue;
      const compilerOptions = result.config.compilerOptions ?? {};
      const baseDir = path.resolve(
        path.dirname(configPath),
        compilerOptions.baseUrl ?? ".",
      );
      for (const [match, replacements] of Object.entries(
        compilerOptions.paths ?? {},
      )) {
        for (const replacement of replacements) {
          aliases.push({
            ...(importerPrefix ? { importerPrefix } : {}),
            match,
            replacement: path.resolve(baseDir, replacement),
          });
        }
      }
    }
  }

  for (const relativePackageDir of packageDirectories) {
    const packageDir = path.resolve(rootDir, relativePackageDir);
    let packageJson;
    try {
      packageJson = JSON.parse(
        await fs.readFile(path.join(packageDir, "package.json"), "utf8"),
      );
    } catch {
      continue;
    }
    if (typeof packageJson.name !== "string") continue;
    for (const [exportKey, exportValue] of getPackageExportEntries(
      packageJson.exports,
    )) {
      const target = getExportTarget(exportValue);
      if (!target) continue;
      aliases.push({
        match:
          exportKey === "."
            ? packageJson.name
            : `${packageJson.name}/${exportKey.replace(/^\.\//u, "")}`,
        replacement: path.resolve(packageDir, target),
      });
    }
  }

  return aliases.sort(
    (left, right) =>
      right.match.length - left.match.length ||
      compareCodeUnits(left.match, right.match),
  );
}

function aliasCandidates(specifier, importerRepoPath, aliases) {
  const candidates = [];
  for (const alias of aliases) {
    if (alias.importerPrefix && !importerRepoPath.startsWith(alias.importerPrefix)) {
      continue;
    }
    const wildcardIndex = alias.match.indexOf("*");
    if (wildcardIndex < 0) {
      if (specifier === alias.match) candidates.push(alias.replacement);
      continue;
    }
    const prefix = alias.match.slice(0, wildcardIndex);
    const suffix = alias.match.slice(wildcardIndex + 1);
    if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) continue;
    const wildcardValue = specifier.slice(
      prefix.length,
      specifier.length - suffix.length,
    );
    candidates.push(alias.replacement.replace("*", wildcardValue));
  }
  return candidates;
}

function resolveModuleCandidate(basePath, entryByAbsolutePath) {
  const normalizedBase = path.resolve(basePath);
  const candidates = [normalizedBase];
  const extension = path.extname(normalizedBase);
  if (!extension) {
    candidates.push(
      ...toolcraftModuleExtensions.map((item) => `${normalizedBase}${item}`),
      ...toolcraftModuleExtensions.map((item) =>
        path.join(normalizedBase, `index${item}`),
      ),
    );
  } else {
    for (const replacement of javascriptToTypeScriptExtensions.get(extension) ?? []) {
      candidates.push(`${normalizedBase.slice(0, -extension.length)}${replacement}`);
    }
  }
  return candidates.find((candidate) => entryByAbsolutePath.has(candidate));
}

export function resolveToolcraftLocalDependency({
  aliases,
  entryByAbsolutePath,
  importer,
  rootDir,
  specifier,
}) {
  const withoutQuery = specifier.replace(/\?.*$/u, "");
  const cleanSpecifier = withoutQuery.startsWith("#")
    ? withoutQuery
    : withoutQuery.replace(/#.*$/u, "");
  const baseCandidates = cleanSpecifier.startsWith(".")
    ? [path.resolve(path.dirname(importer.absolutePath), cleanSpecifier)]
    : cleanSpecifier.startsWith("/")
      ? [path.resolve(rootDir, `.${cleanSpecifier}`)]
      : aliasCandidates(cleanSpecifier, importer.repoPath, aliases);

  for (const basePath of baseCandidates) {
    const resolved = resolveModuleCandidate(basePath, entryByAbsolutePath);
    if (resolved) return resolved;
  }
  return undefined;
}


=== PATH: toolcraft-main\examples\frozen\e2e\toolcraft-product-test.ts ===
import {
  expect,
  test as playwrightTest,
  type Page,
} from "@playwright/test";

export { expect };

export type ToolcraftProductTestFixtures = Readonly<{
  page: Page;
}>;

export type ToolcraftProductTestCallback = (
  fixtures: ToolcraftProductTestFixtures,
) => Promise<void> | void;

type ToolcraftProductTest = {
  (title: string, callback: ToolcraftProductTestCallback): void;
  setTimeout(timeoutMs: number): void;
};

const registerProductTest = ((
  title: string,
  callback: ToolcraftProductTestCallback,
): void => {
  playwrightTest(title, async ({ page }) => callback(Object.freeze({ page })));
}) as ToolcraftProductTest;

registerProductTest.setTimeout = (timeoutMs: number): void => {
  playwrightTest.setTimeout(timeoutMs);
};

export const test = Object.freeze(registerProductTest);


=== PATH: toolcraft-main\examples\frozen-matter\src\toolcraft\runtime\react\app-shell\toolcraft-store-context.tsx ===
"use client";

import * as React from "react";

import type { ToolcraftExternalStore } from "../../state/toolcraft-external-store";

export const ToolcraftStoreContext =
  React.createContext<ToolcraftExternalStore | null>(null);

export function useToolcraftStore(): ToolcraftExternalStore {
  const store = React.useContext(ToolcraftStoreContext);

  if (!store) {
    throw new Error("useToolcraftStore must be used inside ToolcraftRoot");
  }

  return store;
}


=== PATH: hallmark-main\site\themes\riso\tokens.css ===
:root {
  color-scheme: light;
  --space-3xs: 2px; --space-2xs: 4px; --space-xs: 8px; --space-sm: 12px; --space-md: 16px; --space-lg: 24px; --space-xl: 40px; --space-2xl: 64px; --space-3xl: 96px; --space-4xl: 144px;
  --text-xs: 0.8125rem; --text-sm: 0.875rem; --text-md: 1rem; --text-lg: 1.25rem; --text-xl: 1.5625rem; --text-2xl: 1.953rem; --text-3xl: 2.441rem;
  --text-display-s: clamp(2.25rem, 4vw + 0.5rem, 3.75rem); --text-display: clamp(2.75rem, 5vw + 1rem, 5.25rem);
  --text-section: clamp(2rem, 2.5vw + 1rem, 3.5rem); --text-title: clamp(1.25rem, 0.75vw + 0.875rem, 1.625rem); --text-lead: clamp(1.125rem, 0.35vw + 1rem, 1.375rem);
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1); --ease-in: cubic-bezier(0.7, 0, 0.84, 0); --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --dur-micro: 120ms; --dur-short: 220ms; --dur-long: 420ms;
  --color-error: oklch(52% 0.19 27); --color-success: oklch(50% 0.12 150);
  --container: 1440px; --gutter: 64px; --gap-columns: 32px; --section-gap-s: 120px; --section-gap: 144px; --section-gap-l: 176px;
  --z-base: 1; --z-raised: 10; --z-dropdown: 100; --z-sticky: 200; --z-sticky-nav: 300; --z-modal: 400; --z-toast: 500; --z-tooltip: 600;
  --color-paper: oklch(97% 0.011 90); --color-paper-2: oklch(93.5% 0.034 356); --color-paper-3: oklch(84% 0.11 356);
  --color-ink: oklch(40% 0.165 265); --color-ink-2: oklch(45% 0.15 265); --color-muted: oklch(50% 0.115 265);
  --color-rule: oklch(85% 0.045 265);
  --color-accent: oklch(68% 0.235 356); --color-accent-ink: oklch(27% 0.13 265); --color-focus: oklch(44% 0.2 265);
  --font-display: "Cabinet Grotesk", ui-sans-serif, sans-serif; --font-body: "Literata", ui-serif, Georgia, serif;
  --radius-card: 2px; --radius-pill: 2px; --rule-hair: 1px;
  --shadow-card: none; --texture-opacity: 0.08;
  --tracking-display: -0.025em; --display-weight: 800;
}


=== PATH: toolcraft-main\examples\work-with-masks\src\toolcraft\runtime\model-import\formats\model-format-adapter.ts ===
import type { ToolcraftModelFormat } from "../../schema/types";
import type { ToolcraftModelFormatAdapter } from "../model-import-types";

export type ToolcraftModelFormatAdapterIdentity = Readonly<
  Pick<
    ToolcraftModelFormatAdapter,
    "adapterVersion" | "format" | "rootExtensions"
  >
>;

export type ToolcraftModelFormatIdentityRegistry<
  Adapter extends ToolcraftModelFormatAdapterIdentity =
    ToolcraftModelFormatAdapterIdentity,
> = Readonly<{
  adapters: readonly Adapter[];
}>;

export type ToolcraftModelFormatAdapterRegistry =
  ToolcraftModelFormatIdentityRegistry<ToolcraftModelFormatAdapter>;

const MODEL_FORMATS: ReadonlySet<string> = new Set([
  "fbx",
  "glb",
  "gltf",
  "obj",
  "ply",
  "stl",
] satisfies readonly ToolcraftModelFormat[]);
const ROOT_EXTENSION_PATTERN = /^\.[a-z0-9][a-z0-9-]*$/u;

function fail(message: string): never {
  throw new Error(`[model-format-adapter-registry] ${message}`);
}

function snapshotAdapter(
  adapter: ToolcraftModelFormatAdapter,
): ToolcraftModelFormatAdapter {
  if (typeof adapter !== "object" || adapter === null) {
    return fail("Adapter registration must be an object.");
  }
  const adapterVersion: unknown = adapter.adapterVersion;
  const decode: unknown = adapter.decode;
  const format: unknown = adapter.format;
  const rootExtensions: unknown = adapter.rootExtensions;
  const workerCapable: unknown = adapter.workerCapable;

  if (typeof format !== "string" || !MODEL_FORMATS.has(format)) {
    return fail(`Adapter has unsupported format "${String(format)}".`);
  }
  const modelFormat = format as ToolcraftModelFormat;
  if (
    typeof adapterVersion !== "string" ||
    adapterVersion.trim() !== adapterVersion ||
    adapterVersion.length === 0
  ) {
    return fail(`Adapter "${modelFormat}" has an invalid adapterVersion.`);
  }
  if (typeof decode !== "function") {
    return fail(`Adapter "${modelFormat}" must implement decode.`);
  }
  if (workerCapable !== true) {
    return fail(`Adapter "${modelFormat}" must be workerCapable.`);
  }
  if (!Array.isArray(rootExtensions) || rootExtensions.length === 0) {
    return fail(
      `Adapter "${modelFormat}" must own at least one root extension.`,
    );
  }

  const extensions: string[] = [];
  const ownedExtensions = new Set<string>();
  for (let index = 0; index < rootExtensions.length; index += 1) {
    if (!Object.prototype.hasOwnProperty.call(rootExtensions, index)) {
      return fail(`Adapter "${modelFormat}" has a sparse root extension list.`);
    }
    const extension: unknown = rootExtensions[index];
    if (
      typeof extension !== "string" ||
      !ROOT_EXTENSION_PATTERN.test(extension)
    ) {
      return fail(
        `Adapter "${modelFormat}" has invalid root extension "${String(extension)}".`,
      );
    }
    if (ownedExtensions.has(extension)) {
      return fail(
        `Adapter "${modelFormat}" repeats root extension "${extension}".`,
      );
    }
    ownedExtensions.add(extension);
    extensions.push(extension);
  }

  return Object.freeze({
    adapterVersion,
    decode: decode as ToolcraftModelFormatAdapter["decode"],
    format: modelFormat,
    rootExtensions: Object.freeze(extensions.sort()),
    workerCapable: true,
  });
}

export function createToolcraftModelFormatAdapterRegistry(
  adapters: readonly ToolcraftModelFormatAdapter[],
): ToolcraftModelFormatAdapterRegistry {
  if (!Array.isArray(adapters)) {
    return fail("Adapter registrations must be an array.");
  }

  const formats = new Set<ToolcraftModelFormat>();
  const extensions = new Set<string>();
  const snapshots: ToolcraftModelFormatAdapter[] = [];
  for (let index = 0; index < adapters.length; index += 1) {
    if (!Object.prototype.hasOwnProperty.call(adapters, index)) {
      return fail(
        `Adapter registrations have a sparse entry at index ${index}.`,
      );
    }
    const snapshot = snapshotAdapter(adapters[index]!);
    if (formats.has(snapshot.format)) {
      return fail(`Duplicate adapter format "${snapshot.format}".`);
    }
    formats.add(snapshot.format);
    for (const extension of snapshot.rootExtensions) {
      if (extensions.has(extension)) {
        return fail(`Duplicate root extension "${extension}".`);
      }
      extensions.add(extension);
    }
    snapshots.push(snapshot);
  }

  snapshots.sort((left, right) =>
    left.format < right.format ? -1 : left.format > right.format ? 1 : 0,
  );
  return Object.freeze({ adapters: Object.freeze(snapshots) });
}

export function getToolcraftAdvertisedModelFormats(
  registry: ToolcraftModelFormatIdentityRegistry,
): readonly ToolcraftModelFormat[] {
  return Object.freeze(registry.adapters.map(({ format }) => format));
}

export function getToolcraftModelRootExtensions(
  registry: ToolcraftModelFormatIdentityRegistry,
): readonly string[] {
  return Object.freeze(
    registry.adapters.flatMap(({ rootExtensions }) => rootExtensions).sort(),
  );
}

export function selectToolcraftModelFormatAdapter<
  Adapter extends ToolcraftModelFormatAdapterIdentity,
>(
  registry: ToolcraftModelFormatIdentityRegistry<Adapter>,
  rootExtension: string,
): Adapter | undefined {
  if (typeof rootExtension !== "string") return undefined;
  const normalizedExtension = rootExtension.toLowerCase();
  if (!ROOT_EXTENSION_PATTERN.test(normalizedExtension)) return undefined;
  return registry.adapters.find(({ rootExtensions }) =>
    rootExtensions.includes(normalizedExtension),
  );
}


=== PATH: toolcraft-main\examples\work-with-masks\src\toolcraft\runtime\rendering\renderer-gpu-execution-normalization.ts ===
import {
  toolcraftGpuComputeResourceKinds,
  toolcraftGpuPassResourceKinds,
  toolcraftGpuPassStages,
  toolcraftGpuPassStates,
  toolcraftGpuPassSurfaceSets,
  type ToolcraftGpuPassExecution,
} from "./renderer-gpu-contract";

export type ToolcraftGpuPassExecutionNormalizationError = Readonly<{
  field: "resources" | "stage" | "state" | "surfaces" | null;
  message: string;
}>;

export type ToolcraftGpuPassExecutionNormalizationResult = Readonly<{
  errors: readonly ToolcraftGpuPassExecutionNormalizationError[];
  value: ToolcraftGpuPassExecution | null;
}>;

function formatSupportedValues(values: readonly unknown[]): string {
  const formatted = values.map((value) => JSON.stringify(value));
  return `${formatted.slice(0, -1).join(", ")}, or ${formatted.at(-1)}`;
}

function includesValue<Value extends string>(
  values: readonly Value[],
  value: unknown,
): value is Value {
  return typeof value === "string" && values.includes(value as Value);
}

function gpuError(
  field: ToolcraftGpuPassExecutionNormalizationError["field"],
  message: string,
): ToolcraftGpuPassExecutionNormalizationError {
  return Object.freeze({ field, message });
}

export function normalizeToolcraftGpuPassExecution(
  value: unknown,
): ToolcraftGpuPassExecutionNormalizationResult {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return Object.freeze({
      errors: Object.freeze([gpuError(null, "must be a non-null object.")]),
      value: null,
    });
  }
  const record = value as Record<string, unknown>;
  const errors: ToolcraftGpuPassExecutionNormalizationError[] = [];
  const resources = includesValue(toolcraftGpuPassResourceKinds, record.resources)
    ? record.resources
    : null;
  const stage = includesValue(toolcraftGpuPassStages, record.stage)
    ? record.stage
    : null;
  const state = includesValue(toolcraftGpuPassStates, record.state)
    ? record.state
    : null;
  const inputSurfaces = record.surfaces;
  const surfaces = Array.isArray(inputSurfaces)
    ? toolcraftGpuPassSurfaceSets.find(
        (candidate) =>
          candidate.length === inputSurfaces.length &&
          candidate.every((surface, index) => surface === inputSurfaces[index]),
      ) ?? null
    : null;
  if (resources === null) {
    errors.push(
      gpuError(
        "resources",
        `must be one of ${formatSupportedValues(toolcraftGpuPassResourceKinds)}.`,
      ),
    );
  }
  if (stage === null) {
    errors.push(
      gpuError(
        "stage",
        `must be one of ${formatSupportedValues(toolcraftGpuPassStages)}.`,
      ),
    );
  }
  if (state === null) {
    errors.push(
      gpuError(
        "state",
        `must be one of ${formatSupportedValues(toolcraftGpuPassStates)}.`,
      ),
    );
  }
  if (surfaces === null) {
    errors.push(
      gpuError(
        "surfaces",
        `must be one of ${formatSupportedValues(toolcraftGpuPassSurfaceSets)}.`,
      ),
    );
  }
  if (
    stage === "compute" &&
    resources !== null &&
    !includesValue(toolcraftGpuComputeResourceKinds, resources)
  ) {
    errors.push(
      gpuError(
        "resources",
        `must be one of ${formatSupportedValues(toolcraftGpuComputeResourceKinds)} when stage is "compute".`,
      ),
    );
  }
  if (
    errors.length > 0 ||
    resources === null ||
    stage === null ||
    state === null ||
    surfaces === null
  ) {
    return Object.freeze({ errors: Object.freeze(errors), value: null });
  }
  const normalized = Object.freeze({
    resources,
    stage,
    state,
    surfaces,
  }) as ToolcraftGpuPassExecution;
  return Object.freeze({ errors: Object.freeze([]), value: normalized });
}


=== PATH: toolcraft-main\starter\src\app\acceptance\capability-proofs\test-proof-fixtures.ts ===
import {
  defineToolcraft,
  imageExportModule,
  mediaSourceModule,
  svgExportModule,
  toolcraftMaskTargets,
  type ResolvedToolcraftAppSchema,
  type ToolcraftProductCapabilityId,
  videoExportModule,
} from "@/toolcraft/runtime";

import type {
  ToolcraftComponentAcceptance,
  ToolcraftLayerCoverage,
  ToolcraftProductReadiness,
} from "../types";

export function createRuntimeAcceptance(
  id: string,
  overrides: Partial<ToolcraftComponentAcceptance> = {},
): ToolcraftComponentAcceptance {
  return {
    automated: true,
    automatedTestName: `${id} automated proof`,
    browser: {
      budget: "standard",
      file: "e2e/app-controls.spec.ts",
      testName: `browser: ${id} proof`,
    },
    componentType: "runtime",
    evidence: "product-output",
    expectedObservable: `${id} changes visible product output.`,
    fixture: `${id} fixture`,
    id,
    kind: "runtime",
    userAction: `Exercise ${id}.`,
    ...overrides,
  };
}

export function createExportSchema(
  role: "export-image" | "export-svg" | "export-video",
) {
  const suffix = role.slice("export-".length);
  return defineToolcraft({
    base: {
      canvas: { enabled: true },
      identity: {
        id: `contract-${suffix}-export`,
        title: `Contract ${suffix} export`,
      },
      panels: { controls: { sections: [], title: "Controls" } },
    },
    modules: [
      role === "export-image"
        ? imageExportModule()
        : role === "export-svg"
          ? svgExportModule()
          : videoExportModule(),
    ],
  });
}

export function createPersistentMediaSchema() {
  return defineToolcraft({
    base: {
      canvas: { enabled: true },
      identity: { id: "contract-media", title: "Contract media" },
      panels: {
        controls: {
          sections: [
            {
              id: "test-section-2",
              controls: {
                source: {
                  applicability: { mode: "always" as const },
                  defaultValue: null,
                  label: "Source image",
                  target: "media.source",
                  type: "fileDrop",
                },
              },
              title: "Source",
            },
          ],
          title: "Controls",
        },
      },
      persistence: { storage: "localStorage" },
    },
    modules: [mediaSourceModule()],
  });
}

export function withPersistentMedia(
  schema: ResolvedToolcraftAppSchema,
): ResolvedToolcraftAppSchema {
  return Object.freeze({
    ...schema,
    persistence: Object.freeze({
      additionalValueTargets: Object.freeze([]),
      include: Object.freeze(["media"] as const),
      key: "toolcraft:contract-media:state:v2",
      storage: "localStorage" as const,
      version: 2,
    }),
  });
}

export function createMediaPersistenceAcceptance(): ToolcraftComponentAcceptance {
  return createRuntimeAcceptance("persistence.reload", {
    componentType: "persistence",
    evidence: "persistence-state",
    persistenceCoverage: "reload",
    persistenceSlices: ["media"],
  });
}

export function createArtifactAcceptance(
  kind: "image" | "svg" | "video",
): ToolcraftComponentAcceptance {
  return createRuntimeAcceptance(`artifact.${kind}`, {
    actionCoverage: [kind === "image" ? "export.png" : `export.${kind}`],
    componentType: "panelActions",
    evidence: "exported-bytes",
    exportArtifactCoverage: `all-required-${kind}-export-behavior`,
    kind: "control",
    target: "actions.output",
  });
}

export function createLayerAcceptance(
  layerCoverage: ToolcraftLayerCoverage,
): ToolcraftComponentAcceptance {
  return createRuntimeAcceptance(`layers.${layerCoverage}`, {
    componentType: "layers",
    layerCoverage,
  });
}

export const canvasProductReadiness: Extract<
  ToolcraftProductReadiness,
  { mode: "product" }
> = {
  exportIntent: {
    image: { mode: "toolcraft-default" },
    svg: { mode: "not-requested" },
    video: { mode: "not-requested" },
  },
  interactionOwnership: [
    {
      alternative: {
        reason:
          "A panel copy would duplicate the direct canvas drag operation.",
        surface: "panel",
      },
      capability: "direct-spatial-edit",
      evidence: {
        detail: "The product requires direct manipulation over visible output.",
        source: "user-request",
      },
      id: "canvas-position",
      reason:
        "The canvas preserves spatial correspondence during direct editing.",
      surface: "canvas",
      target: "shape.position",
    },
  ],
  mode: "product",
  productName: "Capability proof fixture",
  productSummary: "A fixture for direct canvas editing.",
  requestedBehavior: "Drag the shape directly on the canvas.",
  viewInteraction: {
    mode: "non-spatial",
    reason: "The fixture edits a two-dimensional shape.",
  },
};

export function createStrayCapabilityProofAcceptance(
  capabilityId: ToolcraftProductCapabilityId,
): ToolcraftComponentAcceptance {
  const id = `stray.${capabilityId}`;

  switch (capabilityId) {
    case "artifact.image-export":
      return createRuntimeAcceptance(id, {
        exportArtifactCoverage: "all-required-image-export-behavior",
      });
    case "artifact.svg-export":
      return createRuntimeAcceptance(id, {
        exportArtifactCoverage: "all-required-svg-export-behavior",
      });
    case "artifact.video-export":
      return createRuntimeAcceptance(id, {
        exportArtifactCoverage: "all-required-video-export-behavior",
      });
    case "canvas.editing":
      return createRuntimeAcceptance(id, {
        canvasHandle: {
          outputObservable: "Stray handle changes output.",
          testId: "stray-handle",
          writesTarget: "shape.position",
        },
        kind: "canvas-handle",
      });
    case "layers.management":
      return createRuntimeAcceptance(id, { layerCoverage: "selection" });
    case "foreground.soft-ellipses":
      return createRuntimeAcceptance(id, {
        kind: "control",
        componentType: "collectionActions",
        target: toolcraftMaskTargets.items,
        evidence: "rendered-pixels",
        controlPartCoverage: "all-visible-parts",
      });
    case "media.source":
      return createRuntimeAcceptance(id, {
        mediaLifecycleCoverage: ["upload"],
      });
    case "model.3d":
      return createRuntimeAcceptance(id, {
        modelImportCoverage: "all-required-model-import-behavior",
      });
    case "spatial.view":
      return createRuntimeAcceptance(id, {
        orientationGizmoCoverage: "all-required-orientation-gizmo-behavior",
      });
    case "timeline.keyframes":
      return createRuntimeAcceptance(id, { timelineCoverage: "keyframes" });
    case "timeline.playback":
      return createRuntimeAcceptance(id, { timelineCoverage: "playback" });
  }
}


=== PATH: hallmark-main\site\themes\almanac\index.html ===
<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tidetable 2027, every UK tide port by port</title>
<meta name="description" content="Tidetable 2027: UK coastal tide and daylight data for 214 ports, as a print edition for £28 or a CSV for £12. Ships 2 December.">
<link rel="icon" href="data:,">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@500;600&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="style.css">
</head>
<body>
<a class="skip" href="#main">Skip to the tables</a>

<p class="strip">The 2027 edition ships 2 December. <a href="#order">Order a copy</a></p>
<header class="bar">
  <div class="container bar__in">
    <a class="bar__mark" href="#top">Tidetable <span>2027</span></a>
    <nav class="bar__links" aria-label="Sections"><a href="#day">A day</a><a href="#who">Who it’s for</a><a href="#csv">The CSV</a><a href="#order">Book or data</a></nav>
  </div>
</header>

<main id="main">
  <section class="hero" id="top" aria-labelledby="hero-title">
    <div class="container hero__grid">
      <div class="hero__text">
        <h1 id="hero-title">Every tide of 2027, port by&nbsp;port.</h1>
        <p class="lead">Tide and daylight for 214 UK ports, printed or as&nbsp;CSV.</p>
        <div class="actions">
          <a class="btn btn--accent" href="#order">Order the book, £28</a>
          <a class="btn btn--line" href="#csv">Buy the CSV, £12</a>
        </div>
      </div>
      <figure class="sheet page" data-slot="hero" data-alt="A page of the 2027 edition, scanned flat" role="img" aria-label="A sample page as the book sets it: an example port, the first twelve days of April 2027, four tides a day with time and height, then sunrise and sunset.">
        <div class="page__head" aria-hidden="true">
          <p class="page__port">Example port</p>
          <p class="page__month">April <span>2027</span></p>
        </div>
        <table class="page__table" aria-hidden="true">
          <thead><tr><th>Day</th><th colspan="4">Tides, time and height in metres</th><th>Sunrise</th><th>Sunset</th></tr></thead>
          <tbody>
            <tr><th scope="row">Thu 1</th><td class="hi"><span>04:11</span> <span>4.6</span></td><td class="lo"><span>10:23</span> <span>1.2</span></td><td class="hi"><span>16:36</span> <span>4.6</span></td><td class="lo"><span>22:49</span> <span>1.2</span></td><td>06:50</td><td>19:34</td></tr>
            <tr><th scope="row">Fri 2</th><td class="hi"><span>05:01</span> <span>4.8</span></td><td class="lo"><span>11:14</span> <span>1.0</span></td><td class="hi"><span>17:26</span> <span>4.8</span></td><td class="lo"><span>23:39</span> <span>1.0</span></td><td>06:48</td><td>19:36</td></tr>
            <tr><th scope="row">Sat 3</th><td class="hi"><span>05:52</span> <span>5.0</span></td><td class="lo"><span>12:04</span> <span>0.8</span></td><td class="hi"><span>18:17</span> <span>5.0</span></td><td></td><td>06:46</td><td>19:38</td></tr>
            <tr><th scope="row">Sun 4</th><td class="lo"><span>00:29</span> <span>0.8</span></td><td class="hi"><span>06:42</span> <span>5.0</span></td><td class="lo"><span>12:55</span> <span>0.8</span></td><td class="hi"><span>19:07</span> <span>5.0</span></td><td>06:44</td><td>19:40</td></tr>
            <tr class="is-mark"><th scope="row">Mon 5</th><td class="lo"><span>01:20</span> <span>0.9</span></td><td class="hi"><span>07:32</span> <span>4.9</span></td><td class="lo"><span>13:45</span> <span>0.9</span></td><td class="hi"><span>19:58</span> <span>4.9</span></td><td>06:42</td><td>19:42</td></tr>
            <tr><th scope="row">Tue 6</th><td class="lo"><span>02:10</span> <span>1.2</span></td><td class="hi"><span>08:23</span> <span>4.6</span></td><td class="lo"><span>14:35</span> <span>1.2</span></td><td class="hi"><span>20:48</span> <span>4.6</span></td><td>06:40</td><td>19:44</td></tr>
            <tr><th scope="row">Wed 7</th><td class="lo"><span>03:01</span> <span>1.5</span></td><td class="hi"><span>09:13</span> <span>4.3</span></td><td class="lo"><span>15:26</span> <span>1.5</span></td><td class="hi"><span>21:38</span> <span>4.3</span></td><td>06:38</td><td>19:46</td></tr>
            <tr><th scope="row">Thu 8</th><td class="lo"><span>03:51</span> <span>1.8</span></td><td class="hi"><span>10:04</span> <span>4.0</span></td><td class="lo"><span>16:16</span> <span>1.8</span></td><td class="hi"><span>22:29</span> <span>4.0</span></td><td>06:36</td><td>19:48</td></tr>
            <tr><th scope="row">Fri 9</th><td class="lo"><span>04:41</span> <span>2.1</span></td><td class="hi"><span>10:54</span> <span>3.7</span></td><td class="lo"><span>17:07</span> <span>2.1</span></td><td class="hi"><span>23:19</span> <span>3.7</span></td><td>06:35</td><td>19:49</td></tr>
            <tr><th scope="row">Sat 10</th><td class="lo"><span>05:32</span> <span>2.3</span></td><td class="hi"><span>11:44</span> <span>3.5</span></td><td class="lo"><span>17:57</span> <span>2.3</span></td><td></td><td>06:33</td><td>19:51</td></tr>
            <tr><th scope="row">Sun 11</th><td class="hi"><span>00:10</span> <span>3.4</span></td><td class="lo"><span>06:22</span> <span>2.4</span></td><td class="hi"><span>12:35</span> <span>3.4</span></td><td class="lo"><span>18:47</span> <span>2.4</span></td><td>06:31</td><td>19:53</td></tr>
            <tr><th scope="row">Mon 12</th><td class="hi"><span>01:00</span> <span>3.5</span></td><td class="lo"><span>07:13</span> <span>2.3</span></td><td class="hi"><span>13:25</span> <span>3.5</span></td><td class="lo"><span>19:38</span> <span>2.3</span></td><td>06:29</td><td>19:55</td></tr>
          </tbody>
        </table>
        <figcaption class="page__foot" aria-hidden="true"><span>High waters set in ink, low waters in grey.</span><span>Sample page, not a forecast</span></figcaption>
      </figure>
    </div>
  </section>

  <section class="day" id="day" aria-labelledby="day-title">
    <div class="container">
      <div class="head">
        <h2 id="day-title">A day of tide and daylight.</h2>
        <p class="lead">Two highs, two lows, and the light between them. Drag through the&nbsp;year.</p>
      </div>
      <div class="chart">
        <div class="chart__ctl">
          <div class="seg" role="group" aria-label="Tidal range">
            <button type="button" aria-pressed="true" data-port="0">Large range</button>
            <button type="button" aria-pressed="false" data-port="1">Middle range</button>
            <button type="button" aria-pressed="false" data-port="2">Small range</button>
          </div>
          <label class="scrub"><span data-date>12 April</span><input type="range" min="0" max="364" value="101" data-day aria-label="Day of the year"></label>
        </div>
        <div class="chart__plot" data-plot></div>
        <dl class="chart__read" data-read></dl>
      </div>
      <p class="note">Drawn from a simple model of the tide and the sun to show the parts of a page, not a forecast.</p>
    </div>
  </section>

  <section class="who" id="who" aria-labelledby="who-title">
    <div class="container who__grid">
      <figure class="photo who__photo" data-slot="swimmer" data-alt="Someone the book is for, at the water">
        <img src="photos/swimmer-at-leigh-on-sea-geograph-org-uk-6672247-1920.jpg" width="1920" height="1280" loading="lazy" sizes="(max-width: 60rem) 100vw, 40vw" alt="A swimmer in a wetsuit and cap wading out into a grey sea, seen from behind" style="object-position: 33% 45%">
      </figure>
      <div class="who__text">
        <h2 id="who-title">For anyone who plans by the&nbsp;water.</h2>
        <dl class="uses">
          <div><dt>Sailors</dt><dd>High water and the last light, on one line.</dd></div>
          <div><dt>Swimmers</dt><dd>Low water in daylight, found at a glance.</dd></div>
          <div><dt>Harbour masters</dt><dd>Every port for the year, on one shelf.</dd></div>
        </dl>
      </div>
    </div>
  </section>

  <section class="csv" id="csv" aria-labelledby="csv-title">
    <div class="container">
      <div class="head head--ink">
        <h2 id="csv-title">The same tables, as one&nbsp;CSV.</h2>
        <div class="head__side">
          <p class="lead">For a spreadsheet, a chart plotter or your own&nbsp;app.</p>
          <a class="btn btn--paper" href="#order">Buy the CSV, £12</a>
        </div>
      </div>
      <div class="csv__grid">
        <figure class="file">
<pre aria-label="Sample rows of the CSV"><code><b>port,date,event,time,height_m</b>
example-port,2027-04-05,low,01:20,0.9
example-port,2027-04-05,sunrise,06:42,
example-port,2027-04-05,high,07:32,4.9
example-port,2027-04-05,low,13:45,0.9
example-port,2027-04-05,sunset,19:42,
example-port,2027-04-05,high,19:58,4.9
example-port,2027-04-06,low,02:10,1.2</code></pre>
          <figcaption>Sample rows. The file holds every port and every day of&nbsp;2027.</figcaption>
      </figure>
        <dl class="cols" aria-label="The columns of the file">
          <div><dt>port</dt><dd>The port the row belongs to</dd></div>
          <div><dt>date</dt><dd>Every day of 2027</dd></div>
          <div><dt>event</dt><dd>High, low, sunrise or sunset</dd></div>
          <div><dt>time</dt><dd>Hours and minutes</dd></div>
          <div><dt>height_m</dt><dd>Metres, for the tides</dd></div>
        </dl>
      </div>
    </div>
  </section>

  <section class="coast" aria-labelledby="coast-title">
    <div class="container coast__grid">
      <div class="coast__text">
        <h2 id="coast-title">214 ports in one volume.</h2>
        <p class="lead">Every port and every day of 2027, bound as one&nbsp;book.</p>
      </div>
      <figure class="coast__fig">
        <div class="photo coast__photo" data-slot="harbour" data-alt="A harbour the tables cover">
          <img src="photos/newlyn-old-harbour-pier-july-2026-01-1920.jpg" width="1920" height="1280" loading="lazy" sizes="(max-width: 60rem) 100vw, 60vw" alt="Newlyn's old harbour pier with boats at their moorings" style="object-position: 50% 60%">
        </div>
        <figcaption>Newlyn, the old harbour pier.</figcaption>
      </figure>
    </div>
  </section>

  <section class="order" id="order" aria-labelledby="order-title">
    <div class="container">
      <div class="head">
        <h2 id="order-title">The book, or the&nbsp;data.</h2>
        <p class="lead">The same tables, in the form you work&nbsp;from.</p>
      </div>
      <div class="sheet order__sheet">
        <table class="editions">
          <thead><tr><th scope="col"><span class="visually-hidden">Detail</span></th><th scope="col">Print edition</th><th scope="col">CSV</th></tr></thead>
          <tbody>
            <tr><th scope="row">Price</th><td class="price">£28</td><td class="price">£12</td></tr>
            <tr><th scope="row">Covers</th><td>214 ports, every day of 2027</td><td>214 ports, every day of 2027</td></tr>
            <tr><th scope="row">Form</th><td>A printed yearbook</td><td>One CSV file</td></tr>
            <tr><th scope="row">For</th><td>The chart table and the shelf</td><td>A spreadsheet, a plotter, your own app</td></tr>
            <tr><th scope="row">Ships</th><td>2 December</td><td>2 December</td></tr>
          </tbody>
          <tfoot><tr><td></td><td><a class="btn btn--accent" href="#top"><span class="wide">Order the book</span><span class="narrow">Order</span></a></td><td><a class="btn btn--line" href="#top"><span class="wide">Buy the CSV</span><span class="narrow">Buy</span></a></td></tr></tfoot>
        </table>
      </div>
    </div>
  </section>
</main>

<footer class="foot">
  <div class="container foot__grid">
    <p class="foot__colophon"><b>Tidetable 2027</b> is a yearbook of UK coastal tide and daylight data, sold as a print edition and as a&nbsp;CSV.</p>
    <nav class="foot__links" aria-label="Footer"><a href="#day">A day</a><a href="#who">Who it’s for</a><a href="#csv">The CSV</a><a href="#order">Book or data</a></nav>
    <p class="foot__credit" data-credits>Photographs: <a href="https://commons.wikimedia.org/wiki/File:Swimmer_at_Leigh-on-Sea_-_geograph.org.uk_-_6672247.jpg">Christine Matthews</a>, CC&nbsp;BY-SA&nbsp;2.0; <a href="https://commons.wikimedia.org/wiki/File:Newlyn_old_harbour_pier_July_2026_01.jpg">ArildV</a>, CC&nbsp;BY-SA&nbsp;4.0, both on Wikimedia Commons. © 2026 Tidetable.</p>
  </div>
</footer>

<script src="page.js"></script>
</body>
</html>


=== PATH: hallmark-main\.claude-plugin\marketplace.json ===
{
  "name": "hallmark",
  "owner": {
    "name": "Nutlope",
    "url": "https://github.com/Nutlope"
  },
  "metadata": {
    "description": "Hallmark, the design skill that ends AI slop."
  },
  "plugins": [
    {
      "name": "hallmark",
      "source": "./skills",
      "strict": false,
      "skills": [
        "./hallmark"
      ],
      "description": "A design skill for Claude Code, Codex, Cursor and OpenCode that refuses to look AI-generated. Powered by Together AI.",
      "version": "2.0.0",
      "author": {
        "name": "Nutlope",
        "url": "https://github.com/Nutlope"
      },
      "homepage": "https://www.usehallmark.com",
      "repository": "https://github.com/Nutlope/hallmark",
      "license": "MIT",
      "category": "design"
    }
  ]
}


=== PATH: toolcraft-main\examples\studio-room\scripts\toolcraft-product-control-boundary.mjs ===
import ts from "typescript";

import { createToolcraftUiInputBindingTracker } from "./toolcraft-product-control-bindings.mjs";

const workspacePrivateControlModulePattern =
  /^@repo\/ui\/(?:src\/)?(?:components\/controls(?:\/|$)|controls\/)/u;

const forbiddenInputTypes = new Map([
  ["checkbox", "checkbox or switch"],
  ["color", "color or colorOpacity"],
  ["file", "fileDrop"],
  ["radio", "segmented or select"],
  ["range", "slider or rangeSlider"],
]);

function normalizeSpecifier(value) {
  return value.replaceAll("\\", "/");
}

export function isToolcraftPrivateControlImplementationModule({
  moduleSpecifier,
  resolvedSpecifier,
}) {
  const normalizedSpecifier = normalizeSpecifier(moduleSpecifier);
  const normalizedResolvedSpecifier = resolvedSpecifier
    ? normalizeSpecifier(resolvedSpecifier)
    : "";

  return (
    workspacePrivateControlModulePattern.test(normalizedSpecifier) ||
    /^[#@]\/toolcraft\/ui\/(?:components\/)?controls\//u.test(
      normalizedSpecifier,
    ) ||
    /^[#@]\/toolcraft\/ui\/components\/controls(?:\/|$)/u.test(
      normalizedSpecifier,
    ) ||
    /\/src\/toolcraft\/ui\/components\/controls(?:\/|$)/u.test(
      normalizedResolvedSpecifier,
    ) ||
    /\/packages\/ui\/src\/components\/controls(?:\/|$)/u.test(
      normalizedResolvedSpecifier,
    )
  );
}

function getJsxTagName(tagName) {
  if (ts.isIdentifier(tagName)) return tagName.text;
  if (ts.isPropertyAccessExpression(tagName)) return tagName.name.text;
  return null;
}

export function createToolcraftProductControlInspector({
  checker,
  getNodeLocation,
  repoPath,
  resolveStaticString,
  sourceFile,
}) {
  const { isTrackedInputTag } = createToolcraftUiInputBindingTracker({
    checker,
    resolveStaticString,
  });

  function createViolation(node, message) {
    return {
      ...getNodeLocation(sourceFile, node),
      kind: "native-control-recreation",
      message,
      repoPath,
    };
  }

  function getInputType(attributes) {
    let inputType = "text";
    for (const property of attributes.properties) {
      if (ts.isJsxSpreadAttribute(property)) {
        inputType = null;
        continue;
      }
      if (!ts.isIdentifier(property.name) || property.name.text !== "type") {
        continue;
      }
      if (!property.initializer) {
        inputType = null;
      } else if (ts.isStringLiteral(property.initializer)) {
        inputType = property.initializer.text;
      } else if (
        ts.isJsxExpression(property.initializer) &&
        property.initializer.expression
      ) {
        inputType = resolveStaticString(property.initializer.expression) ?? null;
      } else {
        inputType = null;
      }
    }
    return inputType?.toLowerCase() ?? null;
  }

  function inspectNode(node) {
    if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) {
      return [];
    }

    const tagName = getJsxTagName(node.tagName);
    if (tagName === "select") {
      return [
        createViolation(
          node.tagName,
          "Product source must not recreate the built-in Select with a native <select>. Declare a select schema control.",
        ),
      ];
    }
    if (tagName === "textarea") {
      return [
        createViolation(
          node.tagName,
          "Product source must not recreate built-in text or code controls with a native <textarea>. Declare a text or code schema control.",
        ),
      ];
    }

    if (tagName !== "input" && !isTrackedInputTag(node.tagName)) return [];

    const inputType = getInputType(node.attributes);
    if (inputType === null) {
      return [
        createViolation(
          node.tagName,
          "Product Input type must be statically resolvable so the Toolcraft boundary can verify that it does not recreate a built-in control.",
        ),
      ];
    }

    const builtInSchemaType = forbiddenInputTypes.get(inputType);
    if (!builtInSchemaType) return [];

    return [
      createViolation(
        node.tagName,
        `Product source must not recreate a built-in control with input type "${inputType}". Declare the built-in ${builtInSchemaType} schema control.`,
      ),
    ];
  }

  return { inspectNode };
}


=== PATH: toolcraft-main\examples\studio-room\src\toolcraft\ui\components\composites\card.tsx ===
import * as React from "react";

import { cn } from "../../lib/utils";

function Card({
  className,
  size = "default",
  ...props
}: React.ComponentProps<"div"> & { size?: "default" | "sm" }) {
  return (
    <div
      data-slot="card"
      data-size={size}
      className={cn(
        "group/card flex flex-col gap-4 overflow-hidden rounded-lg bg-[color:var(--card)] py-4 text-xs/relaxed text-[color:var(--card-foreground)] ring-1 ring-[color:color-mix(in_oklab,var(--foreground)_10%,transparent)] has-[>img:first-child]:pt-0 data-[size=sm]:gap-3 data-[size=sm]:py-3 *:[img:first-child]:rounded-t-lg *:[img:last-child]:rounded-b-lg",
        className,
      )}
      {...props}
    />
  );
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-lg px-4 group-data-[size=sm]/card:px-3 has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-4 group-data-[size=sm]/card:[.border-b]:pb-3",
        className,
      )}
      {...props}
    />
  );
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-title" className={cn("text-sm font-medium", className)} {...props} />;
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn("text-xs/relaxed text-[color:var(--muted-foreground)]", className)}
      {...props}
    />
  );
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("px-4 group-data-[size=sm]/card:px-3", className)}
      {...props}
    />
  );
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex items-center rounded-b-lg px-4 group-data-[size=sm]/card:px-3 [.border-t]:pt-4 group-data-[size=sm]/card:[.border-t]:pt-3",
        className,
      )}
      {...props}
    />
  );
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
};


=== PATH: toolcraft-main\examples\neon-iceberg\scripts\toolcraft-typescript-declaration-origin.mjs ===
export function toolcraftDeclarationIsExternal(declaration) {
  const sourceFile = declaration?.getSourceFile();
  if (!sourceFile) return false;
  return sourceFile.hasNoDefaultLib === true ||
    sourceFile.isDeclarationFile === true &&
      sourceFile.fileName.replaceAll("\\", "/").includes("/node_modules/");
}


=== PATH: toolcraft-main\examples\work-with-masks\src\app\acceptance\sections.ts ===
export function getToolcraftSectionLabel(
  sectionTitle: string | undefined,
  sectionIndex: number,
): string {
  return sectionTitle?.trim() || `untitled section ${sectionIndex + 1}`;
}


=== PATH: toolcraft-main\examples\frozen-matter\src\toolcraft\ui\components\controls\gradient\gradient-control.tsx ===
"use client";

import type * as React from "react";
import { useEffect, useRef, useState } from "react";

import { Field } from "../../primitives";
import {
  type ControlChangeMeta,
  type ControlValueChangeHandler,
  type GradientStop,
  type GradientType,
} from "../control-types";
import {
  getGradientAngle,
  getGradientBackground,
  getGradientType,
} from "./gradient-control-utils";
import { GradientStopsList } from "./gradient-stop-list";
import { useGradientStopsController } from "./gradient-stops-controller";
import { GradientStopsTrack } from "./gradient-stops-track";
import { GradientToolbar } from "./gradient-toolbar";

export type GradientControlProps = {
  angle?: number;
  gradientType?: GradientType;
  name?: string;
  onValueChange?: ControlValueChangeHandler<{
    angle: number;
    gradientType: GradientType;
    stops: readonly GradientStop[];
  }>;
  stops: readonly GradientStop[];
};

export function GradientControl({
  angle: angleProp,
  gradientType: gradientTypeProp,
  name = "Gradient",
  onValueChange,
  stops,
}: GradientControlProps): React.JSX.Element {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [uncontrolledAngle, setUncontrolledAngle] = useState(() =>
    getGradientAngle(angleProp),
  );
  const [uncontrolledGradientType, setUncontrolledGradientType] = useState(() =>
    getGradientType(gradientTypeProp),
  );
  const angle =
    typeof angleProp === "undefined"
      ? uncontrolledAngle
      : getGradientAngle(angleProp);
  const gradientType =
    typeof gradientTypeProp === "undefined"
      ? uncontrolledGradientType
      : getGradientType(gradientTypeProp);

  useEffect(() => {
    if (typeof angleProp !== "undefined") {
      setUncontrolledAngle(getGradientAngle(angleProp));
    }
  }, [angleProp]);

  useEffect(() => {
    if (typeof gradientTypeProp !== "undefined") {
      setUncontrolledGradientType(getGradientType(gradientTypeProp));
    }
  }, [gradientTypeProp]);

  function handleValueChange(
    value: {
      angle: number;
      gradientType: GradientType;
      stops: readonly GradientStop[];
    },
    meta?: ControlChangeMeta,
  ): void {
    if (typeof angleProp === "undefined") {
      setUncontrolledAngle(value.angle);
    }

    if (typeof gradientTypeProp === "undefined") {
      setUncontrolledGradientType(value.gradientType);
    }

    if (meta) {
      onValueChange?.(value, meta);
      return;
    }

    onValueChange?.(value);
  }

  const controller = useGradientStopsController({
    angle,
    gradientType,
    name,
    onValueChange: handleValueChange,
    stops,
    trackRef,
  });

  return (
    <Field className="min-w-0 !gap-[3px]">
      <div
        className="flex min-w-0 flex-col gap-3"
        data-slot="gradient-stops-control-main"
      >
        <div className="flex h-fit min-w-0 items-center justify-start">
          <GradientToolbar
            angle={angle}
            name={name}
            onAngleChange={controller.updateAngle}
            onTypeChange={controller.updateGradientType}
            type={gradientType}
          />
        </div>
        <div className="min-w-0">
          <GradientStopsTrack
            draggingIndex={controller.draggingIndex}
            gradient={getGradientBackground(gradientType, stops, angle)}
            onDragEnd={() => controller.setDraggingIndex(null)}
            onPointerDown={controller.handleTrackPointerDown}
            onPointerMove={controller.handleTrackPointerMove}
            onRemoveStop={controller.handleStopDoubleClick}
            onRemoveStopByKey={controller.handleStopKeyDown}
            onStartDrag={controller.handleStartDrag}
            selectedIndex={controller.selectedIndex}
            stops={controller.indexedStops}
            trackRef={trackRef}
          />
        </div>
      </div>
      <GradientStopsList
        onAdd={controller.addStop}
        onColorChange={(index, nextColor) =>
          controller.updateStop(index, { color: nextColor })
        }
        onOpacityChange={(index, nextOpacity) =>
          controller.updateStop(index, { opacity: nextOpacity })
        }
        onPositionChange={(index, nextPosition) =>
          controller.updateStop(index, { position: nextPosition })
        }
        onRemove={controller.removeStop}
        onSelect={controller.selectStop}
        selectedIndex={controller.selectedIndex}
        stops={controller.indexedStops}
      />
    </Field>
  );
}


=== PATH: toolcraft-main\examples\neon-globe\scripts\toolcraft-renderer-provider.types.test.mts ===
import {
  enableRendererProvider,
  inspectRendererProvider,
  parseRendererProviderCatalog,
  rendererProviderCompatibilityCommandIds,
} from "../src/toolcraft/renderer-providers/provider-config.mjs";
import type {
  EnableRendererProviderInput,
  EnableRendererProviderResult,
  InspectRendererProviderInput,
  RendererProviderInspection,
  RendererProviderCompatibilityCommandId,
} from "../src/toolcraft/renderer-providers/provider-config.mjs";

const input: EnableRendererProviderInput = {
  catalog: {
    schemaVersion: 2,
    providers: {},
  },
  packageJson: {
    dependencies: {},
    name: "type-contract-fixture",
  },
  providerId: "vgpu",
};
const catalog = parseRendererProviderCatalog(input.catalog);
const result = enableRendererProvider(input);
const inspectionInput: InspectRendererProviderInput = input;
const inspection = inspectRendererProvider(inspectionInput);
const inspectionStatus: "absent" | "exact" | "drifted" = inspection.status;
const commandIds: readonly ["enable", "install", "wgsl-check", "delivery"] =
  rendererProviderCompatibilityCommandIds;
const commandId: RendererProviderCompatibilityCommandId = commandIds[0];
const runtimeRole: "runtime" = catalog.providers.vgpu.dependencies[0].role;
const approvedRuntimeName: "vgpu" =
  catalog.providers.vgpu.approvedRelease.dependencies[0].name;
const approvedToolingName: "@vgpu/wgsl" =
  catalog.providers.vgpu.approvedRelease.dependencies[1].name;

// @ts-expect-error Parsed catalogs are immutable.
catalog.schemaVersion = 1;
// @ts-expect-error Parsed provider definitions are immutable.
catalog.providers.vgpu.capability = "replacement";
// @ts-expect-error Provider dependency tuples are immutable.
catalog.providers.vgpu.dependencies.push(catalog.providers.vgpu.dependencies[0]);
// @ts-expect-error Dependency roles are fixed by tuple position.
catalog.providers.vgpu.dependencies[0].role = "wgsl-tooling";
// @ts-expect-error Enable results are immutable.
result.changed = false;
// @ts-expect-error Inspection results are immutable.
inspection.status = "exact";
// @ts-expect-error Inspection errors are immutable.
inspection.errors.push("replacement");
// @ts-expect-error Enabled package dependencies are immutable.
result.packageJson.dependencies!.vgpu = "9.9.9";
// @ts-expect-error The semantic command tuple cannot be extended.
rendererProviderCompatibilityCommandIds.push("upgrade");
// @ts-expect-error Compatibility command ids are a closed union.
const invalidCommandId: RendererProviderCompatibilityCommandId = "upgrade";

enableRendererProvider({
  ...input,
  // @ts-expect-error Enable inputs reject unsupported top-level keys.
  unexpected: true,
});

// @ts-expect-error Enable inputs require a provider id.
const missingProviderId: EnableRendererProviderInput = {
  catalog: input.catalog,
  packageJson: input.packageJson,
};

const invalidResult: EnableRendererProviderResult = {
  changed: false,
  packageJson: {},
  // @ts-expect-error Enable outputs reject unsupported top-level keys.
  unexpected: true,
};

const invalidInspection: RendererProviderInspection = {
  ...inspection,
  // @ts-expect-error Inspection status is a closed union.
  status: "enabled",
};

void [
  catalog,
  result,
  inspection,
  inspectionStatus,
  commandId,
  runtimeRole,
  approvedRuntimeName,
  approvedToolingName,
  invalidCommandId,
  missingProviderId,
  invalidResult,
  invalidInspection,
];


=== PATH: toolcraft-main\starter\src\toolcraft\ui\components\controls\color\color-opacity-input.tsx ===
"use client";

import * as React from "react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "../../primitives";
import type { ControlChangeMeta } from "../control-types";

export function parseOpacityValue(opacity: number | undefined): number {
  return Math.min(100, Math.max(0, Math.round(opacity ?? 100)));
}

function normalizeOpacityInput(value: string): number {
  const parsedValue = Number.parseFloat(value);

  return Number.isFinite(parsedValue)
    ? Math.min(100, Math.max(0, Math.round(parsedValue)))
    : 100;
}

export function ColorOpacityInput({
  label,
  name,
  onOpacityChange,
  opacity,
}: {
  label: string;
  name?: string;
  onOpacityChange: (nextOpacity: number, meta?: ControlChangeMeta) => void;
  opacity: number;
}): React.JSX.Element {
  const committedOpacity = String(parseOpacityValue(opacity));
  const [draftOpacity, setDraftOpacity] = React.useState(committedOpacity);

  React.useEffect(() => {
    setDraftOpacity(committedOpacity);
  }, [committedOpacity]);

  function commitOpacity(nextDraft = draftOpacity): void {
    const trimmedDraft = nextDraft.trim();

    if (trimmedDraft === "" || !Number.isFinite(Number.parseFloat(trimmedDraft))) {
      setDraftOpacity(committedOpacity);
      return;
    }

    const nextOpacity = normalizeOpacityInput(trimmedDraft);

    setDraftOpacity(String(nextOpacity));

    if (nextOpacity !== parseOpacityValue(opacity)) {
      onOpacityChange(nextOpacity);
    }
  }

  return (
    <InputGroup className="w-14 flex-none rounded-l-none [&:not(:focus-within):hover]:!border-[color:color-mix(in_oklab,var(--border)_20%,transparent)] [&:not(:focus-within):hover]:text-[color:var(--foreground)]">
      <InputGroupInput
        aria-label={`${label} opacity`}
        autoComplete="off"
        className="pl-2 pr-1 text-right font-mono"
        inputMode="numeric"
        name={name}
        onBlur={() => commitOpacity()}
        onChange={(event) => setDraftOpacity(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commitOpacity(event.currentTarget.value);
            event.currentTarget.blur();
            return;
          }

          if (event.key === "Escape") {
            event.preventDefault();
            setDraftOpacity(committedOpacity);
            event.currentTarget.blur();
          }
        }}
        type="text"
        value={draftOpacity}
      />
      <InputGroupAddon align="inline-end" className="pr-1.5 pl-0">
        <InputGroupText className="group-hover/input-group:text-[color:var(--foreground)]">
          %
        </InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}


=== PATH: toolcraft-main\examples\work-with-masks\src\toolcraft\runtime\model-import\canonical\model-document-codec-error.ts ===
export type ToolcraftModelDocumentCodecFailureCode =
  | "bad-magic"
  | "duplicate-section"
  | "encoded-size-limit-exceeded"
  | "empty-metadata"
  | "estimated-worker-memory-limit-exceeded"
  | "invalid-header-size"
  | "invalid-input"
  | "invalid-limit-options"
  | "invalid-metadata-encoding"
  | "invalid-metadata-shape"
  | "invalid-section-byte-length"
  | "invalid-section-count"
  | "invalid-section-flags"
  | "invalid-section-order"
  | "malformed-metadata"
  | "max-nodes-exceeded"
  | "max-primitives-exceeded"
  | "max-references-exceeded"
  | "max-triangles-exceeded"
  | "max-textures-exceeded"
  | "max-vertices-exceeded"
  | "non-canonical-metadata"
  | "payload-layout-mismatch"
  | "section-length-limit-exceeded"
  | "string-limit-exceeded"
  | "trailing-data"
  | "truncated-envelope"
  | "truncated-header"
  | "unknown-section"
  | "unsafe-metadata-integer"
  | "unsafe-section-length"
  | "unsupported-codec-version";

export class ToolcraftModelDocumentCodecError extends Error {
  readonly code: ToolcraftModelDocumentCodecFailureCode;
  readonly path: string;

  constructor(
    code: ToolcraftModelDocumentCodecFailureCode,
    path: string,
    message: string,
  ) {
    super(`[model-document-codec:${code}] ${message}`);
    this.name = "ToolcraftModelDocumentCodecError";
    this.code = code;
    this.path = path;
  }
}

export function throwModelDocumentCodecError(
  code: ToolcraftModelDocumentCodecFailureCode,
  path: string,
  message: string,
): never {
  throw new ToolcraftModelDocumentCodecError(code, path, message);
}


=== PATH: toolcraft-main\examples\studio-room\src\toolcraft\ui\components\panel\panel-header.tsx ===
"use client";

import * as React from "react";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";

import { PrimitiveArrowIcon } from "../primitives";
import {
  PanelIconButton,
  stopPanelHeaderButtonPointerDown,
} from "./panel-icon-button";

type PanelHeaderProps = {
  collapsed: boolean;
  collapseLabel?: string;
  expandLabel?: string;
  onResetControls?: () => void;
  onToggleCollapsed: () => void;
  title: string;
};

export function PanelHeader({
  collapsed,
  collapseLabel = "Collapse controls",
  expandLabel = "Expand controls",
  onResetControls,
  onToggleCollapsed,
  title,
}: PanelHeaderProps): React.JSX.Element {
  return (
    <div className="shrink-0" data-slot="properties-panel-header-shell">
      <div
        className="flex h-9 touch-none items-center justify-between gap-3 pr-1 pl-3 hover:cursor-grab active:cursor-grabbing"
        data-panel-drag-handle=""
        data-slot="properties-panel-header"
      >
        <p className="m-0 min-w-0 truncate text-xs-plus font-medium text-[color:var(--foreground)]">
          {title}
        </p>
        <div className="inline-flex shrink-0 items-center gap-1">
          {collapsed || !onResetControls ? null : (
            <PanelIconButton
              label="Reset controls"
              onClick={onResetControls}
              onPointerDown={stopPanelHeaderButtonPointerDown}
              spinOnClick
            >
              <ArrowCounterClockwiseIcon />
            </PanelIconButton>
          )}
          <PanelIconButton
            label={collapsed ? expandLabel : collapseLabel}
            onClick={onToggleCollapsed}
            onPointerDown={stopPanelHeaderButtonPointerDown}
          >
            <PrimitiveArrowIcon direction={collapsed ? "down" : "up"} />
          </PanelIconButton>
        </div>
      </div>
    </div>
  );
}


=== PATH: toolcraft-main\examples\neon-iceberg\src\toolcraft\runtime\testing\performance-fixture-numeric.ts ===
const toolcraftFixtureComparisonUlps = 8;

export function areToolcraftFixtureValuesEqual(
  left: number,
  right: number,
): boolean {
  if (left === right) return true;
  if (!Number.isFinite(left) || !Number.isFinite(right)) return false;

  const scale = Math.max(Math.abs(left), Math.abs(right));
  const ulp = Math.max(Number.MIN_VALUE, Number.EPSILON * scale);
  return Math.abs(left - right) <= toolcraftFixtureComparisonUlps * ulp;
}

export function isToolcraftFixtureValueWithinRange(
  value: number,
  minimum: number,
  maximum: number,
): boolean {
  return (
    (value > minimum || areToolcraftFixtureValuesEqual(value, minimum)) &&
    (value < maximum || areToolcraftFixtureValuesEqual(value, maximum))
  );
}


=== PATH: toolcraft-main\starter\src\app\app-acceptance.custom-control-fit-check.test.ts ===
import { describe, expect, it } from "vitest";

import {
  createContractSectionInventoryFixture,
  defineContractSchemaFixture,
  validateContractAcceptance,
} from "./app-acceptance.contract-fixtures";

describe("starter acceptance custom control built-in fit contract", () => {
  it("rejects custom controls with invalid built-in fit checks", () => {
    const schema = defineContractSchemaFixture({
      base: {
        identity: { id: "contract-fixture", title: "Contract fixture" },
        canvas: { enabled: true },
        panels: {
          controls: {
            sections: [
              {
                id: "glyphs",
                controls: {
                  glyphRamp: {
                    applicability: { mode: "always" as const },
                    defaultValue: [],
                    label: "Glyph ramp",
                    orderRole: "input",
                    target: "glyph.ramp",
                    type: "glyphRamp",
                  } as never,
                },
                title: "Glyphs",
              },
            ],
            title: "Controls",
          },
        },
        persistence: { storage: "none" },
      },
      modules: [],
    });

    expect(
      validateContractAcceptance({
        schema: schema,
        acceptance: [
          {
            automated: true,
            automatedTestName: "glyph ramp changes output",
            browser: {
              budget: "standard",
              file: "e2e/app-controls.spec.ts",
              testName: "browser: glyph ramp changes output",
            },
            builtInFitCheck: {
              capabilities: [],
              checkedBuiltIns: ["imaginaryPicker" as never],
              closestBuiltIn: "glyphRamp" as never,
              productObservable:
                "Ordering uploaded glyphs changes the rendered glyph ramp output.",
              whyInsufficient:
                "The built-in controls cannot upload, preview, reorder, and remove a density-ordered glyph set in one runtime value.",
            },
            componentType: "glyphRamp",
            customControlCoverage: [
              "built-in-gap",
              "kit-primitives",
              "minimal-ui",
              "product-output",
              "runtime-state",
            ],
            evidence: "product-output",
            expectedObservable:
              "Choosing and ordering glyphs changes the rendered product output.",
            fixture: "glyph ramp fixture",
            id: "glyph.ramp",
            kind: "control",
            target: "glyph.ramp",
            userAction: "Upload, reorder, and remove glyphs.",
          },
        ],
        sectionInventory: createContractSectionInventoryFixture(schema, [
          {
            entity: "Glyphs",
            entityId: "glyphs",
            finiteSelectors: [],
            groupingReason: "Glyph controls edit one rendered glyph ramp.",
            id: "glyphs",
          },
        ]),
      }),
    ).toEqual([
      "Glyphs / glyphRamp (glyph.ramp) builtInFitCheck.capabilities must declare the product capabilities that require custom UI; prose labels are not capability evidence.",
      "Glyphs / glyphRamp (glyph.ramp) builtInFitCheck.checkedBuiltIns contains unknown built-in controls: imaginaryPicker.",
      'Glyphs / glyphRamp (glyph.ramp) builtInFitCheck.closestBuiltIn must be one of the checked built-ins or "none".',
      "Glyphs / glyphRamp (glyph.ramp) builtInFitCheck.capabilities must include custom-interaction, custom-value-model, or custom-visualization; collection or command chrome alone is not enough to justify custom UI.",
    ]);
  });

  it("rejects custom controls justified only by visual chrome", () => {
    const schema = defineContractSchemaFixture({
      base: {
        identity: { id: "contract-fixture", title: "Contract fixture" },
        canvas: { enabled: true },
        panels: {
          controls: {
            sections: [
              {
                id: "shape",
                controls: {
                  shapeButtons: {
                    applicability: { mode: "always" as const },
                    defaultValue: "rect",
                    label: false,
                    orderRole: "style",
                    target: "shape.kind",
                    type: "shapeButtons",
                  } as never,
                },
                title: "Shape",
              },
            ],
            title: "Controls",
          },
        },
        persistence: { storage: "none" },
      },
      modules: [],
    });

    expect(
      validateContractAcceptance({
        schema: schema,
        acceptance: [
          {
            automated: true,
            automatedTestName: "shape buttons change output",
            browser: {
              budget: "standard",
              file: "e2e/app-controls.spec.ts",
              testName: "browser: shape buttons change output",
            },
            builtInFitCheck: {
              capabilities: ["commands"],
              checkedBuiltIns: ["actions", "segmented", "select"],
              closestBuiltIn: "segmented",
              productObservable:
                "Choosing a shape changes the rendered product geometry.",
              whyInsufficient:
                "The custom control uses icon buttons and a compact visual layout.",
            },
            componentType: "shapeButtons",
            customControlCoverage: [
              "built-in-gap",
              "kit-primitives",
              "minimal-ui",
              "product-output",
              "runtime-state",
            ],
            evidence: "product-output",
            expectedObservable:
              "Choosing rectangle, circle, or triangle changes the rendered output.",
            fixture: "shape fixture",
            id: "shape.kind",
            kind: "control",
            target: "shape.kind",
            userAction: "Choose each shape icon button.",
          },
        ],
        sectionInventory: createContractSectionInventoryFixture(schema, [
          {
            entity: "Shape",
            entityId: "shape",
            finiteSelectors: [],
            groupingReason:
              "Shape controls choose one rendered product geometry.",
            id: "shape",
          },
        ]),
      }),
    ).toEqual([
      "Shape / shapeButtons (shape.kind) builtInFitCheck.capabilities must include custom-interaction, custom-value-model, or custom-visualization; collection or command chrome alone is not enough to justify custom UI.",
    ]);
  });
});


=== PATH: hallmark-main\site\themes\lumen\page.js ===
// quarry: the answer streams in once, a sample day of traffic under one flat price line, code tabs and copy.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // the answer streams in word by word, once
  const a = document.querySelector('[data-stream]');
  if (a && !still) {
    const full = a.textContent;
    const words = full.split(/(\s+)/);
    a.textContent = '';
    let i = 0;
    setTimeout(function tick() {
      a.textContent += words[i++] || '';
      if (i < words.length) setTimeout(tick, 60 + Math.random() * 50);
      else a.classList.add('is-done');
    }, 700);
  } else if (a) a.classList.add('is-done');

  // a sample day: the traffic moves, the price line stays flat
  const plot = document.querySelector('[data-day]');
  if (plot) {
    const N = 96, pts = [];
    for (let i = 0; i <= N; i++) {
      const h = i / N * 24;
      const base = 0.18 + 0.34 * Math.exp(-Math.pow((h - 14) / 4.2, 2)) + 0.2 * Math.exp(-Math.pow((h - 20.5) / 1.6, 2));
      const spike = h > 9.8 && h < 10.6 ? 0.36 * Math.sin((h - 9.8) / 0.8 * Math.PI) : 0;
      pts.push([i / N * 1000, 300 - (base + spike + 0.025 * Math.sin(i * 1.7)) * 300]);
    }
    const d = 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L');
    plot.innerHTML = `<svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
      <path class="chart__area" d="${d} L1000 300 L0 300 Z"/>
      <path class="chart__load" d="${d}" vector-effect="non-scaling-stroke"/>
      <line class="chart__rate" x1="0" x2="1000" y1="70" y2="70" vector-effect="non-scaling-stroke"/>
    </svg>`;
  }

  // code tabs and copy
  const tabs = [...document.querySelectorAll('.code__tabs [role="tab"]')];
  const pick = (t) => tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; document.getElementById(x.getAttribute('aria-controls')).hidden = !on; });
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pick(t));
    t.addEventListener('keydown', (e) => { const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (k) { const n = tabs[(i + k + tabs.length) % tabs.length]; pick(n); n.focus(); } });
  });
  const copy = document.querySelector('[data-copy]');
  if (copy) copy.addEventListener('click', async () => {
    const pre = document.querySelector('.code__body pre[role="tabpanel"]:not([hidden])');
    try { await navigator.clipboard.writeText(pre.textContent); copy.classList.add('is-done'); copy.setAttribute('aria-label', 'Copied'); setTimeout(() => { copy.classList.remove('is-done'); copy.setAttribute('aria-label', 'Copy the request'); }, 1400); } catch (e) {}
  });

})();


=== PATH: toolcraft-main\examples\neon-iceberg\scripts\toolcraft-motion-reference-publication-staging.mjs ===
import path from "node:path";

import {
  requireToolcraftMotionReferenceSourceIdentity,
} from "./toolcraft-motion-reference-roots.mjs";

function fail(message, cause) {
  throw new Error(`Toolcraft motion reference staging scope failed: ${message}`, {
    cause,
  });
}

function isStrictDescendant(root, target) {
  const relative = path.relative(root, target);
  return relative !== "" && relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function requireCanonicalAbsolute(target, label) {
  if (typeof target !== "string" || !path.isAbsolute(target) ||
      path.resolve(target) !== target) {
    fail(`${label} must be a canonical absolute path without traversal`);
  }
  return target;
}

function publicationRecords(records) {
  if (!Array.isArray(records) || records.length === 0) {
    fail("a nonempty publication record group is required");
  }
  const published = records.filter(({ stagingDirectory }) =>
    stagingDirectory !== null);
  if (published.length === 0) {
    fail("a publication group must contain at least one staged study");
  }
  return published;
}

export function defineToolcraftMotionReferenceStagingScope(
  records,
  { sourceIdentity, stagingRoot, temporaryRoot },
) {
  requireToolcraftMotionReferenceSourceIdentity(sourceIdentity);
  requireCanonicalAbsolute(temporaryRoot, "temporary root");
  const published = publicationRecords(records);
  const derivedRoots = new Set(published.map(({ stagingDirectory }) => {
    requireCanonicalAbsolute(stagingDirectory, "staging directory");
    return path.dirname(stagingDirectory);
  }));
  if (derivedRoots.size !== 1) {
    fail("one complete publication must use one canonical staging root");
  }
  const derivedRoot = derivedRoots.values().next().value;
  if (stagingRoot !== undefined && stagingRoot !== derivedRoot) {
    fail("declared staging root must own every staged study directly");
  }
  requireCanonicalAbsolute(derivedRoot, "staging root");
  if (!isStrictDescendant(temporaryRoot, derivedRoot) ||
      path.basename(derivedRoot) !== `${sourceIdentity}.staging`) {
    fail("staging root must be source-owned beneath the checked temporary root");
  }
  for (const { finalDirectory, stagingDirectory } of published) {
    requireCanonicalAbsolute(finalDirectory, "final directory");
    if (path.dirname(stagingDirectory) !== derivedRoot ||
        path.basename(stagingDirectory) !== path.basename(finalDirectory)) {
      fail("each staged study must be the direct expected child of its staging root");
    }
  }
  return { sourceIdentity, stagingRoot: derivedRoot, temporaryRoot };
}

async function requireDirectDirectoryChain(
  fileSystem,
  root,
  target,
  { allowMissingTarget },
) {
  const relative = path.relative(root, target);
  let current = root;
  for (const component of ["", ...relative.split(path.sep)]) {
    if (component !== "") current = path.join(current, component);
    let status;
    try {
      status = await fileSystem.lstat(current);
    } catch (error) {
      if (allowMissingTarget && error?.code === "ENOENT") return;
      fail(`staging path is missing or unreadable: ${current}`, error);
    }
    if (!status.isDirectory() || status.isSymbolicLink()) {
      fail(`staging path must contain only direct directories, not links: ${current}`);
    }
  }
  const [realRoot, realTarget] = await Promise.all([
    fileSystem.realpath(root),
    fileSystem.realpath(target),
  ]);
  const contained = target === root ? realTarget === realRoot :
    isStrictDescendant(realRoot, realTarget);
  if (!contained) {
    fail("staging path real location escapes its checked directory boundary");
  }
}

export async function requireToolcraftMotionReferenceStagingScope(
  records,
  {
    allowMissingStagingDirectories = false,
    fileSystem,
    sourceIdentity,
    stagingRoot,
    temporaryRoot,
  },
) {
  const scope = defineToolcraftMotionReferenceStagingScope(records, {
    sourceIdentity, stagingRoot, temporaryRoot,
  });
  await requireDirectDirectoryChain(
    fileSystem, temporaryRoot, scope.stagingRoot,
    { allowMissingTarget: allowMissingStagingDirectories },
  );
  for (const { stagingDirectory } of publicationRecords(records)) {
    await requireDirectDirectoryChain(
      fileSystem, scope.stagingRoot, stagingDirectory,
      { allowMissingTarget: allowMissingStagingDirectories },
    );
  }
  return scope;
}


=== PATH: toolcraft-main\examples\neon-iceberg\src\toolcraft\ui\components\controls\color\color-value-utils.ts ===
import { readBrowserCssCustomProperty } from "../../primitives/browser-transport";

function resolveCssVariableColor(color: string): string {
  const variableMatch = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/i.exec(
    color.trim(),
  );

  if (!variableMatch?.[1]) {
    return color;
  }

  const resolvedValue = readBrowserCssCustomProperty(variableMatch[1]);
  const fallbackValue = variableMatch[2]?.trim();
  const nextColor = resolvedValue.trim() || fallbackValue;

  return nextColor ? resolveCssVariableColor(nextColor) : color;
}

function formatHexChannel(value: number): string {
  return Math.round(Math.min(1, Math.max(0, value)) * 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
}

function linearSrgbToSrgb(value: number): number {
  return value >= 0.0031308
    ? 1.055 * value ** (1 / 2.4) - 0.055
    : 12.92 * value;
}

function oklchToHex(color: string): string | null {
  const match =
    /^oklch\(\s*([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)(?:deg)?(?:\s*\/\s*[+-]?\d*\.?\d+%?)?\s*\)$/i.exec(
      color.trim(),
    );

  if (!match) {
    return null;
  }

  const rawLightness = match[1] ?? "";
  const lightness = rawLightness.endsWith("%")
    ? Number.parseFloat(rawLightness) / 100
    : Number.parseFloat(rawLightness);
  const chroma = Number.parseFloat(match[2] ?? "");
  const hue = (Number.parseFloat(match[3] ?? "") * Math.PI) / 180;

  if (
    !Number.isFinite(lightness) ||
    !Number.isFinite(chroma) ||
    !Number.isFinite(hue)
  ) {
    return null;
  }

  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const lCone = lightness + 0.3963377774 * a + 0.2158037573 * b;
  const mCone = lightness - 0.1055613458 * a - 0.0638541728 * b;
  const sCone = lightness - 0.0894841775 * a - 1.291485548 * b;
  const l = lCone ** 3;
  const m = mCone ** 3;
  const s = sCone ** 3;
  const red = linearSrgbToSrgb(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
  );
  const green = linearSrgbToSrgb(
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
  );
  const blue = linearSrgbToSrgb(
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  );

  return `#${formatHexChannel(red)}${formatHexChannel(green)}${formatHexChannel(blue)}`;
}

function rgbToHex(color: string): string | null {
  const match =
    /^rgba?\(\s*([+-]?\d*\.?\d+%?)\s*[,\s]\s*([+-]?\d*\.?\d+%?)\s*[,\s]\s*([+-]?\d*\.?\d+%?)/i.exec(
      color.trim(),
    );

  if (!match) {
    return null;
  }

  const channels = [match[1] ?? "", match[2] ?? "", match[3] ?? ""].map(
    (channel) => {
      const parsed = Number.parseFloat(channel);
      return channel.endsWith("%") ? parsed / 100 : parsed / 255;
    },
  );

  if (channels.some((channel) => !Number.isFinite(channel))) {
    return null;
  }

  const [red = 0, green = 0, blue = 0] = channels;

  return `#${formatHexChannel(red)}${formatHexChannel(green)}${formatHexChannel(blue)}`;
}

export function getNativeColorPickerValue(color: string): string {
  const trimmedColor = resolveCssVariableColor(color).trim();
  const bareHexMatch = /^([0-9a-f]{6})$/i.exec(trimmedColor);

  if (bareHexMatch?.[1]) {
    return `#${bareHexMatch[1].toUpperCase()}`;
  }

  const hexMatch = /^#([0-9a-f]{6})$/i.exec(trimmedColor);

  if (hexMatch?.[1]) {
    return `#${hexMatch[1].toUpperCase()}`;
  }

  const shortHexMatch = /^#([0-9a-f]{3})$/i.exec(trimmedColor);

  if (shortHexMatch?.[1]) {
    const [red = "0", green = "0", blue = "0"] = shortHexMatch[1];
    return `#${red}${red}${green}${green}${blue}${blue}`.toUpperCase();
  }

  const parsedFunctionalColor =
    oklchToHex(trimmedColor) ?? rgbToHex(trimmedColor);

  if (parsedFunctionalColor) {
    return parsedFunctionalColor;
  }

  return "#000000";
}

export function getSwatchColorValue(color: string): string {
  const trimmedColor = color.trim();

  if (trimmedColor.startsWith("var(") || trimmedColor.includes("(")) {
    return trimmedColor;
  }

  return getNativeColorPickerValue(trimmedColor);
}

export function getHexDraftValue(color: string, showHash: boolean): string {
  const hexColor = getNativeColorPickerValue(color);

  return showHash ? hexColor : hexColor.slice(1);
}

export function getSanitizedHexDraft(
  value: string,
  showHash: boolean,
): string {
  const hex = value
    .replace(/[^\da-f]/gi, "")
    .slice(0, 6)
    .toUpperCase();

  return showHash ? `#${hex}` : hex;
}

export function getCommittedHexColor(value: string): string | null {
  const hex = value
    .replace(/[^\da-f]/gi, "")
    .slice(0, 6)
    .toUpperCase();

  return hex.length === 6 ? `#${hex}` : null;
}


=== PATH: toolcraft-main\examples\polar-signals\scripts\toolcraft-renderer-provider.test.mjs ===
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";

import {
  enableRendererProvider,
  inspectRendererProvider,
  parseRendererProviderCatalog,
  rendererProviderCompatibilityCommandIds,
} from "../src/toolcraft/renderer-providers/provider-config.mjs";
import {
  assertCallerPackageRemainsMutable,
  catalogWithDependency,
  invalidDependencyValueCases,
  syntheticCatalog,
  syntheticDependencies,
} from "./toolcraft-renderer-provider-test-helpers.mjs";

const syntheticProvider = parseRendererProviderCatalog(
  syntheticCatalog,
).providers.vgpu;

test("provider compatibility command ids are the closed frozen sequence", () => {
  assert.deepEqual(rendererProviderCompatibilityCommandIds, [
    "enable",
    "install",
    "wgsl-check",
    "delivery",
  ]);
  assert.equal(Object.isFrozen(rendererProviderCompatibilityCommandIds), true);
});

test("catalog parser returns a stable deeply immutable provider view", () => {
  assert.equal(Object.isFrozen(syntheticCatalog), true);
  assert.equal(Object.isFrozen(syntheticCatalog.providers), true);
  assert.equal(
    Object.isFrozen(syntheticCatalog.providers.vgpu.approvedRelease.dependencies),
    true,
  );
  assert.equal(
    Object.isFrozen(syntheticCatalog.providers.vgpu.approvedRelease.dependencies[0]),
    true,
  );
  assert.equal(Object.isFrozen(syntheticDependencies), true);
  assert.equal(Object.isFrozen(invalidDependencyValueCases), true);
  assert.equal(Object.isFrozen(invalidDependencyValueCases[0]), true);
  const parsed = parseRendererProviderCatalog(syntheticCatalog);

  assert.equal(parsed.schemaVersion, 2);
  assert.deepEqual(parsed.providers.vgpu, syntheticProvider);
  assert.equal(Object.isFrozen(parsed), true);
  assert.equal(Object.isFrozen(parsed.providers), true);
  assert.equal(Object.isFrozen(parsed.providers.vgpu), true);
  assert.equal(Object.isFrozen(parsed.providers.vgpu.dependencies), true);
  assert.equal(Object.isFrozen(parsed.providers.vgpu.dependencies[0]), true);
  assert.equal(Object.isFrozen(parsed.providers.vgpu.requiredExports), true);
  assert.equal(
    parsed.providers.vgpu.adapterContractVersion,
    parsed.providers.vgpu.approvedRelease.adapterContractVersion,
  );
  assert.equal(
    parsed.providers.vgpu.dependencies,
    parsed.providers.vgpu.approvedRelease.dependencies,
  );
});

test("production provider catalog is semantically valid", async () => {
  const source = await fs.readFile(
    new URL("../src/toolcraft/renderer-providers/catalog.json", import.meta.url),
    "utf8",
  );
  const parsed = parseRendererProviderCatalog(JSON.parse(source));

  assert.equal(Object.keys(parsed.providers).length > 0, true);
  assert.equal(Object.isFrozen(parsed), true);
});

test("provider inspection returns closed frozen absent exact and drifted states", () => {
  const input = {
    catalog: syntheticCatalog,
    providerId: "vgpu",
  };
  const absentPackage = { dependencies: {}, name: "absent-app" };
  const absentSource = JSON.stringify(absentPackage);
  const absent = inspectRendererProvider({
    ...input,
    packageJson: absentPackage,
  });

  assert.deepEqual(absent, {
    errors: [],
    mismatchedDependencies: [],
    missingDependencies: syntheticProvider.dependencies,
    provider: syntheticProvider,
    providerId: "vgpu",
    status: "absent",
  });
  assert.deepEqual(Object.keys(absent).sort(), [
    "errors",
    "mismatchedDependencies",
    "missingDependencies",
    "provider",
    "providerId",
    "status",
  ]);
  assert.equal(JSON.stringify(absentPackage), absentSource);

  const exactPackage = {
    dependencies: syntheticDependencies,
    name: "exact-app",
  };
  const exactSource = JSON.stringify(exactPackage);
  const exact = inspectRendererProvider({
    ...input,
    packageJson: exactPackage,
  });
  assert.deepEqual(exact, {
    errors: [],
    mismatchedDependencies: [],
    missingDependencies: [],
    provider: syntheticProvider,
    providerId: "vgpu",
    status: "exact",
  });
  assert.equal(JSON.stringify(exactPackage), exactSource);

  const driftedPackage = {
    dependencies: { vgpu: "^1.2.3" },
    name: "drifted-app",
  };
  const driftedSource = JSON.stringify(driftedPackage);
  const drifted = inspectRendererProvider({
    ...input,
    packageJson: driftedPackage,
  });
  assert.deepEqual(drifted, {
    errors: [
      'packageJson.dependencies.vgpu must equal approved version "1.2.3"; received "^1.2.3".',
      'packageJson.dependencies.@vgpu/wgsl must equal approved version "1.2.3"; received undefined.',
    ],
    mismatchedDependencies: [
      {
        actualVersion: "^1.2.3",
        dependency: syntheticProvider.dependencies[0],
        error:
          'packageJson.dependencies.vgpu must equal approved version "1.2.3"; received "^1.2.3".',
      },
    ],
    missingDependencies: [syntheticProvider.dependencies[1]],
    provider: syntheticProvider,
    providerId: "vgpu",
    status: "drifted",
  });
  assert.equal(JSON.stringify(driftedPackage), driftedSource);

  for (const inspection of [absent, exact, drifted]) {
    assert.equal(Object.isFrozen(inspection), true);
    assert.equal(Object.isFrozen(inspection.errors), true);
    assert.equal(Object.isFrozen(inspection.missingDependencies), true);
    assert.equal(Object.isFrozen(inspection.mismatchedDependencies), true);
    assert.equal(Object.isFrozen(inspection.provider), true);
  }
});

test("provider inspection represents invalid dependency values without freezing caller input", () => {
  for (const { actualVersion, createValue, name } of invalidDependencyValueCases) {
    const value = createValue();
    const packageJson = {
      dependencies: { ...syntheticDependencies, vgpu: value },
      name: `${name}-value-app`,
    };
    const before = JSON.stringify(packageJson);
    const inspection = inspectRendererProvider({
      catalog: syntheticCatalog,
      packageJson,
      providerId: "vgpu",
    });

    assert.equal(inspection.status, "drifted");
    assert.deepEqual(inspection.errors, [
      `packageJson.dependencies.vgpu must equal approved version "1.2.3"; received ${actualVersion}.`,
    ]);
    assert.deepEqual(inspection.mismatchedDependencies, [
      {
        actualVersion,
        dependency: syntheticProvider.dependencies[0],
        error: inspection.errors[0],
      },
    ]);
    assert.equal(JSON.stringify(packageJson), before);
    assertCallerPackageRemainsMutable(packageJson, value);

    assert.throws(
      () =>
        enableRendererProvider({
          catalog: syntheticCatalog,
          packageJson,
          providerId: "vgpu",
        }),
      new TypeError(inspection.errors[0]),
    );
    assert.equal(JSON.stringify(packageJson), before);
    assertCallerPackageRemainsMutable(packageJson, value);
  }
});

test("enabling a provider changes only dependencies and is idempotent", () => {
  const packageJson = {
    dependencies: {},
    name: "synthetic-app",
    scripts: { test: "node --test" },
  };
  const originalSource = JSON.stringify({ syntheticCatalog, packageJson });

  const first = enableRendererProvider({
    catalog: syntheticCatalog,
    packageJson,
    providerId: "vgpu",
  });

  assert.deepEqual(first, {
    changed: true,
    packageJson: {
      dependencies: syntheticDependencies,
      name: "synthetic-app",
      scripts: { test: "node --test" },
    },
  });
  assert.equal(JSON.stringify({ syntheticCatalog, packageJson }), originalSource);
  assert.equal(Object.isFrozen(first), true);
  assert.equal(Object.isFrozen(first.packageJson), true);
  assert.equal(Object.isFrozen(first.packageJson.dependencies), true);
  assert.equal(Object.isFrozen(first.packageJson.scripts), true);

  assert.deepEqual(
    enableRendererProvider({
      catalog: syntheticCatalog,
      packageJson: first.packageJson,
      providerId: "vgpu",
    }),
    {
      changed: false,
      packageJson: first.packageJson,
    },
  );
});

test("enabling a provider rejects unknown ids and dependency drift", () => {
  for (const providerId of ["missing", "constructor", "toString", "__proto__"]) {
    assert.throws(
      () =>
        enableRendererProvider({
          catalog: syntheticCatalog,
          packageJson: { dependencies: {} },
          providerId,
        }),
      new TypeError(`Unknown renderer provider "${providerId}".`),
    );
  }

  for (const dependency of syntheticProvider.dependencies) {
    for (const version of ["^1.2.3", "1.2.2"]) {
      const packageJson = {
        dependencies: { [dependency.name]: version },
        scripts: {},
      };
      const before = JSON.stringify(packageJson);
      assert.throws(
        () =>
          enableRendererProvider({
            catalog: syntheticCatalog,
            packageJson,
            providerId: "vgpu",
          }),
        new TypeError(
          `packageJson.dependencies.${dependency.name} must equal approved version "1.2.3"; received "${version}".`,
        ),
      );
      assert.equal(JSON.stringify(packageJson), before);
    }
  }
});

test("catalog parsing rejects ranges, unsorted ids, and malformed closed objects", () => {
  const cases = [
    {
      catalog: catalogWithDependency("runtime", { version: "^1.2.3" }),
      error:
        'catalog.providers.vgpu.approvedRelease.dependencies[0].version must be an exact semver; received "^1.2.3".',
    },
    {
      catalog: {
        schemaVersion: 2,
        providers: {
          zeta: syntheticCatalog.providers.vgpu,
          alpha: syntheticCatalog.providers.vgpu,
        },
      },
      error: "catalog.providers keys must be sorted.",
    },
    {
      catalog: { ...syntheticCatalog, unexpected: true },
      error: 'catalog contains unsupported key "unexpected".',
    },
    {
      catalog: { ...syntheticCatalog, schemaVersion: 1 },
      error: "catalog.schemaVersion must equal 2 or 3.",
    },
    {
      catalog: {
        ...syntheticCatalog,
        providers: {
          vgpu: {
            capability: "shader-webgpu-vgpu",
            requiredExports: [".", "./mock", "./node"],
            viteLoader: "@vgpu/wgsl/loader-vite",
          },
        },
      },
      error: "catalog.providers.vgpu.approvedRelease is required.",
    },
    {
      catalog: catalogWithDependency("runtime", { integrity: "synthetic" }),
      error:
        "catalog.providers.vgpu.approvedRelease.dependencies[0].integrity must begin with sha512-.",
    },
    {
      catalog: {
        ...syntheticCatalog,
        providers: {
          vgpu: {
            ...syntheticCatalog.providers.vgpu,
            approvedRelease: {
              ...syntheticCatalog.providers.vgpu.approvedRelease,
              dependencies: [
                syntheticProvider.dependencies[1],
                syntheticProvider.dependencies[0],
              ],
            },
          },
        },
      },
      error:
        "catalog.providers.vgpu.approvedRelease.dependencies must equal the ordered runtime:vgpu and wgsl-tooling:@vgpu/wgsl tuple.",
    },
    {
      catalog: catalogWithDependency("wgsl-tooling", { name: "vgpu" }),
      error:
        "catalog.providers.vgpu.approvedRelease.dependencies must equal the ordered runtime:vgpu and wgsl-tooling:@vgpu/wgsl tuple.",
    },
  ];

  for (const { catalog, error } of cases) {
    const before = JSON.stringify(catalog);
    assert.throws(() => parseRendererProviderCatalog(catalog), new TypeError(error));
    assert.equal(JSON.stringify(catalog), before);
  }
});

test("catalog versions follow exact SemVer prerelease identifier rules", () => {
  const catalogWithVersion = (version) =>
    ({
      ...syntheticCatalog,
      providers: {
        vgpu: {
          ...syntheticCatalog.providers.vgpu,
          approvedRelease: {
            ...syntheticCatalog.providers.vgpu.approvedRelease,
            dependencies:
              syntheticCatalog.providers.vgpu.approvedRelease.dependencies.map(
                (dependency) => ({ ...dependency, version }),
              ),
          },
        },
      },
    });

  for (const version of [
    "1.2.3-0",
    "1.2.3-alpha.1",
    "1.2.3-alpha-1+build.01",
  ]) {
    assert.equal(
      parseRendererProviderCatalog(catalogWithVersion(version)).providers.vgpu
        .dependencies[0].version,
      version,
    );
  }

  for (const version of ["1.2.3-01", "1.2.3-alpha.01"]) {
    assert.throws(
      () => parseRendererProviderCatalog(catalogWithVersion(version)),
      new TypeError(
        `catalog.providers.vgpu.approvedRelease.dependencies[0].version must be an exact semver; received "${version}".`,
      ),
    );
  }
});


=== PATH: toolcraft-main\examples\polar-signals\scripts\toolcraft-verification-lock.mjs ===
import { mkdir, open, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

async function clearStaleLock(lockPath) {
  try {
    const lock = JSON.parse(await readFile(lockPath, "utf8"));
    if (isProcessAlive(lock.pid)) return false;
  } catch (error) {
    if (error?.code === "ENOENT") return true;
    const lockStat = await stat(lockPath).catch(() => undefined);
    if (lockStat && Date.now() - lockStat.mtimeMs < 60_000) return false;
  }
  await rm(lockPath, { force: true });
  return true;
}

export async function withToolcraftVerificationLock(projectDir, operation) {
  const verificationDir = path.join(
    path.resolve(projectDir),
    ".toolcraft",
    "verification",
  );
  const lockPath = path.join(verificationDir, "delivery.lock");
  await mkdir(verificationDir, { recursive: true });

  let handle;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      handle = await open(lockPath, "wx");
      break;
    } catch (error) {
      if (error?.code !== "EEXIST" || !(await clearStaleLock(lockPath))) {
        throw new Error(
          "Another Toolcraft verification run is already active for this project.",
        );
      }
    }
  }
  if (!handle) {
    throw new Error(
      "Another Toolcraft verification run is already active for this project.",
    );
  }

  try {
    await handle.writeFile(
      `${JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() })}\n`,
    );
    return await operation();
  } finally {
    await handle.close();
    await rm(lockPath, { force: true });
  }
}


=== PATH: toolcraft-main\examples\frozen\src\app\acceptance\control-layout-dependency-rules.ts ===
import type {
  ToolcraftControlConditionSchema,
  ToolcraftControlSchema,
} from "@/toolcraft/runtime";

import type { ToolcraftControlLayoutFacts } from "./control-layout-model";
import { normalizeToolcraftSemanticText } from "./semantic";

function normalizeToolcraftConditionValue(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    const normalized = normalizeToolcraftSemanticText(String(value));
    return normalized || null;
  }

  return null;
}

function getToolcraftConditionBranchTexts(
  condition: ToolcraftControlConditionSchema,
  gateControl: ToolcraftControlSchema,
): string[] {
  const rawValues =
    "equals" in condition
      ? [condition.equals]
      : Array.isArray(condition.oneOf)
        ? [...condition.oneOf]
        : [];
  const normalizedValues = rawValues
    .map(normalizeToolcraftConditionValue)
    .filter((value): value is string => Boolean(value));
  const optionLabels = (gateControl.options ?? [])
    .filter((option) =>
      normalizedValues.includes(normalizeToolcraftSemanticText(option.value)),
    )
    .map((option) => normalizeToolcraftSemanticText(option.label))
    .filter(Boolean);

  return [...new Set([...normalizedValues, ...optionLabels])];
}

function sectionTitleLooksLikeDependencyBranch({
  condition,
  gateControl,
  sectionTitle,
}: {
  condition: ToolcraftControlConditionSchema;
  gateControl: ToolcraftControlSchema;
  sectionTitle: string | undefined;
}): boolean {
  const sectionText = normalizeToolcraftSemanticText(sectionTitle);

  if (!sectionText) {
    return false;
  }

  return getToolcraftConditionBranchTexts(condition, gateControl).some(
    (branchText) =>
      branchText.length > 2 &&
      (sectionText === branchText ||
        sectionText.includes(branchText) ||
        branchText.includes(sectionText)),
  );
}

export function getToolcraftControlDependencyGroupingErrors(
  facts: ToolcraftControlLayoutFacts,
): string[] {
  const errors: string[] = [];

  for (const item of facts.visibleControls) {
    for (const [conditionName, condition] of [
      ["visibleWhen", item.control.visibleWhen],
      ["disabledWhen", item.control.disabledWhen],
    ] as const) {
      if (!condition || !item.loosePrefix) {
        continue;
      }

      const gateControl = facts.controlsByTarget.get(condition.target);

      if (!gateControl || gateControl.sectionLabel === item.sectionLabel) {
        continue;
      }

      const sharesTargetEntity =
        gateControl.loosePrefix !== null &&
        gateControl.loosePrefix === item.loosePrefix;
      const looksLikeBranchSection =
        conditionName === "visibleWhen" &&
        sectionTitleLooksLikeDependencyBranch({
          condition,
          gateControl: gateControl.control,
          sectionTitle: item.sectionTitle,
        });

      if (!sharesTargetEntity && !looksLikeBranchSection) {
        continue;
      }

      errors.push(
        `${item.sectionLabel} / ${item.controlId} is gated by ${conditionName} target "${condition.target}" in ${gateControl.sectionLabel}, but it belongs to the same dependency group. Keep selectors and their dependent controls in one semantic section when they describe one product entity or branch; use visibleWhen for branch-specific controls inside that section instead of splitting branch controls into their own section. Do not use disabledWhen for product controls.`,
      );
    }
  }

  return errors;
}


=== PATH: toolcraft-main\examples\neon-globe\scripts\toolcraft-product-boundary.mjs ===
#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createToolcraftPrivateEvidenceImportViolation } from "./toolcraft-product-evidence-import-policy.mjs";
import { isToolcraftTypeScriptCompilerAvailable } from "./toolcraft-typescript-source-evidence.mjs";

function compareCodeUnits(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

export async function evaluateToolcraftProductBoundary({
  aliases,
  allowMissingCompiler = false,
  inventory: providedInventory,
  localDependencyGraph: providedLocalDependencyGraph,
  protectedFilePaths,
  rootDir,
} = {}) {
  const resolvedRootDir =
    rootDir ?? path.resolve(fileURLToPath(new URL("..", import.meta.url)));
  if (!isToolcraftTypeScriptCompilerAvailable()) {
    if (!allowMissingCompiler) {
      throw new Error(
        "TypeScript is required to evaluate the Toolcraft product boundary.",
      );
    }
    return {
      filesystemViolations: [],
      productSourceCount: 0,
      skippedReason:
        "Toolcraft product boundary check passed (dependency-backed graph and AST checks are deferred until dependencies are installed).",
      violations: [],
    };
  }
  const [
    { createToolcraftLocalDependencyGraph },
    dependencyResolution,
    { collectToolcraftFrameworkOwnedLocalPaths },
    { collectToolcraftSourceInventory },
  ] = await Promise.all([
    import("./toolcraft-local-dependency-graph.mjs"),
    import("./toolcraft-product-dependency-resolution.mjs"),
    import("./toolcraft-source-ownership.mjs"),
    import("./toolcraft-source-inventory.mjs"),
  ]);
  const resolvedProtectedFilePaths =
    protectedFilePaths ??
    (await collectToolcraftFrameworkOwnedLocalPaths(resolvedRootDir));
  const inventory =
    providedInventory ??
    (await collectToolcraftSourceInventory({
      includeResourceFiles: true,
      protectedFilePaths: resolvedProtectedFilePaths,
      rootDir: resolvedRootDir,
      sourceRoots: ["src", "e2e"],
    }));
  const configuredAliases =
    aliases ??
    (await dependencyResolution.loadToolcraftLocalModuleAliases({
      rootDir: resolvedRootDir,
      tsconfigPaths: ["tsconfig.json"],
    }));
  const localDependencyGraph =
    providedLocalDependencyGraph ??
    (await createToolcraftLocalDependencyGraph({
      aliases: [
        ...configuredAliases,
        ...dependencyResolution.createToolcraftDefaultSourceAliases(
          resolvedRootDir,
        ),
      ],
      entries: inventory.entries,
      rootDir: resolvedRootDir,
    }));
  const productEntries = localDependencyGraph.entries.filter(
    (entry) =>
      /^(?:e2e|src)\//u.test(entry.repoPath) &&
      entry.owner === "product" &&
      entry.role === "production" &&
      (dependencyResolution.toolcraftModuleExtensions.includes(
        path.extname(entry.repoPath),
      ) ||
        /\.css$/u.test(entry.repoPath)),
  );
  const violations = [];
  const entryByRepoPath = new Map(
    localDependencyGraph.entries.map((entry) => [entry.repoPath, entry]),
  );
  const importsByImporter = new Map();
  for (const evidence of localDependencyGraph.moduleImports) {
    const importerEvidence = importsByImporter.get(evidence.importerRepoPath) ?? [];
    importerEvidence.push(evidence);
    importsByImporter.set(evidence.importerRepoPath, importerEvidence);
  }
  const appendPrivateEvidenceImportViolations = (entry) => {
    for (const moduleImport of importsByImporter.get(entry.repoPath) ?? []) {
      const violation = createToolcraftPrivateEvidenceImportViolation({
        importerRepoPath: entry.repoPath,
        moduleImport,
      });
      if (violation) violations.push(violation);
    }
  };

  for (const entry of productEntries) {
    const sourceRecord = localDependencyGraph.sourceRecords.get(entry.repoPath);
    if (/\.css$/u.test(entry.repoPath)) {
      violations.push(...sourceRecord.cssEvidence.violations);
      continue;
    }
    if (!/\.[cm]?[jt]sx?$/u.test(entry.repoPath)) continue;
    const boundaryEvidence = sourceRecord.boundaryEvidence;
    if (!boundaryEvidence) {
      throw new Error(
        `Canonical dependency graph is missing TypeScript boundary evidence for ${entry.repoPath}.`,
      );
    }
    violations.push(
      ...boundaryEvidence.productSourceViolations,
      ...boundaryEvidence.reservedEvidenceViolations,
      ...boundaryEvidence.playwrightAuthorityViolations,
    );
    appendPrivateEvidenceImportViolations(entry);
    for (const evidence of importsByImporter.get(entry.repoPath) ?? []) {
      if (evidence.resolution === "outside-inventory") {
        violations.push({
          column: 1,
          kind: "source-boundary-escape",
          line: 1,
          message: `Product production source must stay under the scanned src boundary. Move ${evidence.resolvedRepoPath} under src before importing it.`,
          repoPath: entry.repoPath,
        });
      }
      const importedEntry = entryByRepoPath.get(evidence.resolvedRepoPath);
      if (
        importedEntry?.role === "test" ||
        importedEntry?.role === "test-support" ||
        ((evidence.resolution === "outside-inventory" ||
          evidence.resolution === "unresolved-local") &&
          /(?:^|\/)[^/]+\.(?:test|spec)(?:\.[cm]?[jt]sx?)?$/u.test(
            evidence.specifier,
          ))
      ) {
        violations.push({
          column: 1,
          kind: "production-test-import",
          line: 1,
          message: `Production source must not import test or test-support module ${evidence.specifier}. Move reusable product code into an explicit production module.`,
          repoPath: entry.repoPath,
        });
      }
    }
  }

  for (const entry of localDependencyGraph.entries) {
    if (
      !/^(?:e2e|src)\//u.test(entry.repoPath) ||
      entry.owner !== "product" ||
      (entry.role !== "test" && entry.role !== "test-support") ||
      !/\.[cm]?[jt]sx?$/u.test(entry.repoPath)
    ) {
      continue;
    }
    const sourceRecord = localDependencyGraph.sourceRecords.get(entry.repoPath);
    const boundaryEvidence = sourceRecord.boundaryEvidence;
    if (!boundaryEvidence) {
      throw new Error(
        `Canonical dependency graph is missing TypeScript boundary evidence for ${entry.repoPath}.`,
      );
    }
    violations.push(
      ...boundaryEvidence.reservedEvidenceViolations,
      ...boundaryEvidence.playwrightAuthorityViolations,
      ...boundaryEvidence.moduleLoadingViolations,
    );
    appendPrivateEvidenceImportViolations(entry);
  }

  return {
    filesystemViolations: inventory.filesystemViolations,
    productSourceCount: productEntries.length,
    violations: violations.sort(
      (left, right) =>
        compareCodeUnits(left.repoPath, right.repoPath) ||
        left.line - right.line ||
        left.column - right.column,
    ),
  };
}

export function printToolcraftProductBoundaryResult(result, logger = console) {
  for (const violation of result.filesystemViolations) {
    logger.error(`- ${violation.repoPath}: ${violation.reason}`);
  }
  for (const violation of result.violations) {
    logger.error(
      `- ${violation.repoPath}:${violation.line}:${violation.column}: ${violation.message}`,
    );
  }
}

export function toolcraftProductBoundaryPassed(result) {
  return (
    result.filesystemViolations.length === 0 && result.violations.length === 0
  );
}

const scriptPath = fileURLToPath(import.meta.url);
const isDirectExecution =
  process.argv[1] &&
  fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(scriptPath);

if (isDirectExecution) {
  const result = await evaluateToolcraftProductBoundary({
    allowMissingCompiler: process.argv.includes("--allow-missing-compiler"),
  });
  if (!toolcraftProductBoundaryPassed(result)) {
    console.error("Toolcraft product boundary check failed.");
    printToolcraftProductBoundaryResult(result);
    process.exitCode = 1;
  } else {
    console.log(
      result.skippedReason ??
        `Toolcraft product boundary check passed (${result.productSourceCount} product production files).`,
    );
  }
}


=== PATH: toolcraft-main\examples\work-with-masks\src\toolcraft\ui\components\primitives\scroll-fade-types.ts ===
import type React from "react";
import type { CSSProperties, ReactNode, Ref } from "react";

export type ScrollFadeSide = "top" | "bottom" | "left" | "right";
export type ScrollFadeIntensity = "normal" | "medium" | "dense";
export type ScrollFadePreset = "compact" | "default" | "large";
export type ScrollFadeScrollBoundaryBehavior = "contain" | "chain";
export type ScrollFadeVisibilityMode = "overflow" | "terminal";

export interface ScrollFadeProps extends Omit<
  React.ComponentProps<"div">,
  "children" | "className"
> {
  children: ReactNode;
  className?: string;
  containerClassName?: string;
  containerRef?: React.Ref<HTMLDivElement>;
  dismissOnFirstInteraction?: boolean;
  disableTransition?: boolean;
  forceVisible?: boolean;
  height?: number;
  intensity?: ScrollFadeIntensity;
  interactionWatch?: readonly unknown[];
  preset?: ScrollFadePreset;
  scrollBoundaryBehavior?: ScrollFadeScrollBoundaryBehavior;
  side?: ScrollFadeSide;
  showOppositeSide?: boolean;
  visibilityMode?: ScrollFadeVisibilityMode;
  viewportRef?: Ref<HTMLDivElement>;
  watch?: readonly unknown[];
}

export type ScrollFadeRootStyle = CSSProperties & {
  "--scroll-fade-size"?: string;
};

export type ScrollFadeViewportStyle = CSSProperties & {
  "--scroll-fade-leading-fade"?: string;
  "--scroll-fade-leading-solid"?: string;
  "--scroll-fade-mask-image"?: string;
  "--scroll-fade-trailing-fade"?: string;
  "--scroll-fade-trailing-solid"?: string;
};


=== PATH: toolcraft-main\examples\neon-iceberg\src\toolcraft\runtime\state\control-value-labels.ts ===
import type { ToolcraftControlSchema } from "../schema/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asFiniteNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : fallback;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function formatToolcraftControlValueLabel(
  control: ToolcraftControlSchema,
  value: unknown,
): string {
  if (typeof control.valueLabel === "string") {
    return control.valueLabel;
  }

  switch (control.type) {
    case "aspectRatio":
      return isRecord(value)
        ? asString(value.value, `${asFiniteNumber(value.width, 1)}:${asFiniteNumber(value.height, 1)}`)
        : asString(value, "1:1");
    case "checkbox":
    case "switch":
      return value === true ? "On" : "Off";
    case "color":
      return asString(value, "#C1FF00");
    case "colorOpacity": {
      const color = typeof value === "string"
        ? value
        : isRecord(value)
          ? asString(value.hex, "#C1FF00")
          : "#C1FF00";
      const opacity = isRecord(value) ? asFiniteNumber(value.opacity, 100) : 100;
      return `${color} ${opacity}%`;
    }
    case "collectionActions":
    case "sourceCollection":
      return `${Array.isArray(value) ? value.length : 0} items`;
    case "fontPicker":
      return typeof value === "string"
        ? value
        : isRecord(value)
          ? asString(value.fontId, "inter")
          : "inter";
    case "gradient":
      return `${isRecord(value) && Array.isArray(value.stops) ? value.stops.length : 0} stops`;
    case "imagePicker":
      return control.items?.find((item) => item.value === value)?.alt ?? asString(value);
    case "palette":
      return isRecord(value)
        ? [asString(value.family), asString(value.shade)].filter(Boolean).join(" ") || "Palette"
        : "Palette";
    case "rangeInput":
      return isRecord(value)
        ? `${asString(value.start, "0%")} – ${asString(value.end, "100%")}`
        : "0% – 100%";
    case "rangeSlider":
      return Array.isArray(value) && value.length > 0
        ? value.map((item) => `${asFiniteNumber(item)}${control.unit ?? ""}`).join(" – ")
        : "Range";
    case "select":
    case "segmented":
    case "tabs":
      return control.options?.find((option) => option.value === value)?.label ?? asString(value);
    case "slider":
      return `${asFiniteNumber(value, asFiniteNumber(control.defaultValue, control.min ?? 0))}${control.unit ?? ""}`;
    case "vector":
      return isRecord(value)
        ? `${asFiniteNumber(value.x)}, ${asFiniteNumber(value.y)}`
        : "0, 0";
    default:
      return typeof value === "string" || typeof value === "number"
        ? String(value)
        : control.type;
  }
}


=== PATH: toolcraft-main\examples\neon-iceberg\src\toolcraft\runtime\model-import\topology\model-repair-geometry.ts ===
import type { ToolcraftModelBounds } from "../canonical/model-document";
import { calculatePositionBounds } from "./model-topology-math";

export function regenerateAreaWeightedNormals(
  positions: Float32Array,
  indices: Uint32Array,
): Float32Array | undefined {
  const normals = new Float64Array(positions.length);
  let coordinateScale = 0;
  for (const value of positions) coordinateScale = Math.max(coordinateScale, Math.abs(value));
  if (coordinateScale === 0 || !Number.isFinite(coordinateScale)) return undefined;

  for (let offset = 0; offset < indices.length; offset += 3) {
    const a = indices[offset]!;
    const b = indices[offset + 1]!;
    const c = indices[offset + 2]!;
    const ax = positions[a * 3]! / coordinateScale;
    const ay = positions[a * 3 + 1]! / coordinateScale;
    const az = positions[a * 3 + 2]! / coordinateScale;
    const abx = positions[b * 3]! / coordinateScale - ax;
    const aby = positions[b * 3 + 1]! / coordinateScale - ay;
    const abz = positions[b * 3 + 2]! / coordinateScale - az;
    const acx = positions[c * 3]! / coordinateScale - ax;
    const acy = positions[c * 3 + 1]! / coordinateScale - ay;
    const acz = positions[c * 3 + 2]! / coordinateScale - az;
    const cross = [
      aby * acz - abz * acy,
      abz * acx - abx * acz,
      abx * acy - aby * acx,
    ] as const;
    for (const vertex of [a, b, c]) {
      normals[vertex * 3] += cross[0];
      normals[vertex * 3 + 1] += cross[1];
      normals[vertex * 3 + 2] += cross[2];
    }
  }

  const result = new Float32Array(positions.length);
  for (let offset = 0; offset < normals.length; offset += 3) {
    const x = normals[offset]!;
    const y = normals[offset + 1]!;
    const z = normals[offset + 2]!;
    const length = Math.hypot(x, y, z);
    if (length === 0 || !Number.isFinite(length)) return undefined;
    result[offset] = x / length;
    result[offset + 1] = y / length;
    result[offset + 2] = z / length;
  }
  return result;
}

export function calculateRequiredBounds(
  positions: Float32Array,
): ToolcraftModelBounds {
  const bounds = calculatePositionBounds(positions);
  if (bounds === undefined) {
    throw new Error("Repair produced positions without finite XYZ bounds.");
  }
  return bounds;
}


=== PATH: toolcraft-main\examples\frozen-matter\src\toolcraft\runtime\react\timeline\timeline-panel-layout.ts ===
import type { CSSProperties } from 'react';

export const timelineKeyframeRowHeightPx = 36;
export const timelineTrackStartOffsetPx = 164;
export const timelineTrackEndInsetPx = 0;
export const timelineTrackColumnBorderWidthPx = 1;
export const timelineTrackStartVisualOffsetPx = -timelineTrackColumnBorderWidthPx;
export const timelineExpandedTrackStartOffsetPx =
  timelineTrackStartOffsetPx + timelineTrackStartVisualOffsetPx;
export const timelineRulerLeftInsetPx = timelineTrackStartVisualOffsetPx / 2;
export const timelineRulerRightInsetPx = timelineTrackColumnBorderWidthPx / 2;
export const timelineRowActionColumnWidthPx = 36;
export const timelineExpandedTrackEndOffsetPx =
  timelineTrackEndInsetPx + timelineRowActionColumnWidthPx + timelineTrackColumnBorderWidthPx;
export const timelineKeyframePresenceTransition = {
  duration: 0.14,
  ease: [0.22, 1, 0.36, 1],
} as const;

export function getTimelineCalcPositionStyle(
  ratio: number,
  pixelOffset: number,
): CSSProperties {
  const roundedPixelOffset = Number.parseFloat(pixelOffset.toFixed(3));
  const offsetOperator = roundedPixelOffset < 0 ? '-' : '+';

  return {
    left: `calc(${ratio * 100}% ${offsetOperator} ${Math.abs(roundedPixelOffset)}px)`,
  };
}


=== PATH: toolcraft-main\examples\polar-signals\scripts\toolcraft-motion-reference-roots.mjs ===
import fs from "node:fs/promises";
import path from "node:path";

import {
  resolveToolcraftRootResourcePath,
} from "./toolcraft-source-inventory.mjs";

const REFERENCE_ID = /^motion-reference-v1-[a-f0-9]{64}$/u;
const REFERENCE_STUDIES_RESOURCE_PATH = "src/app/reference-studies";
const TEMPORARY_RESOURCE_PATH = ".toolcraft/tmp";

function fail(message, cause) {
  throw new Error(`Toolcraft motion reference roots failed: ${message}`, { cause });
}

async function requireDirectRoot({ fileSystem, label, requestedRoot, resolvedRoot }) {
  if (typeof requestedRoot !== "string" || !path.isAbsolute(requestedRoot) ||
      requestedRoot !== resolvedRoot) {
    fail(`${label} must be the canonical app-owned directory`);
  }
  const status = await fileSystem.lstat(resolvedRoot);
  if (!status.isDirectory() || status.isSymbolicLink()) {
    fail(`${label} must be a direct directory, not a link`);
  }
  return resolvedRoot;
}

export function resolveToolcraftMotionReferenceRoots(rootDir) {
  return {
    referenceStudiesRoot: resolveToolcraftRootResourcePath(
      REFERENCE_STUDIES_RESOURCE_PATH, rootDir,
    ),
    temporaryRoot: resolveToolcraftRootResourcePath(
      TEMPORARY_RESOURCE_PATH, rootDir,
    ),
  };
}

export function requireToolcraftMotionReferenceStudiesRoot({
  fileSystem = fs,
  referenceStudiesRoot,
  rootDir,
}) {
  return requireDirectRoot({
    fileSystem,
    label: "reference studies root",
    requestedRoot: referenceStudiesRoot,
    resolvedRoot: resolveToolcraftMotionReferenceRoots(rootDir).referenceStudiesRoot,
  });
}

export function requireToolcraftMotionReferenceTemporaryRoot({
  fileSystem = fs,
  rootDir,
  temporaryRoot,
}) {
  return requireDirectRoot({
    fileSystem,
    label: "temporary root",
    requestedRoot: temporaryRoot,
    resolvedRoot: resolveToolcraftMotionReferenceRoots(rootDir).temporaryRoot,
  });
}

export function requireToolcraftMotionReferenceSourceIdentity(sourceIdentity) {
  if (!REFERENCE_ID.test(sourceIdentity ?? "")) {
    fail("source identity must be a canonical motion reference id");
  }
  return sourceIdentity;
}

export function defineToolcraftMotionReferenceTransactionPaths(
  checkedTemporaryRoot,
  sourceIdentity,
) {
  requireToolcraftMotionReferenceSourceIdentity(sourceIdentity);
  return {
    lockDirectory: path.join(checkedTemporaryRoot, `${sourceIdentity}.lock`),
    transactionRoot: path.join(
      checkedTemporaryRoot, `${sourceIdentity}.transaction`,
    ),
  };
}


=== PATH: toolcraft-main\examples\frozen\src\toolcraft\runtime\state\history-patches.ts ===
import type {
  ToolcraftHistoryMode,
  ToolcraftHistoryPatch,
  ToolcraftState,
} from "./types";
import { getToolcraftHistoryPatchSource } from "./history-patch-metadata";

type ToolcraftHistoryOptions = {
  group?: string;
  mode?: ToolcraftHistoryMode;
};

function getNextToolcraftHistoryState(
  state: ToolcraftState,
  patch: ToolcraftHistoryPatch,
  options?: ToolcraftHistoryOptions,
): ToolcraftState["history"] {
  const mode = options?.mode ?? "record";

  if (mode === "skip") {
    return state.history;
  }

  const group = mode === "merge" ? options?.group : undefined;

  if (group) {
    const previousPatch = state.history.undo.at(-1);

    if (
      previousPatch?.group === group &&
      getToolcraftHistoryPatchSource(previousPatch) ===
        getToolcraftHistoryPatchSource(patch)
    ) {
      return {
        redo: [],
        undo: [
          ...state.history.undo.slice(0, -1),
          {
            ...previousPatch,
            after: patch.after,
            label: patch.label,
          },
        ],
      };
    }
  }

  return {
    redo: [],
    undo: [...state.history.undo, group ? { ...patch, group } : patch],
  };
}

function applyValuePatch(
  values: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const nextValues = { ...values };

  for (const [target, value] of Object.entries(patch)) {
    if (target in nextValues) {
      nextValues[target] = value;
    }
  }

  return nextValues;
}

function applyToolcraftHistoryPatch(
  state: ToolcraftState,
  patch: Record<string, unknown>,
): Pick<
  ToolcraftState,
  "canvas" | "layers" | "mediaAssets" | "selectedLayerId" | "timeline" | "values"
> {
  const nextCanvas =
    "canvas.size" in patch
      ? {
          ...state.canvas,
          size: patch["canvas.size"] as ToolcraftState["canvas"]["size"],
        }
      : state.canvas;

  return {
    canvas: nextCanvas,
    layers: "layers" in patch ? (patch.layers as ToolcraftState["layers"]) : state.layers,
    mediaAssets:
      "mediaAssets" in patch
        ? (patch.mediaAssets as ToolcraftState["mediaAssets"])
        : state.mediaAssets,
    selectedLayerId:
      "selectedLayerId" in patch
        ? (patch.selectedLayerId as ToolcraftState["selectedLayerId"])
        : state.selectedLayerId,
    timeline:
      "timeline" in patch ? (patch.timeline as ToolcraftState["timeline"]) : state.timeline,
    values: applyValuePatch(state.values, patch),
  };
}

export function commitToolcraftValuePatch(
  state: ToolcraftState,
  patch: ToolcraftHistoryPatch,
  values: Record<string, unknown>,
  historyOptions?: ToolcraftHistoryOptions,
): ToolcraftState {
  return {
    ...state,
    history: getNextToolcraftHistoryState(state, patch, historyOptions),
    values,
  };
}

export function commitToolcraftStatePatch(
  state: ToolcraftState,
  patch: ToolcraftHistoryPatch,
  historyOptions?: ToolcraftHistoryOptions,
): ToolcraftState {
  const next = applyToolcraftHistoryPatch(state, patch.after);

  return {
    ...state,
    canvas: next.canvas,
    history: getNextToolcraftHistoryState(state, patch, historyOptions),
    layers: next.layers,
    mediaAssets: next.mediaAssets,
    selectedLayerId: next.selectedLayerId,
    timeline: next.timeline,
    values: next.values,
  };
}

export function undoToolcraftHistory(state: ToolcraftState): ToolcraftState {
  const patch = state.history.undo.at(-1);

  if (!patch) {
    return state;
  }

  const next = applyToolcraftHistoryPatch(state, patch.before);

  return {
    ...state,
    canvas: next.canvas,
    history: {
      redo: [...state.history.redo, patch],
      undo: state.history.undo.slice(0, -1),
    },
    layers: next.layers,
    mediaAssets: next.mediaAssets,
    selectedLayerId: next.selectedLayerId,
    timeline: next.timeline,
    values: next.values,
  };
}

export function redoToolcraftHistory(state: ToolcraftState): ToolcraftState {
  const patch = state.history.redo.at(-1);

  if (!patch) {
    return state;
  }

  const next = applyToolcraftHistoryPatch(state, patch.after);

  return {
    ...state,
    canvas: next.canvas,
    history: {
      redo: state.history.redo.slice(0, -1),
      undo: [...state.history.undo, patch],
    },
    layers: next.layers,
    mediaAssets: next.mediaAssets,
    selectedLayerId: next.selectedLayerId,
    timeline: next.timeline,
    values: next.values,
  };
}


=== PATH: toolcraft-main\examples\studio-room\scripts\toolcraft-delivery-receipt.types.test.mts ===
import type {
  ToolcraftDeliveryExecutionResult,
  ToolcraftDeliveryReceipt,
  ToolcraftDeliveryStepEvidence,
} from "./toolcraft-delivery-receipt.mjs";
import {
  createToolcraftDeliveryReceipt,
} from "./toolcraft-delivery-receipt.mjs";
import type {
  FunctionalDeliveryPlan,
  PerformanceIterationPlan,
  ToolcraftDeliveryLifecycleState,
  ToolcraftDeliveryPlan,
  ToolcraftDeliveryPlanningInputs,
} from "./toolcraft-delivery-plan.mjs";
import type {
  ToolcraftFunctionalProofModel,
} from "./toolcraft-functional-proof-model.mjs";

const files = [{ path: "src/app/app-schema.ts", sha256: "a".repeat(64) }];
const lifecycle: ToolcraftDeliveryLifecycleState = {
  consumedPerformanceRequestAuthorityHashes: ["e".repeat(64)],
  performanceEscalationOffered: true,
};
const plan: ToolcraftDeliveryPlan = {
  basis: { kind: "initial" },
  functionalProofModelHash: "f".repeat(64),
  kind: "functional",
  lifecycle,
  manifestHash: "c".repeat(64),
  sourceHash: "a".repeat(64),
  steps: [{ kind: "docs" }],
};
const evidence: readonly ToolcraftDeliveryStepEvidence[] = [
  { kind: "docs" },
];
const functionalProofModel: ToolcraftFunctionalProofModel = {
  acceptance: [{
    acceptanceId: "canvas.focused",
    contractHash: "b".repeat(64),
    domainId: "canvas",
    file: "app-controls.spec.ts",
    testName: "browser: focused acceptance",
  }],
  version: 2,
};
const receipt: ToolcraftDeliveryReceipt = {
  completedAt: "2026-07-24T00:00:00.000Z",
  evidence,
  files,
  functionalProofModel,
  functionalProofModelHash: plan.functionalProofModelHash,
  kind: "delivery-verification",
  manifestHash: plan.manifestHash,
  plan,
  planHash: "d".repeat(64),
  planVersion: 6,
  runner: "protected-delivery",
  sourceHash: plan.sourceHash,
  status: "passed",
  version: 8,
};

const withLegacyMode = { ...receipt, mode: "ordinary" as const };
// @ts-expect-error Current delivery receipts cannot carry a legacy mode.
const invalidMode: ToolcraftDeliveryReceipt = withLegacyMode;
const withBaseline = {
  ...receipt,
  baselineEvidenceHash: "e".repeat(64),
  baselineSourceHash: "f".repeat(64),
};
// @ts-expect-error Current delivery receipts cannot carry baseline linkage.
const invalidBaseline: ToolcraftDeliveryReceipt = withBaseline;
const withOldPlanVersion = { ...receipt, planVersion: 1 as const };
// @ts-expect-error Current delivery receipts require plan version 6.
const invalidPlanVersion: ToolcraftDeliveryReceipt = withOldPlanVersion;
const withOldReceiptVersion = { ...receipt, version: 7 as const };
// @ts-expect-error Current delivery receipts require receipt version 8.
const invalidReceiptVersion: ToolcraftDeliveryReceipt = withOldReceiptVersion;
const { functionalProofModel: _model, ...withoutModel } = receipt;
// @ts-expect-error Current delivery receipts require the canonical proof model.
const invalidReceiptModel: ToolcraftDeliveryReceipt = withoutModel;
declare const executionResult: ToolcraftDeliveryExecutionResult;
// @ts-expect-error Receipt creation requires the immediate functional proof model.
createToolcraftDeliveryReceipt({ plan, result: executionResult });
const { lifecycle: _lifecycle, ...withoutLifecycle } = plan;
// @ts-expect-error Every current delivery plan requires lifecycle metadata.
const invalidPlan: ToolcraftDeliveryPlan = withoutLifecycle;
const invalidFunctional: FunctionalDeliveryPlan = {
  ...plan,
  steps: [{
    // @ts-expect-error Functional plans cannot carry browser-performance proof.
    kind: "browser-performance",
    passIds: ["preview"],
    pathIds: ["path"],
    testNames: ["browser perf: path"],
  }],
};
const invalidIteration: PerformanceIterationPlan = {
  ...plan,
  basis: {
    initialFunctionalProofModelHash: "f".repeat(64),
    initialSourceHash: "a".repeat(64),
    kind: "performance-request",
  },
  kind: "performance-iteration",
  performanceComparison: { kind: "none" },
  requestAuthorityHash: "e".repeat(64),
  // @ts-expect-error Performance iterations require a final browser-performance step.
  steps: [{ kind: "docs" }],
};
const initialPerformanceCandidate = {
  basis: { kind: "initial" as const },
  functionalProofModelHash: "f".repeat(64),
  kind: "performance-iteration" as const,
  lifecycle,
  manifestHash: "c".repeat(64),
  performanceComparison: { kind: "none" as const },
  requestAuthorityHash: "e".repeat(64),
  sourceHash: "a".repeat(64),
  steps: [
    { kind: "build" as const },
    {
      kind: "browser-performance" as const,
      passIds: ["preview"],
      pathIds: ["path"],
      testNames: ["browser perf: path"],
    },
  ] as const,
};
// @ts-expect-error Performance iterations require a performance-request basis.
const invalidInitialIteration: PerformanceIterationPlan =
  initialPerformanceCandidate;
// @ts-expect-error Lifecycle authority history is immutable.
plan.lifecycle.consumedPerformanceRequestAuthorityHashes.push("f".repeat(64));
declare const planningInputs: ToolcraftDeliveryPlanningInputs;
const previousLifecycle: ToolcraftDeliveryLifecycleState =
  planningInputs.previousLifecycle;

void [
  receipt,
  invalidMode,
  invalidBaseline,
  invalidPlanVersion,
  invalidReceiptVersion,
  invalidReceiptModel,
  invalidPlan,
  invalidFunctional,
  invalidIteration,
  invalidInitialIteration,
  previousLifecycle,
  executionResult,
];


=== PATH: toolcraft-main\starter\scripts\toolcraft-contract-manifest.json ===
{
  "version": 1,
  "decisionRules": [
    { "id": "runtime-shell-required", "level": "invariant", "area": "runtime-shell" },
    { "id": "canvas-no-app-ui", "level": "invariant", "area": "canvas" },
    { "id": "canvas-surface-preserved", "level": "invariant", "area": "canvas" },
    { "id": "infinity-canvas-scene-bounds", "level": "invariant", "area": "canvas" },
    { "id": "canvas-handle-placement", "level": "heuristic", "area": "canvas" },
    { "id": "interaction-surface-ownership", "level": "invariant", "area": "controls" },
    { "id": "panel-host-behavior", "level": "invariant", "area": "panels" },
    { "id": "layers-enable-only-when-needed", "level": "heuristic", "area": "layers" },
    { "id": "layers-enabled-behavior", "level": "invariant", "area": "layers" },
    { "id": "timeline-mode-choice", "level": "heuristic", "area": "timeline" },
    { "id": "timeline-enabled-behavior", "level": "invariant", "area": "timeline" },
    { "id": "controls-product-coverage", "level": "invariant", "area": "controls" },
    { "id": "output-export-required", "level": "invariant", "area": "controls" },
    { "id": "controls-section-inventory-required", "level": "invariant", "area": "controls" },
    { "id": "controls-component-layout-invariants", "level": "invariant", "area": "controls" },
    { "id": "controls-layout-heuristics", "level": "heuristic", "area": "controls" },
    { "id": "renderer-technique-inventory", "level": "default", "area": "renderer" },
    { "id": "renderer-gpu-provider", "level": "invariant", "area": "renderer" },
    { "id": "renderer-view-interaction", "level": "invariant", "area": "renderer" },
    { "id": "model-appearance-presentation", "level": "invariant", "area": "renderer" },
    { "id": "reference-clone-source-of-truth", "level": "invariant", "area": "reference-clone" },
    { "id": "video-reference-analysis", "level": "invariant", "area": "reference-analysis" },
    { "id": "acceptance-product-observable", "level": "invariant", "area": "acceptance" },
    { "id": "performance-coverage-levels", "level": "invariant", "area": "performance" },
    { "id": "persistence-policy-explicit", "level": "default", "area": "persistence" },
    { "id": "workflow-required", "level": "invariant", "area": "workflow" }
  ],
  "performanceVerification": {
    "evidenceLevels": [
      "targeted-performance",
      "full-performance"
    ],
    "modes": {
      "functionalInitial": {
        "baseline": "preserve",
        "functionalAcceptance": "full",
        "performance": "none"
      },
      "functionalTargeted": {
        "baseline": "preserve",
        "functionalAcceptance": "exact-ownership-derived",
        "performance": "none"
      },
      "performanceIteration": {
        "baseline": "not-required",
        "intent": "performance-iteration",
        "performance": "exact-targeted-checks"
      },
      "fullCertification": {
        "automaticLaunch": "forbidden",
        "authority": "explicit-user-consent-via-operator-command",
        "performance": "complete-current-matrix",
        "recommendation": "two-compatible-iterations-or-agent-judged-broad-unlocalizable-problem",
        "userCommandKnowledge": "not-required"
      }
    },
    "requestClassification": [
      "high-confidence-performance-iteration",
      "high-confidence-ordinary-product-work",
      "needs-agent-judgment"
    ]
  },
  "builtInControls": [
    { "type": "aspectRatio", "visualComponent": "CanvasAspectRatioControl" },
    { "type": "slider", "visualComponent": "Slider" },
    { "type": "rangeSlider", "visualComponent": "RangeSlider" },
    { "type": "text", "visualComponent": "TextInput" },
    { "type": "rangeInput", "visualComponent": "RangeInput" },
    { "type": "code", "visualComponent": "CodeTextarea" },
    { "type": "select", "visualComponent": "Select" },
    { "type": "segmented", "visualComponent": "Segmented" },
    { "type": "tabs", "visualComponent": "TabsControl" },
    { "type": "switch", "visualComponent": "Switch" },
    { "type": "checkbox", "visualComponent": "Checkbox" },
    { "type": "actions", "visualComponent": "Actions" },
    { "type": "collectionActions", "visualComponent": "CollectionActions" },
    { "type": "sourceCollection", "visualComponent": "ControlsPanelCollectionItems" },
    { "type": "panelActions", "visualComponent": "PanelActions" },
    { "type": "colorOpacity", "visualComponent": "ColorOpacity" },
    { "type": "palette", "visualComponent": "Palette" },
    { "type": "vector", "visualComponent": "Vector" },
    { "type": "orientationGizmo", "visualComponent": "ToolcraftOrientationGizmo" },
    { "type": "color", "visualComponent": "Color" },
    { "type": "gradient", "visualComponent": "Gradient" },
    { "type": "fontPicker", "visualComponent": "FontPicker" },
    { "type": "curves", "visualComponent": "Curves" },
    { "type": "anchorGrid", "visualComponent": "AnchorGrid" },
    { "type": "channelMixer", "visualComponent": "ChannelMixer" },
    { "type": "fileDrop", "visualComponent": "FileDrop" },
    { "type": "imagePicker", "visualComponent": "ImagePicker" },
    { "type": "settingsTransfer", "visualComponent": "SettingsTransfer" }
  ],
  "runtimeSurfaceComponentNames": [
    "ToolcraftApp",
    "ToolcraftRoot",
    "CanvasShell",
    "ControlsPanel",
    "LayersPanel",
    "TimelinePanel",
    "ToolbarPanel"
  ],
  "protectedControlExportNames": [
    "ActionsControl",
    "Actions",
    "AnchorGridControl",
    "AnchorGrid",
    "ChannelMixerControl",
    "ChannelMixer",
    "CheckboxControl",
    "Checkbox",
    "CodeTextareaControl",
    "CodeTextarea",
    "CollectionActionsControl",
    "CollectionActions",
    "ColorControl",
    "Color",
    "ColorOpacityControl",
    "ColorOpacity",
    "ColorValueControl",
    "ColorValue",
    "CurvesControl",
    "Curves",
    "FileDropControl",
    "FileDrop",
    "FontPickerControl",
    "FontPicker",
    "GradientControl",
    "Gradient",
    "ImagePickerControl",
    "ImagePicker",
    "PaletteControl",
    "Palette",
    "PanelActions",
    "RangeInputControl",
    "RangeInput",
    "RangeSliderControl",
    "RangeSlider",
    "SegmentedControl",
    "Segmented",
    "SelectControl",
    "Select",
    "SliderControl",
    "Slider",
    "StaticSelect",
    "StyleGuideColorPicker",
    "SwitchControl",
    "Switch",
    "TabsControl",
    "TextInputControl",
    "TextInput",
    "VectorControl",
    "Vector"
  ]
}


=== PATH: toolcraft-main\starter\src\toolcraft\runtime\model-import\canonical\model-document-validation-provenance.ts ===
import {
  isDenseArray,
  isNonemptyString,
  isRecord,
} from "./model-document-validation-helpers";
import {
  modelDocumentFailure,
  VALID_TOOLCRAFT_MODEL_DOCUMENT,
  type ToolcraftModelDocumentValidationResult,
} from "./model-document-validation-result";
import {
  TOOLCRAFT_MODEL_CANONICALIZATION_OPERATIONS,
  TOOLCRAFT_MODEL_REPAIR_OPERATIONS,
  TOOLCRAFT_MODEL_SOURCE_FORMATS,
} from "./model-document";

const sourceFormats: ReadonlySet<string> = new Set(TOOLCRAFT_MODEL_SOURCE_FORMATS);
const canonicalizationOperations: ReadonlySet<string> = new Set(
  TOOLCRAFT_MODEL_CANONICALIZATION_OPERATIONS,
);
const repairOperations: ReadonlySet<string> = new Set(
  TOOLCRAFT_MODEL_REPAIR_OPERATIONS,
);

function validateOperationArray(
  value: unknown,
  path: string,
  allowed: ReadonlySet<string>,
  codes: {
    duplicate: "duplicate-canonicalization-operation" | "duplicate-repair-operation";
    invalid: "invalid-canonicalization-operation" | "invalid-repair-operation";
  },
): ToolcraftModelDocumentValidationResult {
  if (!isDenseArray(value)) {
    return modelDocumentFailure(
      path === "provenance.operations"
        ? "invalid-canonicalization-operations"
        : "invalid-repair-provenance",
      path,
      `${path} must be a dense array.`,
    );
  }

  const seen = new Set<string>();

  for (let index = 0; index < value.length; index += 1) {
    const operation = value[index];
    const operationPath = `${path}[${index}]`;

    if (typeof operation !== "string" || !allowed.has(operation)) {
      return modelDocumentFailure(
        codes.invalid,
        operationPath,
        `${operationPath} is not a supported operation.`,
      );
    }

    if (seen.has(operation)) {
      return modelDocumentFailure(
        codes.duplicate,
        operationPath,
        `${operationPath} duplicates operation "${operation}".`,
      );
    }

    seen.add(operation);
  }

  return VALID_TOOLCRAFT_MODEL_DOCUMENT;
}

export function validateToolcraftModelProvenance(
  value: unknown,
  documentVersion: 1 | 2,
): ToolcraftModelDocumentValidationResult {
  if (!isRecord(value)) {
    return modelDocumentFailure(
      "invalid-canonicalization-operations",
      "provenance",
      "provenance must be an object.",
    );
  }

  if (!isNonemptyString(value.adapterVersion)) {
    return modelDocumentFailure(
      "invalid-adapter-version",
      "provenance.adapterVersion",
      "provenance.adapterVersion must be a nonempty string.",
    );
  }

  if (value.canonicalSchemaVersion !== documentVersion) {
    return modelDocumentFailure(
      "invalid-canonical-schema-version",
      "provenance.canonicalSchemaVersion",
      "provenance.canonicalSchemaVersion must equal document.version.",
    );
  }

  const operationsResult = validateOperationArray(
    value.operations,
    "provenance.operations",
    canonicalizationOperations,
    {
      duplicate: "duplicate-canonicalization-operation",
      invalid: "invalid-canonicalization-operation",
    },
  );

  if (!operationsResult.ok) {
    return operationsResult;
  }

  if (typeof value.sourceFormat !== "string" || !sourceFormats.has(value.sourceFormat)) {
    return modelDocumentFailure(
      "invalid-source-format",
      "provenance.sourceFormat",
      "provenance.sourceFormat is not supported.",
    );
  }

  if (value.repair === undefined) {
    return VALID_TOOLCRAFT_MODEL_DOCUMENT;
  }

  if (!isRecord(value.repair)) {
    return modelDocumentFailure(
      "invalid-repair-provenance",
      "provenance.repair",
      "provenance.repair must be an object when provided.",
    );
  }

  for (const name of ["algorithmVersion", "planDigest", "recipeId"] as const) {
    if (!isNonemptyString(value.repair[name])) {
      return modelDocumentFailure(
        "invalid-repair-provenance",
        `provenance.repair.${name}`,
        `provenance.repair.${name} must be a nonempty string.`,
      );
    }
  }

  return validateOperationArray(
    value.repair.operations,
    "provenance.repair.operations",
    repairOperations,
    {
      duplicate: "duplicate-repair-operation",
      invalid: "invalid-repair-operation",
    },
  );
}


=== PATH: toolcraft-main\examples\work-with-masks\src\toolcraft\runtime\model-import\formats\gltf-canonical-hierarchy.ts ===
import type { Document, Mesh, Node } from "@gltf-transform/core";

import type { ToolcraftModelImportLimits } from "../../schema/types";
import type { ToolcraftModelNode } from "../canonical/model-document";
import {
  checkedGltfScale,
  checkedGltfTotal,
  gltfDecodeCheckpoint,
  gltfDecodeFailure,
} from "./gltf-decode-safety";

export type GltfCanonicalHierarchyPlan = Readonly<{
  localMatrices: ReadonlyMap<Node, ToolcraftModelNode["localMatrix"]>;
  nodes: Node[];
  nodePrimitiveReferenceCount: number;
  plannedMetadataBytes: number;
  referencedMeshes: ReadonlySet<Mesh>;
  referencedPrimitiveCount: number;
  roots: Node[];
}>;

function reachableNodes(
  document: Document,
  signal: AbortSignal,
): { nodes: Node[]; roots: Node[] } {
  const root = document.getRoot();
  const sourceNodes = root.listNodes();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const roots =
    scene?.listChildren() ??
    sourceNodes.filter((node) => !node.getParentNode());
  const reachable = new Set<Node>();
  const stack = [...roots];
  let visited = 0;
  while (stack.length > 0) {
    gltfDecodeCheckpoint(signal, visited);
    visited += 1;
    const node = stack.pop()!;
    if (reachable.has(node)) continue;
    reachable.add(node);
    for (const child of node.listChildren()) stack.push(child);
  }
  return {
    nodes: sourceNodes.filter((node) => reachable.has(node)),
    roots,
  };
}

function matrixForNode(node: Node): ToolcraftModelNode["localMatrix"] {
  const matrix = Array.from(node.getMatrix());
  if (matrix.length !== 16 || matrix.some((value) => !Number.isFinite(value))) {
    return gltfDecodeFailure(
      "geometry",
      "invalid-node-transform",
      "A glTF node local transform does not produce a finite matrix.",
    );
  }
  return matrix as unknown as ToolcraftModelNode["localMatrix"];
}

export function planGltfCanonicalHierarchy(
  gltf: Document,
  limits: ToolcraftModelImportLimits,
  retainedWorkerBytes: number,
  signal: AbortSignal,
): GltfCanonicalHierarchyPlan {
  if (gltf.getRoot().listNodes().length > limits.maxNodes) {
    return gltfDecodeFailure(
      "resource-limit",
      "max-nodes-exceeded",
      `Canonical hierarchy exceeds maxNodes ${limits.maxNodes}.`,
    );
  }
  const selected = reachableNodes(gltf, signal);
  const referencedMeshes = new Set<Mesh>();
  let childReferenceCount = 0;
  let nodePrimitiveReferenceCount = 0;
  selected.nodes.forEach((node, index) => {
    gltfDecodeCheckpoint(signal, index);
    const mesh = node.getMesh();
    if (mesh) {
      referencedMeshes.add(mesh);
      nodePrimitiveReferenceCount = checkedGltfTotal(
        nodePrimitiveReferenceCount,
        mesh.listPrimitives().length,
        Number.MAX_SAFE_INTEGER,
        "estimated-worker-memory-limit-exceeded",
        "glTF node primitive references",
      );
    }
    childReferenceCount = checkedGltfTotal(
      childReferenceCount,
      node.listChildren().length,
      Number.MAX_SAFE_INTEGER,
      "estimated-worker-memory-limit-exceeded",
      "glTF child references",
    );
  });
  let referencedPrimitiveCount = 0;
  let meshIndex = 0;
  for (const mesh of referencedMeshes) {
    gltfDecodeCheckpoint(signal, meshIndex);
    meshIndex += 1;
    const meshPrimitives = mesh.listPrimitives().length;
    if (referencedPrimitiveCount > limits.maxPrimitives - meshPrimitives) {
      return gltfDecodeFailure(
        "resource-limit",
        "max-primitives-exceeded",
        `Canonical geometry exceeds maxPrimitives ${limits.maxPrimitives}.`,
      );
    }
    referencedPrimitiveCount += meshPrimitives;
  }
  const baseMetadataBytes = checkedGltfTotal(
    checkedGltfTotal(
      1_024,
      checkedGltfScale(
        selected.nodes.length,
        512,
        "estimated-worker-memory-limit-exceeded",
      ),
      limits.maxEstimatedWorkerBytes,
      "estimated-worker-memory-limit-exceeded",
      "glTF canonical metadata",
    ),
    checkedGltfScale(
      referencedPrimitiveCount,
      256,
      "estimated-worker-memory-limit-exceeded",
    ),
    limits.maxEstimatedWorkerBytes,
    "estimated-worker-memory-limit-exceeded",
    "glTF canonical metadata",
  );
  const totalReferenceCount = checkedGltfTotal(
    checkedGltfTotal(
      nodePrimitiveReferenceCount,
      childReferenceCount,
      Number.MAX_SAFE_INTEGER,
      "estimated-worker-memory-limit-exceeded",
      "glTF canonical references",
    ),
    selected.roots.length,
    Number.MAX_SAFE_INTEGER,
    "estimated-worker-memory-limit-exceeded",
    "glTF canonical references",
  );
  const plannedMetadataBytes = checkedGltfTotal(
    baseMetadataBytes,
    checkedGltfScale(
      totalReferenceCount,
      96,
      "estimated-worker-memory-limit-exceeded",
    ),
    limits.maxEstimatedWorkerBytes,
    "estimated-worker-memory-limit-exceeded",
    "glTF canonical metadata",
  );
  checkedGltfTotal(
    retainedWorkerBytes,
    plannedMetadataBytes,
    limits.maxEstimatedWorkerBytes,
    "estimated-worker-memory-limit-exceeded",
    "glTF worker memory",
  );
  const localMatrices = new Map<Node, ToolcraftModelNode["localMatrix"]>();
  selected.nodes.forEach((node, index) => {
    gltfDecodeCheckpoint(signal, index);
    localMatrices.set(node, matrixForNode(node));
  });
  return {
    localMatrices,
    nodes: selected.nodes,
    nodePrimitiveReferenceCount,
    plannedMetadataBytes,
    referencedMeshes,
    referencedPrimitiveCount,
    roots: selected.roots,
  };
}


=== PATH: toolcraft-main\examples\neon-iceberg\scripts\toolcraft-delivery-plan-test-helpers.mjs ===
import {
  EMPTY_TOOLCRAFT_DELIVERY_LIFECYCLE_STATE,
} from "./toolcraft-delivery-lifecycle-state.mjs";
import {
  createToolcraftFunctionalProofModel,
} from "./toolcraft-functional-proof-model.mjs";
import {
  createToolcraftPerformanceRequestAuthorityHash,
} from "./toolcraft-performance-authority-policy.mjs";
import {
  createToolcraftVerificationSourceHash,
} from "./toolcraft-verification-inventory.mjs";

export const hash = (character) => character.repeat(64);
export const pathId =
  "performance-path:%5B%22interactive-discrete%22%2C%22control-change%22%2C%5B%22preview-composite%22%5D%2C%5B%5D%2C%5B%5D%2C%5B%22main%22%5D%2C%5B%5D%5D";
export const performanceTestName = `browser perf: toolcraft path ${pathId}`;
export const allProductTestFiles = [
  "src/features/output.test.tsx",
  "src/features/settings.test.tsx",
];
export const catalog = Object.freeze({
  acceptance: Object.freeze([
    Object.freeze({
      acceptanceId: "output.updates",
      contractHash: hash("b"),
      domainId: "output",
      file: "e2e/app-output.spec.ts",
      testName: "browser: output updates",
    }),
    Object.freeze({
      acceptanceId: "settings.persist",
      contractHash: hash("c"),
      domainId: "settings",
      file: "e2e/app-settings.spec.ts",
      testName: "browser: settings persist",
    }),
  ]),
  performance: Object.freeze([Object.freeze({
    passIds: Object.freeze(["preview-composite"]),
    pathId,
    testName: performanceTestName,
  })]),
  version: 2,
});

export const authoritySource = Object.freeze({
  heading: "Delivery 2 - Slow preview",
  pathIds: Object.freeze([pathId]),
  request: "The preview is still slow.",
  requestEvidence: "The preview is still slow.",
});
export const requestAuthority = Object.freeze({
  hash: createToolcraftPerformanceRequestAuthorityHash(authoritySource),
  ...authoritySource,
});

function inventory(digit) {
  const entries = Object.freeze([Object.freeze({
    path: "src/features/output.tsx",
    sha256: hash(digit),
  })]);
  return Object.freeze({
    entries,
    sourceHash: createToolcraftVerificationSourceHash(entries),
  });
}

export function planningInputs({
  initial = false,
  authority = initial ? null : requestAuthority,
  previousLifecycle = EMPTY_TOOLCRAFT_DELIVERY_LIFECYCLE_STATE,
  previousPerformance = Object.freeze({ kind: "none" }),
} = {}) {
  const currentInventory = inventory("2");
  return {
    allProductTestFiles,
    authority,
    catalog,
    currentFunctionalProofModel:
      createToolcraftFunctionalProofModel({ catalog }),
    currentInventory,
    initialProof: initial
      ? null
      : Object.freeze({
          functionalProofModelHash: hash("d"),
          sourceHash: inventory("1").sourceHash,
        }),
    integrity: {
      manifestHash: hash("a"),
      sourceHash: currentInventory.sourceHash,
    },
    packageManager: "pnpm",
    previousLifecycle,
    previousPerformance,
  };
}

export const initialSteps = Object.freeze([
  Object.freeze({ kind: "docs" }),
  Object.freeze({ kind: "code-health" }),
  Object.freeze({
    acceptanceIds: null,
    files: Object.freeze(allProductTestFiles),
    kind: "product-tests",
  }),
  Object.freeze({ kind: "build" }),
  Object.freeze({
    kind: "browser-functional",
    testNames: Object.freeze([
      "browser: output updates",
      "browser: settings persist",
    ]),
  }),
]);

export const performanceSteps = Object.freeze([
  Object.freeze({ kind: "build" }),
  Object.freeze({
    kind: "browser-performance",
    passIds: Object.freeze(["preview-composite"]),
    pathIds: Object.freeze([pathId]),
    testNames: Object.freeze([performanceTestName]),
  }),
]);


=== PATH: toolcraft-main\examples\neon-globe\e2e\performance-pipeline-retained-evidence.spec.ts ===
import { expect, test } from "@playwright/test";
import { createToolcraftRendererPipelineRuntime } from "@/toolcraft/runtime";

import { createToolcraftPerformancePipelineSnapshot } from "../src/app/test-evidence/browser-performance-contract";
import {
  evaluatePipelineEvidence,
  pipelineEvidence,
  pipelineEvidenceAttachment,
  preparationPipelineAttachments,
  retainedAccessPipelineAttachments,
} from "./performance-pipeline-evidence-test-fixtures";
import {
  fieldDisablePipelinePath,
  pipelineEvidenceRegistration,
  retainedAccessPipelinePath,
} from "./performance-pipeline-evidence-test-contract";

test("retained upstream access permits cache hits only", () => {
  expect(evaluatePipelineEvidence(retainedAccessPipelineAttachments(), [
    retainedAccessPipelinePath.id]).errors).toEqual([]);
  for (const forbidden of [
    { cacheMisses: 2, durationTotal: 2, executions: 2 },
    { activeResources: 2, resourceCreations: 2 },
    { resourceDisposals: 1, activeResources: 0 }, { transfers: 1 },
  ]) {
    const attachments = retainedAccessPipelineAttachments();
    const cold = attachments[0]!;
    const parsed = JSON.parse(String(cold.body)) as {
      after: { passes: Array<Record<string, unknown>> };
    };
    Object.assign(parsed.after.passes.find(({ passId }) => passId === "decode")!, forbidden);
    const result = evaluatePipelineEvidence(
      [{ ...cold, body: JSON.stringify(parsed) }, ...attachments.slice(1)],
      [retainedAccessPipelinePath.id]);
    expect(result.errors).toContainEqual(expect.stringMatching(/retained access.*cache hit only/i));
  }
});

test("registered retained pass retirement is valid only as bounded disposal activity", async () => {
  let now = 0;
  const runtime = createToolcraftRendererPipelineRuntime(pipelineEvidenceRegistration,
    { now: () => ++now });
  const decode = pipelineEvidenceRegistration.getPass("decode");
  const simulate = pipelineEvidenceRegistration.getPass("simulate");
  const composite = pipelineEvidenceRegistration.getPass("composite");
  const attachments = [];
  try {
    for (const phase of ["cold", "warm", "sustained"] as const) {
      await runtime.runPass(decode, { "source.id": "field" }, async ({ getOrCreateResource }) => {
        await getOrCreateResource(["field"], () => ({ id: "field" }), () => undefined);
      });
      await runtime.runPass(simulate, undefined, () => undefined);
      const before = createToolcraftPerformancePipelineSnapshot(runtime.getSnapshot());
      await runtime.runPass(composite, undefined, () => undefined);
      await runtime.invalidatePass(decode).cleanup;
      const after = createToolcraftPerformancePipelineSnapshot(runtime.getSnapshot());
      attachments.push(pipelineEvidenceAttachment(
        pipelineEvidence(phase, before, after, fieldDisablePipelinePath)));
    }
  } finally {
    await runtime.dispose();
  }
  expect(attachments.map(({ body }) => {
    const parsed = JSON.parse(String(body)) as {
      after: { passes: Array<Record<string, number | string>> };
      before: { passes: Array<Record<string, number | string>> };
    };
    const before = parsed.before.passes.find(({ passId }) => passId === "decode")!;
    const after = parsed.after.passes.find(({ passId }) => passId === "decode")!;
    return { activeResources: [before.activeResources, after.activeResources],
      executions: [before.executions, after.executions],
      resourceDisposals: [before.resourceDisposals, after.resourceDisposals] };
  })).toEqual([
    { activeResources: [1, 0], executions: [1, 1], resourceDisposals: [0, 1] },
    { activeResources: [1, 0], executions: [2, 2], resourceDisposals: [1, 2] },
    { activeResources: [1, 0], executions: [3, 3], resourceDisposals: [2, 3] },
  ]);
  expect(evaluatePipelineEvidence(attachments, [fieldDisablePipelinePath.id]).errors).toEqual([]);
});

test("retirement-only invalidation rejects cache, allocation, mutation, and unbounded disposal", () => {
  for (const corrupt of [{ cacheHits: 1 }, { cacheMisses: 2, executions: 2 },
    { transfers: 1 }, { activeResources: 1, resourceDisposals: 1 },
    { activeResources: 0, resourceDisposals: 2 }]) {
    const attachments = preparationPipelineAttachments();
    const parsed = JSON.parse(String(attachments[0]!.body)) as {
      after: { passes: Array<Record<string, unknown>> };
    };
    Object.assign(parsed.after.passes.find(({ passId }) => passId === "decode"), corrupt);
    const result = evaluatePipelineEvidence([
      { ...attachments[0]!, body: JSON.stringify(parsed) }, ...attachments.slice(1),
    ], [fieldDisablePipelinePath.id]);
    expect(result.errors).toContainEqual(
      expect.stringMatching(/retirement-only invalidation requires/iu));
  }
});

test("preparation-only passes may change before baselines but not during measured actions", () => {
  expect(evaluatePipelineEvidence(preparationPipelineAttachments(), [
    fieldDisablePipelinePath.id]).errors).toEqual([]);
  const measuredMutation = evaluatePipelineEvidence(preparationPipelineAttachments(true), [
    fieldDisablePipelinePath.id]);
  expect(measuredMutation.errors).toContainEqual(
    expect.stringMatching(/simulate.*outside canonical path\.invalidates/i));
});


=== PATH: toolcraft-main\examples\polar-signals\src\app\acceptance\export-artifact-coverage.ts ===
import type {
  ResolvedToolcraftAppSchema,
  ToolcraftArtifactExportActionRole,
  ToolcraftProductCapabilityId,
} from "@/toolcraft/runtime";
import { isToolcraftArtifactExportAction } from "@/toolcraft/runtime";

import { getControlActions } from "./actions";
import type {
  ToolcraftComponentAcceptance,
  ToolcraftExportArtifactCoverage,
} from "./types";

export type ToolcraftArtifactCapabilityProof = Readonly<{
  capabilityId: ToolcraftProductCapabilityId;
  proof: Readonly<{
    coverage: ToolcraftExportArtifactCoverage;
    kind: "artifact-export";
    role: ToolcraftArtifactExportActionRole;
  }>;
}>;

export const TOOLCRAFT_ARTIFACT_CAPABILITY_PROOFS_BY_ROLE = Object.freeze({
  "export-image": Object.freeze({
    capabilityId: "artifact.image-export",
    proof: Object.freeze({
      coverage: "all-required-image-export-behavior",
      kind: "artifact-export",
      role: "export-image",
    }),
  }),
  "export-svg": Object.freeze({
    capabilityId: "artifact.svg-export",
    proof: Object.freeze({
      coverage: "all-required-svg-export-behavior",
      kind: "artifact-export",
      role: "export-svg",
    }),
  }),
  "export-video": Object.freeze({
    capabilityId: "artifact.video-export",
    proof: Object.freeze({
      coverage: "all-required-video-export-behavior",
      kind: "artifact-export",
      role: "export-video",
    }),
  }),
} satisfies Record<
  ToolcraftArtifactExportActionRole,
  ToolcraftArtifactCapabilityProof
>);

type ToolcraftExportArtifactProofInput = Readonly<{
  acceptance: readonly ToolcraftComponentAcceptance[];
  capabilityIds: readonly ToolcraftProductCapabilityId[];
  capabilityProofs: readonly ToolcraftArtifactCapabilityProof[];
  schema: ResolvedToolcraftAppSchema;
}>;

function assertExactCapabilityProofInventory(
  proofs: readonly ToolcraftArtifactCapabilityProof[],
): void {
  const canonicalProofs = Object.values(
    TOOLCRAFT_ARTIFACT_CAPABILITY_PROOFS_BY_ROLE,
  );
  const isExact =
    proofs.length === canonicalProofs.length &&
    canonicalProofs.every((expected) =>
      proofs.some(
        (proof) =>
          proof.capabilityId === expected.capabilityId &&
          proof.proof.coverage === expected.proof.coverage &&
          proof.proof.kind === expected.proof.kind &&
          proof.proof.role === expected.proof.role,
      ),
    );
  if (!isExact) {
    throw new Error(
      "Toolcraft capability artifact validation requires exactly one canonical proof for every artifact role.",
    );
  }
}

function getCoverageValues(
  entry: ToolcraftComponentAcceptance,
): readonly ToolcraftExportArtifactCoverage[] {
  if (!entry.exportArtifactCoverage) return [];
  return typeof entry.exportArtifactCoverage === "string"
    ? [entry.exportArtifactCoverage]
    : entry.exportArtifactCoverage;
}

function collectArtifactExportActions(schema: ResolvedToolcraftAppSchema) {
  return (schema.panels.controls?.sections ?? []).flatMap((section) =>
    Object.values(section.controls).flatMap((control) =>
      control.type !== "panelActions" || !control.target
        ? []
        : getControlActions(control)
            .filter(isToolcraftArtifactExportAction)
            .map((action) => ({
              requiredCoverage:
                TOOLCRAFT_ARTIFACT_CAPABILITY_PROOFS_BY_ROLE[action.role].proof
                  .coverage,
              role: action.role,
              target: control.target,
              value: action.value,
            })),
    ),
  );
}

export function getToolcraftExportArtifactActionPlacementErrors(
  schema: ResolvedToolcraftAppSchema,
): string[] {
  return (schema.panels.controls?.sections ?? []).flatMap((section) =>
    Object.values(section.controls).flatMap((control) =>
      control.type === "panelActions"
        ? []
        : getControlActions(control)
            .filter(isToolcraftArtifactExportAction)
            .map(
              (action) =>
                `Typed ${action.role} action "${action.value}" must be declared in sticky panelActions.`,
            ),
    ),
  );
}

export function getToolcraftExportArtifactProofErrors(
  input: ToolcraftExportArtifactProofInput,
): string[] {
  assertExactCapabilityProofInventory(input.capabilityProofs);
  const { acceptance, schema } = input;
  const errors: string[] = [];
  const activeCapabilityIds = new Set(input.capabilityIds);
  const capabilityProofByCoverage = new Map(
    input.capabilityProofs.map(
      (descriptor) => [descriptor.proof.coverage, descriptor] as const,
    ),
  );
  const activeCapabilityProofs = input.capabilityProofs.filter((proof) =>
    input.capabilityIds.includes(proof.capabilityId),
  );
  const allExportActions = collectArtifactExportActions(schema);
  for (const action of allExportActions) {
    const proof = capabilityProofByCoverage.get(action.requiredCoverage);
    if (proof && !activeCapabilityIds.has(proof.capabilityId)) {
      errors.push(
        `Typed ${action.role} action "${action.value}" on "${action.target}" claims ${proof.capabilityId} but that capability is absent.`,
      );
    }
  }
  const exportActions = allExportActions.filter(({ requiredCoverage, role }) =>
    activeCapabilityProofs.some(
      (descriptor) =>
        descriptor.proof.coverage === requiredCoverage &&
        descriptor.proof.role === role,
    ),
  );

  for (const descriptor of activeCapabilityProofs) {
    const { proof } = descriptor;
    const hasAction = exportActions.some(
      (action) =>
        action.requiredCoverage === proof.coverage &&
        action.role === proof.role,
    );
    const hasAcceptanceClaim = acceptance.some((entry) =>
      getCoverageValues(entry).includes(proof.coverage),
    );
    if (!hasAction) {
      errors.push(
        `${descriptor.capabilityId} requires a typed ${proof.role} action.`,
      );
    }
    if (!hasAcceptanceClaim) {
      errors.push(
        `${descriptor.capabilityId} requires exported-bytes acceptance with automated and browser proof.`,
      );
    }
  }

  for (const entry of acceptance) {
    const coverage = getCoverageValues(entry);
    const activeCoverage = coverage.filter((value) => {
      const capabilityId = capabilityProofByCoverage.get(value)?.capabilityId;
      return (
        capabilityId !== undefined && activeCapabilityIds.has(capabilityId)
      );
    });
    for (const value of coverage) {
      const capabilityId = capabilityProofByCoverage.get(value)?.capabilityId;
      if (capabilityId && !activeCapabilityIds.has(capabilityId)) {
        errors.push(
          `Acceptance "${entry.id}" claims ${capabilityId} proof but that capability is absent.`,
        );
      }
    }
    if (activeCoverage.length === 0) continue;
    if (entry.evidence !== "exported-bytes") {
      errors.push(
        `Acceptance "${entry.id}" declares exportArtifactCoverage but evidence is not "exported-bytes".`,
      );
    }
    if (!entry.automated || !entry.browser) {
      errors.push(
        `Acceptance "${entry.id}" exportArtifactCoverage requires automated and browser proof.`,
      );
    }
    for (const value of activeCoverage) {
      const hasMatchingAction = exportActions.some(
        (action) =>
          action.target === entry.target &&
          action.requiredCoverage === value &&
          (entry.actionCoverage ?? []).includes(action.value),
      );
      const descriptor = capabilityProofByCoverage.get(value);
      const capabilityHasNoAction =
        descriptor &&
        !exportActions.some(
          (action) =>
            action.requiredCoverage === descriptor.proof.coverage &&
            action.role === descriptor.proof.role,
        );
      if (!hasMatchingAction && !capabilityHasNoAction) {
        errors.push(
          `Acceptance "${entry.id}" declares ${value} without a matching typed export action in target/actionCoverage.`,
        );
      }
    }
  }

  for (const action of exportActions) {
    const capabilityProof = capabilityProofByCoverage.get(
      action.requiredCoverage,
    );
    if (
      capabilityProof &&
      !acceptance.some((entry) =>
        getCoverageValues(entry).includes(capabilityProof.proof.coverage),
      )
    ) {
      continue;
    }
    const hasCoverage = acceptance.some(
      (entry) =>
        entry.target === action.target &&
        entry.evidence === "exported-bytes" &&
        entry.automated &&
        entry.browser &&
        (entry.actionCoverage ?? []).includes(action.value) &&
        getCoverageValues(entry).includes(action.requiredCoverage),
    );
    if (!hasCoverage) {
      errors.push(
        `Typed ${action.role} action "${action.value}" on "${action.target}" requires ${action.requiredCoverage} acceptance coverage.`,
      );
    }
  }

  return errors;
}


=== PATH: toolcraft-main\examples\neon-iceberg\scripts\toolcraft-checkpoint-capability-invariants.test.mjs ===
import assert from "node:assert/strict";
import test from "node:test";

import { withDeliveryArchitectureFixture } from "./toolcraft-delivery-architecture-test-helpers.mjs";

test("shadowed import names cannot create forwarding facades", async () => {
  await withDeliveryArchitectureFixture(
    {
      "scripts/implementation.mjs":
        "export function execute(value) { return value; }\n",
      "scripts/run-delivery-verification.mjs":
        'import "./shadowed.mjs";\n',
      "scripts/shadowed.mjs": [
        'import { execute } from "./implementation.mjs";',
        "export function run(execute) {",
        "  return execute(execute);",
        "}",
      ].join("\n"),
    },
    (report) => {
      assert.deepEqual(report.facadeViolations, []);
    },
    {
      behaviorModules: ["shadowed.mjs"],
    },
  );
});

test("aliased import bindings remain forwarding facades", async () => {
  await withDeliveryArchitectureFixture(
    {
      "scripts/aliased.mjs": [
        'import { execute as importedExecute } from "./implementation.mjs";',
        "export function run(value) {",
        "  return importedExecute(value);",
        "}",
      ].join("\n"),
      "scripts/implementation.mjs":
        "export function execute(value) { return value; }\n",
      "scripts/run-delivery-verification.mjs":
        'import "./aliased.mjs";\n',
    },
    (report) => {
      assert.deepEqual(report.facadeViolations, [
        "scripts/aliased.mjs",
      ]);
    },
    {
      behaviorModules: ["aliased.mjs"],
    },
  );
});

test("parameter and local shadows cannot create node fs call targets", async () => {
  await withDeliveryArchitectureFixture(
    {
      "scripts/local-shadow.mjs": [
        'import fs from "node:fs/promises";',
        'import { getToolcraftCheckpointBundlePath } from "./toolcraft-checkpoint-paths.mjs";',
        "export async function persist(rootDir) {",
        "  const fs = { writeFile: async () => true };",
        "  return fs.writeFile(getToolcraftCheckpointBundlePath(rootDir));",
        "}",
      ].join("\n"),
      "scripts/parameter-shadow.mjs": [
        'import fs from "node:fs/promises";',
        'import { getToolcraftCheckpointBundlePath } from "./toolcraft-checkpoint-paths.mjs";',
        "export async function persist(fs, rootDir) {",
        '  return fs.writeFile(getToolcraftCheckpointBundlePath(rootDir), "value");',
        "}",
      ].join("\n"),
      "scripts/run-delivery-verification.mjs": [
        'import "./local-shadow.mjs";',
        'import "./parameter-shadow.mjs";',
      ].join("\n"),
      "scripts/toolcraft-checkpoint-paths.mjs":
        "export function getToolcraftCheckpointBundlePath(rootDir) { return rootDir; }\n",
    },
    (report) => {
      assert.deepEqual(report.checkpointOwnershipViolations, []);
    },
  );
});

test("checkpoint path callers inherit exact imported writer capability", async () => {
  await withDeliveryArchitectureFixture(
    {
      "scripts/generic-writer.mjs": [
        'import fs from "node:fs/promises";',
        "export async function persistTarget(filePath, contents) {",
        "  return fs.writeFile(filePath, contents);",
        "}",
      ].join("\n"),
      "scripts/run-delivery-verification.mjs":
        'import "./toolcraft-checkpoint-caller.mjs";\n',
      "scripts/toolcraft-checkpoint-caller.mjs": [
        'import { persistTarget as persist } from "./generic-writer.mjs";',
        'import { getToolcraftCheckpointBundlePath } from "./toolcraft-checkpoint-paths.mjs";',
        "export async function persistCheckpoint(rootDir, contents) {",
        "  return persist(getToolcraftCheckpointBundlePath(rootDir), contents);",
        "}",
      ].join("\n"),
      "scripts/toolcraft-checkpoint-paths.mjs":
        "export function getToolcraftCheckpointBundlePath(rootDir) { return rootDir; }\n",
    },
    (report) => {
      assert.deepEqual(report.checkpointOwnershipViolations, [
        {
          importerRepoPath:
            "scripts/toolcraft-checkpoint-caller.mjs",
          operation: "writeFile",
          ownerRepoPath:
            "scripts/toolcraft-checkpoint-durable-fs.mjs",
        },
      ]);
    },
  );
});

test("checkpoint writer capability propagates through imported wrappers", async () => {
  await withDeliveryArchitectureFixture(
    {
      "scripts/generic-writer.mjs": [
        'import { writeFile } from "node:fs/promises";',
        "export async function persistTarget(filePath, contents) {",
        "  return writeFile(filePath, contents);",
        "}",
      ].join("\n"),
      "scripts/generic-writer-wrapper.mjs": [
        'import { persistTarget as inner } from "./generic-writer.mjs";',
        "export async function persistWrapped(...args) {",
        "  return inner(...args);",
        "}",
      ].join("\n"),
      "scripts/run-delivery-verification.mjs":
        'import "./toolcraft-checkpoint-caller.mjs";\n',
      "scripts/toolcraft-checkpoint-caller.mjs": [
        'import { persistWrapped as persist } from "./generic-writer-wrapper.mjs";',
        'import { getToolcraftCheckpointBundlePath } from "./toolcraft-checkpoint-paths.mjs";',
        "export async function persistCheckpoint(rootDir, contents) {",
        "  return persist(getToolcraftCheckpointBundlePath(rootDir), contents);",
        "}",
      ].join("\n"),
      "scripts/toolcraft-checkpoint-paths.mjs":
        "export function getToolcraftCheckpointBundlePath(rootDir) { return rootDir; }\n",
    },
    (report) => {
      assert.deepEqual(report.checkpointOwnershipViolations, [
        {
          importerRepoPath:
            "scripts/toolcraft-checkpoint-caller.mjs",
          operation: "writeFile",
          ownerRepoPath:
            "scripts/toolcraft-checkpoint-durable-fs.mjs",
        },
      ]);
    },
  );
});

for (const [label, helperDeclaration] of [
  [
    "function declarations",
    "function writeTarget(filePath, contents) { return fs.writeFile(filePath, contents); }",
  ],
  [
    "const arrow helpers",
    "const writeTarget = (filePath, contents) => fs.writeFile(filePath, contents);",
  ],
  [
    "const function helpers",
    "const writeTarget = function (filePath, contents) { return fs.writeFile(filePath, contents); };",
  ],
]) {
  test(`checkpoint writer capability propagates through private ${label}`, async () => {
    await withDeliveryArchitectureFixture(
      {
        "scripts/generic-writer.mjs": [
          'import fs from "node:fs/promises";',
          helperDeclaration,
          "export function persistTarget(filePath, contents) {",
          "  return writeTarget(filePath, contents);",
          "}",
        ].join("\n"),
        "scripts/run-delivery-verification.mjs":
          'import "./toolcraft-checkpoint-caller.mjs";\n',
        "scripts/toolcraft-checkpoint-caller.mjs": [
          'import { persistTarget as persist } from "./generic-writer.mjs";',
          'import { getToolcraftCheckpointBundlePath } from "./toolcraft-checkpoint-paths.mjs";',
          "export async function persistCheckpoint(rootDir, contents) {",
          "  return persist(getToolcraftCheckpointBundlePath(rootDir), contents);",
          "}",
        ].join("\n"),
        "scripts/toolcraft-checkpoint-paths.mjs":
          "export function getToolcraftCheckpointBundlePath(rootDir) { return rootDir; }\n",
      },
      (report) => {
        assert.deepEqual(report.checkpointOwnershipViolations, [
          {
            importerRepoPath:
              "scripts/toolcraft-checkpoint-caller.mjs",
            operation: "writeFile",
            ownerRepoPath:
              "scripts/toolcraft-checkpoint-durable-fs.mjs",
          },
        ]);
      },
    );
  });
}

test("unused private writers do not taint unrelated exported readers", async () => {
  await withDeliveryArchitectureFixture(
    {
      "scripts/generic-io.mjs": [
        'import fs from "node:fs/promises";',
        "function writeTarget(filePath, contents) {",
        "  return fs.writeFile(filePath, contents);",
        "}",
        "export async function readTarget(filePath) {",
        "  function writeTarget() { return fs.readFile(filePath); }",
        "  return writeTarget();",
        "}",
      ].join("\n"),
      "scripts/run-delivery-verification.mjs":
        'import "./toolcraft-checkpoint-reader.mjs";\n',
      "scripts/toolcraft-checkpoint-paths.mjs":
        "export function getToolcraftCheckpointBundlePath(rootDir) { return rootDir; }\n",
      "scripts/toolcraft-checkpoint-reader.mjs": [
        'import { readTarget as read } from "./generic-io.mjs";',
        'import { getToolcraftCheckpointBundlePath } from "./toolcraft-checkpoint-paths.mjs";',
        "export async function readCheckpoint(rootDir) {",
        "  return read(getToolcraftCheckpointBundlePath(rootDir));",
        "}",
      ].join("\n"),
    },
    (report) => {
      assert.deepEqual(report.checkpointOwnershipViolations, []);
    },
  );
});

test("local recursive call cycles without writes terminate cleanly", async () => {
  await withDeliveryArchitectureFixture(
    {
      "scripts/generic-reader.mjs": [
        "function readA(filePath) { return readB(filePath); }",
        "function readB(filePath) { return readA(filePath); }",
        "export function readTarget(filePath) { return readA(filePath); }",
      ].join("\n"),
      "scripts/run-delivery-verification.mjs":
        'import "./toolcraft-checkpoint-reader.mjs";\n',
      "scripts/toolcraft-checkpoint-paths.mjs":
        "export function getToolcraftCheckpointBundlePath(rootDir) { return rootDir; }\n",
      "scripts/toolcraft-checkpoint-reader.mjs": [
        'import { readTarget as read } from "./generic-reader.mjs";',
        'import { getToolcraftCheckpointBundlePath } from "./toolcraft-checkpoint-paths.mjs";',
        "export function readCheckpoint(rootDir) {",
        "  return read(getToolcraftCheckpointBundlePath(rootDir));",
        "}",
      ].join("\n"),
    },
    (report) => {
      assert.deepEqual(report.checkpointOwnershipViolations, []);
    },
  );
});

test("checkpoint writer capability propagation terminates across wrapper cycles", async () => {
  await withDeliveryArchitectureFixture(
    {
      "scripts/generic-writer-a.mjs": [
        'import { persistB } from "./generic-writer-b.mjs";',
        "export async function persistA(...args) {",
        "  return persistB(...args);",
        "}",
      ].join("\n"),
      "scripts/generic-writer-b.mjs": [
        'import fs from "node:fs/promises";',
        'import { persistA } from "./generic-writer-a.mjs";',
        "export async function persistB(filePath, contents) {",
        "  if (contents) return fs.writeFile(filePath, contents);",
        "  return persistA(filePath, contents);",
        "}",
      ].join("\n"),
      "scripts/run-delivery-verification.mjs":
        'import "./toolcraft-checkpoint-caller.mjs";\n',
      "scripts/toolcraft-checkpoint-caller.mjs": [
        'import { persistA as persist } from "./generic-writer-a.mjs";',
        'import { getToolcraftCheckpointBundlePath } from "./toolcraft-checkpoint-paths.mjs";',
        "export async function persistCheckpoint(rootDir, contents) {",
        "  return persist(getToolcraftCheckpointBundlePath(rootDir), contents);",
        "}",
      ].join("\n"),
      "scripts/toolcraft-checkpoint-paths.mjs":
        "export function getToolcraftCheckpointBundlePath(rootDir) { return rootDir; }\n",
    },
    (report) => {
      assert.deepEqual(report.checkpointOwnershipViolations, [
        {
          importerRepoPath:
            "scripts/toolcraft-checkpoint-caller.mjs",
          operation: "writeFile",
          ownerRepoPath:
            "scripts/toolcraft-checkpoint-durable-fs.mjs",
        },
      ]);
    },
  );
});

test("checkpoint readers do not inherit a sibling writer export", async () => {
  await withDeliveryArchitectureFixture(
    {
      "scripts/generic-io.mjs": [
        'import fs from "node:fs/promises";',
        "export async function readTarget(filePath) {",
        "  return fs.readFile(filePath);",
        "}",
        "export async function writeTarget(filePath, contents) {",
        "  return fs.writeFile(filePath, contents);",
        "}",
      ].join("\n"),
      "scripts/run-delivery-verification.mjs":
        'import "./toolcraft-checkpoint-reader.mjs";\n',
      "scripts/toolcraft-checkpoint-paths.mjs":
        "export function getToolcraftCheckpointBundlePath(rootDir) { return rootDir; }\n",
      "scripts/toolcraft-checkpoint-reader.mjs": [
        'import { readTarget as read } from "./generic-io.mjs";',
        'import { getToolcraftCheckpointBundlePath } from "./toolcraft-checkpoint-paths.mjs";',
        "export async function readCheckpoint(rootDir) {",
        "  return read(getToolcraftCheckpointBundlePath(rootDir));",
        "}",
      ].join("\n"),
    },
    (report) => {
      assert.deepEqual(report.checkpointOwnershipViolations, []);
    },
  );
});

test("dynamic imports cannot access protected checkpoint writer modules", async () => {
  await withDeliveryArchitectureFixture(
    {
      "scripts/run-delivery-verification.mjs":
        'import "./toolcraft-checkpoint-bypass.mjs";\n',
      "scripts/toolcraft-checkpoint-bundle.mjs":
        "export async function writeToolcraftCheckpointBundle() {}\n",
      "scripts/toolcraft-checkpoint-bypass.mjs": [
        "export async function bypass(...args) {",
        '  const bundle = await import("./toolcraft-checkpoint-bundle.mjs");',
        "  return bundle.writeToolcraftCheckpointBundle(...args);",
        "}",
      ].join("\n"),
    },
    (report) => {
      assert.deepEqual(report.checkpointOwnershipViolations, [
        {
          importerRepoPath:
            "scripts/toolcraft-checkpoint-bypass.mjs",
          operation:
            "dynamic-import:toolcraft-checkpoint-bundle.mjs",
          ownerRepoPath:
            "scripts/toolcraft-checkpoint-bundle.mjs",
        },
      ]);
    },
  );
});

test("dynamic imports of unrelated modules remain allowed", async () => {
  await withDeliveryArchitectureFixture(
    {
      "scripts/generic-reader.mjs":
        "export async function read() { return true; }\n",
      "scripts/run-delivery-verification.mjs":
        'import "./unrelated.mjs";\n',
      "scripts/unrelated.mjs": [
        "export async function load() {",
        '  const reader = await import("./generic-reader.mjs");',
        "  return reader.read();",
        "}",
      ].join("\n"),
    },
    (report) => {
      assert.deepEqual(report.checkpointOwnershipViolations, []);
    },
  );
});


=== PATH: toolcraft-main\examples\work-with-masks\src\toolcraft\runtime\state\reducer.ts ===
import { reduceToolcraftCanvasCommand } from "./canvas-reducer";
import { reduceToolcraftControlsCommand } from "./controls-reducer";
import {
  redoToolcraftHistory,
  undoToolcraftHistory,
} from "./history-patches";
import { reduceToolcraftLayersCommand } from "./layers-reducer";
import { reduceToolcraftMediaCommand } from "./media-reducer";
import { reduceToolcraftPanelsCommand } from "./panels-reducer";
import { reduceToolcraftTimelineCommand } from "./timeline-reducer";
import type {
  ToolcraftCommand,
  ToolcraftState,
} from "./types";

export function toolcraftReducer(
  state: ToolcraftState,
  command: ToolcraftCommand,
): ToolcraftState {
  switch (command.type) {
    case "controls.apply":
    case "controls.reset":
    case "controls.resetTargets":
    case "controls.setValue":
      return reduceToolcraftControlsCommand(state, command);

    case "layers.add":
    case "layers.delete":
    case "layers.moveToGroup":
    case "layers.rename":
    case "layers.reorder":
    case "layers.select":
    case "layers.toggleCollapsed":
    case "layers.toggleVisibility":
      return reduceToolcraftLayersCommand(state, command);

    case "canvas.center":
    case "canvas.applySettings":
    case "canvas.panBy":
    case "canvas.setOffset":
    case "canvas.setSize":
    case "canvas.setViewport":
    case "canvas.zoomIn":
    case "canvas.zoomOut":
    case "canvas.zoomReset":
      return reduceToolcraftCanvasCommand(state, command);

    case "panels.resetOffset":
    case "panels.setHidden":
    case "panels.setOffset":
    case "panels.setSectionCollapsed":
    case "panels.update":
      return reduceToolcraftPanelsCommand(state, command);

    case "media.delete":
    case "media.commitCanonicalImportAllocation":
    case "media.commitModelRepair":
    case "media.hydrateDefaultModel":
    case "media.hydrateModel":
    case "media.import":
    case "media.importBatch":
    case "media.reorder":
    case "media.setModelRepairError":
    case "media.setBinaryResourceState":
    case "media.transform":
      return reduceToolcraftMediaCommand(state, command);

    case "timeline.changeKeyframeEasing":
    case "timeline.deleteControlKeyframes":
    case "timeline.deleteKeyframe":
    case "timeline.moveKeyframe":
    case "timeline.selectKeyframe":
    case "timeline.setCurrentTime":
    case "timeline.setDuration":
    case "timeline.setExpanded":
    case "timeline.setPlaying":
    case "timeline.toggleControlKeyframes":
    case "timeline.toggleExpanded":
    case "timeline.toggleLoop":
    case "timeline.togglePlayback":
    case "timeline.upsertControlKeyframe":
      return reduceToolcraftTimelineCommand(state, command);

    case "history.undo":
      return undoToolcraftHistory(state);

    case "history.redo":
      return redoToolcraftHistory(state);
  }
}


=== PATH: toolcraft-main\examples\work-with-masks\src\toolcraft\ui\components\controls\font-picker\index.ts ===
"use client";

export {
  FontPickerControl,
  FontPickerControl as FontPicker,
} from "./font-picker-control";
export type {
  FontPickerControlProps,
} from "./font-picker-control";
export type {
  FontPickerInputValue,
  FontPickerLetterSpacingPreset,
  FontPickerLineHeightPreset,
  FontPickerTextCasePreset,
  FontPickerValue,
} from "./font-picker-value";
export {
  getDefaultFontPickerFontId,
  getFontPickerCatalog,
  getFontPickerFontById,
  resolveFontPickerFontId,
} from "./font-catalog";
export type {
  FontPickerFontCatalogEntry,
  FontPickerFontCategory,
  FontPickerFontFilterValue,
} from "./font-catalog";


=== PATH: toolcraft-main\examples\studio-room\e2e\browser-proof-surface-action.ts ===
import { expect, type Page } from "@playwright/test";

export type ToolcraftBrowserActionSurface = "canvas" | "panel";

export type ToolcraftBrowserSurfaceActionOptions = Readonly<{
  position?: Readonly<{ x: number; y: number }>;
  selector: string;
  surface: ToolcraftBrowserActionSurface;
}>;

export function normalizeToolcraftSurfaceActionOptions(
  options: ToolcraftBrowserSurfaceActionOptions,
): ToolcraftBrowserSurfaceActionOptions {
  if (!options.selector.trim()) {
    throw new Error("A surface action requires a non-empty selector.");
  }
  if (options.surface !== "canvas" && options.surface !== "panel") {
    throw new Error("A surface action requires canvas or panel ownership.");
  }
  if (
    options.position &&
    (!Number.isFinite(options.position.x) ||
      !Number.isFinite(options.position.y) ||
      options.position.x < 0 ||
      options.position.y < 0)
  ) {
    throw new Error(
      "A surface action position requires finite nonnegative coordinates.",
    );
  }
  return options;
}

async function getToolcraftActionSurface(
  page: Page,
  options: ToolcraftBrowserSurfaceActionOptions,
): Promise<ToolcraftBrowserActionSurface | null> {
  return page.locator(options.selector).evaluate((element) => {
    if (element.closest('[data-slot="toolcraft-runtime-canvas"]')) {
      return "canvas";
    }
    if (
      element.closest(
        "[data-toolcraft-controls-panel-shell], [data-toolcraft-layers-panel]",
      )
    ) {
      return "panel";
    }
    return null;
  });
}

export function createToolcraftSurfaceActionRunner(
  options: ToolcraftBrowserSurfaceActionOptions,
): (page: Page) => Promise<void> {
  return async (page) => {
    const locator = page.locator(options.selector);
    await expect(
      locator,
      `Surface action locator "${options.selector}" must resolve exactly once.`,
    ).toHaveCount(1);
    await expect(locator).toBeVisible();
    expect(
      await getToolcraftActionSurface(page, options),
      `Surface action locator "${options.selector}" must live inside the declared ${options.surface} runtime surface.`,
    ).toBe(options.surface);

    if (options.position) {
      const bounds = await locator.boundingBox();
      expect(bounds).not.toBeNull();
      expect(options.position.x).toBeLessThanOrEqual(bounds!.width);
      expect(options.position.y).toBeLessThanOrEqual(bounds!.height);
    }

    await locator.click(
      options.position ? { position: options.position } : undefined,
    );
  };
}


=== PATH: toolcraft-main\examples\neon-iceberg\scripts\toolcraft-motion-reference-lock-recovery.test.mjs ===
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  publishToolcraftMotionReferenceStudies,
} from "./toolcraft-motion-reference-publication.mjs";
import {
  createToolcraftMotionPublicationEvidenceGroup,
} from "./toolcraft-motion-reference-publication.fixtures.mjs";

const group = createToolcraftMotionPublicationEvidenceGroup();
const sourceIdentity = group.referenceId;

async function exists(target) {
  return fs.stat(target).then(() => true, (error) => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
}

async function fixture(context) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "motion-lock-recovery-"));
  context.after(() => fs.rm(root, { force: true, recursive: true }));
  const temporaryRoot = path.join(root, ".toolcraft", "tmp");
  const lockDirectory = path.join(temporaryRoot, `${sourceIdentity}.lock`);
  const finalRoot = path.join(root, "src", "app", "reference-studies");
  const finalDirectory = path.join(finalRoot, group.evidences[0].studyId);
  const stagingRoot = path.join(
    temporaryRoot, "work", `${sourceIdentity}.staging`,
  );
  const stagingDirectory = path.join(
    stagingRoot, path.basename(finalDirectory),
  );
  await fs.mkdir(finalRoot, { recursive: true });
  await fs.mkdir(temporaryRoot, { recursive: true });
  await fs.mkdir(stagingDirectory, { recursive: true });
  await fs.writeFile(path.join(stagingDirectory, "version"), "new");
  return { finalDirectory, lockDirectory, root, stagingDirectory, stagingRoot };
}

function owner(pid, leaseExpiresAt, token) {
  return { leaseExpiresAt, pid, sourceIdentity, token };
}

async function ownerDirectory(directory, value) {
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, "owner.json"),
    `${JSON.stringify(value)}\n`);
}

function settings(value, overrides = {}) {
  return {
    discoverPreviousGroup: async () => ({
      obsoleteStudyIds: [],
    }),
    lockLeaseMilliseconds: 500,
    lockDirectory: value.lockDirectory,
    now: () => 1_000,
    pid: 555,
    sourceIdentity,
    tokenFactory: () => "restarted",
    publicationGroup: {
      evidences: group.evidences,
      referenceStudiesRoot: path.dirname(value.finalDirectory),
      rootDir: value.root,
      stagingRoot: value.stagingRoot,
    },
    ...overrides,
  };
}

async function publish(value, overrides) {
  return publishToolcraftMotionReferenceStudies([{
    finalDirectory: value.finalDirectory,
    stagingDirectory: value.stagingDirectory,
  }], settings(value, overrides));
}

test("a reused PID has no ownership authority after its lease expires", async (context) => {
  const value = await fixture(context);
  await ownerDirectory(value.lockDirectory, owner(555, 999, "old"));
  await publish(value);
  assert.equal(await fs.readFile(path.join(value.finalDirectory, "version"), "utf8"),
    "new");
  assert.equal(await exists(value.lockDirectory), false);
});

test("the next invocation recovers every persisted stale-reclaim mutation",
  async (context) => {
    const states = [
      "legacy-nested-claim",
      "claim-temp-written",
      "claim-linked",
      "claim-temp-removed",
      "stale-renamed",
      "fresh-prepare-created",
      "fresh-owner-written",
      "fresh-promoted",
      "stale-cleaned",
    ];
    for (const state of states) await context.test(state, async (subtest) => {
      const value = await fixture(subtest);
      const old = owner(91, 500, "old");
      const crashed = owner(444, 750, "crashed");
      const stale = `${value.lockDirectory}.stale-crashed`;
      const prepare = `${value.lockDirectory}.prepare-crashed`;
      const claimTempName = ".reclaim-crashed.json";
      const createClaimState = async (directory, { linked, temporary }) => {
        if (temporary) await fs.writeFile(path.join(directory, claimTempName),
          `${JSON.stringify(crashed)}\n`);
        if (linked) await fs.writeFile(path.join(directory, "reclaim.json"),
          `${JSON.stringify(crashed)}\n`);
      };
      if (["legacy-nested-claim", "claim-temp-written", "claim-linked",
        "claim-temp-removed"].includes(state)) {
        await ownerDirectory(value.lockDirectory, old);
        if (state === "legacy-nested-claim") {
          await fs.mkdir(path.join(value.lockDirectory, "reclaim"));
        } else {
          await createClaimState(value.lockDirectory, {
            linked: state !== "claim-temp-written",
            temporary: state !== "claim-temp-removed",
          });
        }
      } else if (!["stale-cleaned"].includes(state)) {
        await ownerDirectory(stale, old);
        await createClaimState(stale, { linked: true, temporary: false });
      }
      if (state === "fresh-prepare-created") await fs.mkdir(prepare);
      if (state === "fresh-owner-written") await ownerDirectory(prepare, crashed);
      if (["fresh-promoted", "stale-cleaned"].includes(state)) {
        await ownerDirectory(value.lockDirectory, crashed);
      }
      await publish(value);
      assert.equal(await fs.readFile(path.join(value.finalDirectory, "version"), "utf8"),
        "new");
      assert.equal(await exists(value.lockDirectory), false);
      assert.deepEqual((await fs.readdir(value.root)).filter((entry) =>
        entry.startsWith(`${path.basename(value.lockDirectory)}.`)), []);
    });
  });


=== PATH: toolcraft-main\examples\neon-iceberg\src\app\acceptance\capability-proofs\spatial-view.ts ===
import type { ToolcraftCapabilityProofRecipe } from "./types";

export const spatialViewCapabilityProof = Object.freeze({
  capabilityId: "spatial.view",
  ownerId: "spatial-view",
  proof: Object.freeze({ kind: "spatial-view" }),
} satisfies ToolcraftCapabilityProofRecipe);


=== PATH: toolcraft-main\examples\work-with-masks\scripts\toolcraft-delivery-functional-initial.test.mjs ===
import assert from "node:assert/strict";
import test from "node:test";

import {
  executeToolcraftDeliveryLifecycleCore,
} from "./toolcraft-delivery-lifecycle.mjs";
import {
  EMPTY_TOOLCRAFT_DELIVERY_LIFECYCLE_STATE,
} from "./toolcraft-delivery-lifecycle-state.mjs";
import {
  createToolcraftFunctionalProofModel,
} from "./toolcraft-functional-proof-model.mjs";
import {
  createToolcraftDeliveryPlan,
} from "./toolcraft-delivery-plan.mjs";
import {
  createToolcraftDeliveryReceipt,
} from "./toolcraft-delivery-receipt.mjs";
import {
  createToolcraftVerificationSourceHash,
} from "./toolcraft-verification-inventory.mjs";

const hash = (character) => character.repeat(64);
const catalog = Object.freeze({
  acceptance: Object.freeze([Object.freeze({
    acceptanceId: "output.updates",
    contractHash: hash("b"),
    domainId: "output",
    file: "e2e/app-controls.spec.ts",
    testName: "browser: output updates",
  })]),
  performance: Object.freeze([]),
  version: 2,
});

const functionalProofModel = createToolcraftFunctionalProofModel({
  catalog,
});

function inventory(contents = "1") {
  const entries = Object.freeze([
    Object.freeze({
      path: "src/app/schema.test.ts",
      sha256: hash(contents),
    }),
  ]);
  return Object.freeze({
    entries,
    sourceHash: createToolcraftVerificationSourceHash(entries),
  });
}

function initialInputs(currentInventory) {
  return Object.freeze({
    allProductTestFiles: Object.freeze([
      "src/app/schema.test.ts",
    ]),
    authority: null,
    catalog,
    currentFunctionalProofModel: functionalProofModel,
    currentInventory,
    initialProof: null,
    integrity: Object.freeze({
      manifestHash: hash("a"),
      sourceHash: currentInventory.sourceHash,
    }),
    packageManager: "pnpm",
    previousLifecycle: EMPTY_TOOLCRAFT_DELIVERY_LIFECYCLE_STATE,
    previousPerformance: Object.freeze({ kind: "none" }),
  });
}

function exactInitialResult(plan, finalInventory) {
  return Object.freeze({
    evidence: Object.freeze(plan.steps.map((step) => {
      if (step.kind === "product-tests") {
        return Object.freeze({ files: step.files, kind: step.kind });
      }
      if (step.kind === "browser-functional") {
        return Object.freeze({
          kind: step.kind,
          testNames: step.testNames,
        });
      }
      return Object.freeze({ kind: step.kind });
    })),
    finalInventory,
    planExecutionAuthority: Object.freeze(Object.create(null)),
  });
}

function dependencies({
  currentInventory,
  executePlan,
  onCommit = () => {},
}) {
  return Object.freeze({
    collectInventory: async () => currentInventory,
    collectFunctionalContext: async () =>
      Object.freeze({ catalog, currentFunctionalProofModel: functionalProofModel }),
    commit: async (value) => onCommit(value),
    createPlan: createToolcraftDeliveryPlan,
    createReceipt: createToolcraftDeliveryReceipt,
    evaluateIntegrity: async () =>
      initialInputs(currentInventory).integrity,
    executePlan,
    formatEscalationRecommendation: () => "",
    getEscalationRecommendation: () => null,
    loadPlanningInputs: async () => initialInputs(currentInventory),
    readDeliveryAnchor: async () => ({ missing: true }),
    readPerformanceAuthority: async () => null,
  });
}

test("first delivery creates one complete functional receipt", async () => {
  const currentInventory = inventory();
  let committed;
  let executedPlan;
  const receipt = await executeToolcraftDeliveryLifecycleCore({
    dependencies: dependencies({
      currentInventory,
      executePlan: async ({ plan }) => {
        executedPlan = plan;
        return exactInitialResult(plan, currentInventory);
      },
      onCommit: (value) => { committed = value; },
    }),
    projectDir: "/tmp/toolcraft-functional-initial",
  });

  assert.equal(receipt.version, 8);
  assert.equal(receipt.plan.kind, "functional");
  assert.deepEqual(receipt.plan.basis, { kind: "initial" });
  assert.deepEqual(
    executedPlan.steps.map(({ kind }) => kind),
    [
      "docs",
      "code-health",
      "product-tests",
      "build",
      "browser-functional",
    ],
  );
  assert.deepEqual(
    executedPlan.steps.find(({ kind }) => kind === "product-tests").files,
    ["src/app/schema.test.ts"],
  );
  assert.equal(
    executedPlan.steps.filter(({ kind }) =>
      kind.startsWith("browser-")).length,
    1,
  );
  assert.deepEqual(receipt.evidence.at(-1).testNames, [
    "browser: output updates",
  ]);
  assert.equal(Object.hasOwn(receipt, "performanceBaseline"), false);
  assert.equal(committed.receipt, receipt);
  assert.equal(committed.result.finalInventory, currentInventory);
});

test("executor failure writes no initial functional receipt", async () => {
  const currentInventory = inventory();
  let commits = 0;
  await assert.rejects(
    executeToolcraftDeliveryLifecycleCore({
      dependencies: dependencies({
        currentInventory,
        executePlan: async () => {
          throw new Error("combined browser proof failed");
        },
        onCommit: () => { commits += 1; },
      }),
      projectDir: "/tmp/toolcraft-functional-initial-failure",
    }),
    /combined browser proof failed/iu,
  );
  assert.equal(commits, 0);
});

test("final inventory mutation cannot create an initial functional receipt", async () => {
  const currentInventory = inventory();
  let commits = 0;
  await assert.rejects(
    executeToolcraftDeliveryLifecycleCore({
      dependencies: dependencies({
        currentInventory,
        executePlan: async ({ plan }) =>
          exactInitialResult(plan, inventory("2")),
        onCommit: () => { commits += 1; },
      }),
      projectDir: "/tmp/toolcraft-functional-initial-mutation",
    }),
    /final inventory.*source|execution evidence/iu,
  );
  assert.equal(commits, 0);
});


=== PATH: toolcraft-main\examples\studio-room\src\toolcraft\runtime\model-import\worker\model-import-worker-runtime.ts ===
import type { ToolcraftModelFormat } from "../../schema/types";
import type { ToolcraftSourceAssetFeedback } from "../../source-assets/source-asset-types";
import {
  decodeToolcraftModelDocument,
  encodeToolcraftModelDocument,
} from "../canonical/model-document-codec";
import { digestToolcraftModelDocument } from "../canonical/model-document-digest";
import { snapshotToolcraftModelAppearanceResources } from "../canonical/model-appearance-resource";
import {
  createToolcraftModelFormatAdapterRegistry,
  selectToolcraftModelFormatAdapter,
  type ToolcraftModelFormatAdapterRegistry,
} from "../formats/model-format-adapter";
import {
  TOOLCRAFT_PRODUCTION_GEOMETRY_DECODER_VERSIONS,
  TOOLCRAFT_PRODUCTION_MODEL_FORMAT_ADAPTER_REGISTRY,
} from "../formats/production-model-format-worker-registry";
import type {
  ToolcraftModelAppearanceResource,
  ToolcraftModelDiagnostic,
  ToolcraftModelFormatAdapter,
} from "../model-import-types";
import { normalizeToolcraftModelImportLimits } from "../model-import-limits";
import { TOOLCRAFT_MODEL_IMPORT_LIMIT_NAMES } from "../model-import-limit-values";
import { extractToolcraftModelPackageZip } from "../model-package-zip";
import { digestModelSourceTransfer } from "../model-source-digest";
import { applyToolcraftModelRepair } from "../topology/apply-model-repair";
import {
  decodeToolcraftModelRepairPlanEnvelope,
  encodeToolcraftModelRepairPlanEnvelope,
} from "../topology/model-repair-plan-codec";
import { getToolcraftModelRepairPlanEnvelopeByteLimit } from "../topology/model-repair-plan-envelope";
import {
  analyzeToolcraftModel,
  type ToolcraftModelAnalysis,
} from "../topology/model-topology-analysis";
import { digestToolcraftTopologyDocument } from "../topology/model-topology-digest";
import {
  createToolcraftBoundedWorkerCache,
  createToolcraftWorkerCacheCoordinator,
} from "./bounded-worker-cache";
import {
  estimateToolcraftModelWorkerAnalysisBytes,
  estimateToolcraftModelWorkerDiagnosticsBytes,
  snapshotToolcraftModelWorkerAnalysis,
  snapshotToolcraftModelWorkerAnalysisSummary,
  snapshotToolcraftModelWorkerDecodeDiagnostics,
  snapshotToolcraftModelWorkerDiagnosticStream,
  sumToolcraftModelWorkerEstimatedBytes,
} from "./model-import-worker-diagnostics";
import {
  createToolcraftModelAnalysisCacheKey,
  createToolcraftModelDecodeCacheKey,
  createToolcraftModelRepairCacheKey,
  TOOLCRAFT_MODEL_WORKER_FEEDBACK_MAX_LENGTH,
  type ToolcraftModelImportWorkerPayload,
  type ToolcraftModelPackageExtractWorkerPayload,
  type ToolcraftModelRepairWorkerPayload,
  type ToolcraftModelWorkerRequest,
  type ToolcraftModelWorkerResponse,
} from "./model-import-worker-protocol";
import {
  createToolcraftModelWorkerDraftReceiptDigest,
  createToolcraftModelWorkerReceiptDigest,
  digestToolcraftModelWorkerBytes,
} from "./model-import-worker-receipt";

const DEFAULT_CACHE_MAX_AGGREGATE_BYTES = 64 * 1024 * 1024;
const DEFAULT_CACHE_MAX_ENTRIES = 4;
const PROTECTED_CACHE_MAX_AGGREGATE_BYTES = 64 * 1024 * 1024;
const PROTECTED_CACHE_MAX_ENTRIES = 16;

type EncodedDocumentCacheEntry = Readonly<{
  appearanceResources: readonly ToolcraftModelAppearanceResource[];
  bytes: Uint8Array;
  diagnostics?: readonly ToolcraftModelDiagnostic[];
  digest: string;
}>;

type RepairedDocumentCacheEntry = Readonly<{
  analysis: ToolcraftModelAnalysis;
  bytes: Uint8Array;
  digest: string;
}>;

type ActiveJob = {
  cancelled: boolean;
  cancellationPublished: boolean;
  controller: AbortController;
  generation: number;
  jobId: string;
};

type WorkerResponseBody = ToolcraftModelWorkerResponse extends infer Response
  ? Response extends ToolcraftModelWorkerResponse
    ? Omit<Response, "generation" | "jobId">
    : never
  : never;

export type ToolcraftModelWorkerRuntime = Readonly<{
  clearCaches: () => void;
  dispose: () => void;
  handleMessage: (request: ToolcraftModelWorkerRequest) => Promise<void>;
  inspectCacheSizes: () => Readonly<{
    analysis: number;
    decode: number;
    maxAggregateBytes: number;
    repair: number;
    retainedBytes: number;
  }>;
}>;

export type CreateToolcraftModelWorkerRuntimeOptions = Readonly<{
  adapters: readonly ToolcraftModelFormatAdapter[];
  analyze?: typeof analyzeToolcraftModel;
  cacheLimits?: Readonly<{
    maxAggregateBytes: number;
    maxEntriesPerStage: number;
  }>;
  geometryDecoderVersions?: Partial<Record<ToolcraftModelFormat, string>>;
  post: (
    response: ToolcraftModelWorkerResponse,
    transfer?: readonly Transferable[],
  ) => void;
  repair?: typeof applyToolcraftModelRepair;
}>;

const feedbackCategories = new Set<ToolcraftSourceAssetFeedback["category"]>([
  "bundle",
  "format",
  "geometry",
  "repair",
  "resource-limit",
  "resource-unavailable",
  "topology",
]);
function copyBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

function analysisSize(analysis: ToolcraftModelAnalysis): number {
  return estimateToolcraftModelWorkerAnalysisBytes(analysis);
}

function encodedEntrySize(entry: EncodedDocumentCacheEntry): number {
  return sumToolcraftModelWorkerEstimatedBytes(
    entry.bytes.byteLength,
    ...entry.appearanceResources.map((resource) => resource.bytes.byteLength),
    entry.diagnostics === undefined
      ? 0
      : estimateToolcraftModelWorkerDiagnosticsBytes(entry.diagnostics),
    entry.digest.length * 2,
  );
}

function copyAppearanceResources(
  resources: readonly ToolcraftModelAppearanceResource[],
): readonly ToolcraftModelAppearanceResource[] {
  return Object.freeze(resources.map((resource) => Object.freeze({
    ...resource,
    bytes: resource.bytes.slice(0),
  })));
}

function repairedEntrySize(entry: RepairedDocumentCacheEntry): number {
  return sumToolcraftModelWorkerEstimatedBytes(
    entry.bytes.byteLength,
    entry.digest.length * 2,
    analysisSize(entry.analysis),
  );
}

function analysisUsesLimits(
  analysis: ToolcraftModelAnalysis,
  limits: ToolcraftModelImportWorkerPayload["limits"],
): boolean {
  return TOOLCRAFT_MODEL_IMPORT_LIMIT_NAMES.every(
    (name) => analysis.limits[name] === limits[name],
  );
}

function bounded(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : value.slice(0, maxLength);
}

function typedFeedback(error: unknown): ToolcraftSourceAssetFeedback | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const candidate = error as Partial<ToolcraftSourceAssetFeedback>;
  if (
    typeof candidate.category !== "string" ||
    !feedbackCategories.has(candidate.category as ToolcraftSourceAssetFeedback["category"]) ||
    typeof candidate.code !== "string" ||
    candidate.code.length === 0 ||
    typeof candidate.message !== "string" ||
    candidate.message.length === 0
  ) {
    return undefined;
  }
  return Object.freeze({
    category: candidate.category as ToolcraftSourceAssetFeedback["category"],
    code: bounded(candidate.code, 80),
    message: bounded(candidate.message, TOOLCRAFT_MODEL_WORKER_FEEDBACK_MAX_LENGTH),
  });
}

function genericFeedback(
  phase: "analyzing" | "decoding" | "extracting" | "repairing",
): ToolcraftSourceAssetFeedback {
  if (phase === "repairing") {
    return Object.freeze({
      category: "repair",
      code: "model-repair-failed",
      message: "The model repair could not be completed safely.",
    });
  }
  if (phase === "analyzing") {
    return Object.freeze({
      category: "topology",
      code: "model-analysis-failed",
      message: "The model topology could not be analyzed safely.",
    });
  }
  if (phase === "extracting") {
    return Object.freeze({
      category: "bundle",
      code: "model-package-extraction-failed",
      message: "The model archive could not be extracted safely.",
    });
  }
  return Object.freeze({
    category: "format",
    code: "model-decode-failed",
    message: "The model geometry could not be decoded safely.",
  });
}

function preflightTransferredSource(payload: ToolcraftModelImportWorkerPayload): void {
  const files = payload.bundle.sourceFiles;
  if (!Array.isArray(files) || files.length === 0 || files.length > payload.limits.maxBundleFiles) {
    throw Object.assign(new Error("The model source bundle exceeds its file limit."), {
      category: "resource-limit",
      code: "bundle-file-limit-exceeded",
    });
  }
  let total = 0;
  for (const file of files) {
    if (!(file.bytes instanceof ArrayBuffer)) {
      throw Object.assign(new Error("A transferred model source buffer is invalid."), {
        category: "resource-unavailable",
        code: "source-file-buffer-invalid",
      });
    }
    if (total > payload.limits.maxSourceBytes - file.bytes.byteLength) {
      throw Object.assign(new Error("The model source bundle exceeds its byte limit."), {
        category: "resource-limit",
        code: "source-byte-limit-exceeded",
      });
    }
    total += file.bytes.byteLength;
  }
}

function snapshotWorkerLimits(value: unknown): ToolcraftModelImportWorkerPayload["limits"] {
  try {
    if (
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value) ||
      Reflect.ownKeys(value).length !== TOOLCRAFT_MODEL_IMPORT_LIMIT_NAMES.length ||
      !TOOLCRAFT_MODEL_IMPORT_LIMIT_NAMES.every((name) =>
        Object.prototype.hasOwnProperty.call(value, name)
      )
    ) {
      throw new Error("Model worker import limits must be complete.");
    }
    return Object.freeze(normalizeToolcraftModelImportLimits(
      value as Partial<ToolcraftModelImportWorkerPayload["limits"]> | undefined,
    ));
  } catch {
    throw Object.assign(new Error("The model worker received invalid import limits."), {
      category: "resource-limit",
      code: "invalid-model-import-limits",
    });
  }
}

function resolveWorkerCacheLimits(
  value: CreateToolcraftModelWorkerRuntimeOptions["cacheLimits"],
): Readonly<{ maxAggregateBytes: number; maxEntries: number }> {
  const maxAggregateBytes = value?.maxAggregateBytes ??
    DEFAULT_CACHE_MAX_AGGREGATE_BYTES;
  const maxEntries = value?.maxEntriesPerStage ?? DEFAULT_CACHE_MAX_ENTRIES;
  if (
    !Number.isSafeInteger(maxAggregateBytes) ||
    maxAggregateBytes <= 0 ||
    maxAggregateBytes > PROTECTED_CACHE_MAX_AGGREGATE_BYTES ||
    !Number.isSafeInteger(maxEntries) ||
    maxEntries <= 0 ||
    maxEntries > PROTECTED_CACHE_MAX_ENTRIES
  ) {
    throw new Error("Toolcraft model worker cache limits exceed protected bounds.");
  }
  return Object.freeze({ maxAggregateBytes, maxEntries });
}

export function createToolcraftModelWorkerRuntime(
  options: CreateToolcraftModelWorkerRuntimeOptions,
): ToolcraftModelWorkerRuntime {
  const registry: ToolcraftModelFormatAdapterRegistry =
    createToolcraftModelFormatAdapterRegistry(options.adapters);
  const analyze = options.analyze ?? analyzeToolcraftModel;
  const repair = options.repair ?? applyToolcraftModelRepair;
  const { maxAggregateBytes, maxEntries } = resolveWorkerCacheLimits(
    options.cacheLimits,
  );
  const cacheCoordinator = createToolcraftWorkerCacheCoordinator({
    maxAggregateBytes,
  });
  const decodeCache = createToolcraftBoundedWorkerCache<EncodedDocumentCacheEntry>({
    coordinator: cacheCoordinator,
    maxEntries,
    sizeOf: encodedEntrySize,
  });
  const analysisCache = createToolcraftBoundedWorkerCache<ToolcraftModelAnalysis>({
    coordinator: cacheCoordinator,
    maxEntries,
    sizeOf: analysisSize,
  });
  const repairCache = createToolcraftBoundedWorkerCache<RepairedDocumentCacheEntry>({
    coordinator: cacheCoordinator,
    maxEntries,
    sizeOf: repairedEntrySize,
  });
  let activeJob: ActiveJob | undefined;
  let disposed = false;

  const postFor = (
    job: Pick<ActiveJob, "generation" | "jobId">,
    response: WorkerResponseBody,
    transfer?: readonly Transferable[],
  ): void => {
    options.post({ ...response, generation: job.generation, jobId: job.jobId } as ToolcraftModelWorkerResponse, transfer);
  };

  const cancelled = (job: ActiveJob): boolean =>
    disposed || job.cancelled || activeJob !== job;

  const publishCancelled = (job: ActiveJob): void => {
    if (job.cancellationPublished) return;
    job.cancellationPublished = true;
    postFor(job, { kind: "cancelled" });
  };

  const publishProgress = (() => {
    const values = new WeakMap<ActiveJob, Map<string, number>>();
    return (
      job: ActiveJob,
      phase: "analyzing" | "decoding" | "extracting" | "repairing",
      progress: number,
    ): void => {
      if (cancelled(job)) return;
      const phaseValues = values.get(job) ?? new Map<string, number>();
      values.set(job, phaseValues);
      const visibleProgress = Math.min(Math.max(progress, 0), 0.999);
      const previous = phaseValues.get(phase) ?? -1;
      if (visibleProgress <= previous) return;
      phaseValues.set(phase, visibleProgress);
      postFor(job, { kind: "progress", phase, progress: visibleProgress });
    };
  })();

  const decodeAndAnalyze = async (
    job: ActiveJob,
    payload: ToolcraftModelImportWorkerPayload,
  ): Promise<void> => {
    let phase: "analyzing" | "decoding" = "decoding";
    try {
      const normalizedPayload = Object.freeze({
        ...payload,
        limits: snapshotWorkerLimits(payload.limits),
      });
      preflightTransferredSource(normalizedPayload);
      const verifiedSourceTransferDigest = digestModelSourceTransfer(
        normalizedPayload.bundle,
      );
      const adapter = selectToolcraftModelFormatAdapter(registry, `.${payload.format}`);
      if (!adapter || adapter.adapterVersion !== payload.adapterVersion) {
        throw Object.assign(new Error("The requested model adapter version is unavailable."), {
          category: "format",
          code: "model-adapter-version-unavailable",
        });
      }
      const expectedDecoder = options.geometryDecoderVersions?.[payload.format];
      if (expectedDecoder !== undefined && expectedDecoder !== payload.geometryDecoderVersion) {
        throw Object.assign(new Error("The requested geometry decoder version is unavailable."), {
          category: "format",
          code: "geometry-decoder-version-unavailable",
        });
      }

      publishProgress(job, "decoding", 0.05);
      const decodeKey = createToolcraftModelDecodeCacheKey({
        adapterVersion: payload.adapterVersion,
        format: payload.format,
        geometryDecoderVersion: payload.geometryDecoderVersion,
        verifiedSourceTransferDigest,
      });
      let decoded = decodeCache.get(decodeKey);
      if (!decoded) {
        const result = await adapter.decode({
          bundle: normalizedPayload.bundle,
          limits: normalizedPayload.limits,
          signal: job.controller.signal,
        });
        if (cancelled(job)) return;
        const bytes = encodeToolcraftModelDocument(result.document, normalizedPayload.limits);
        const appearanceResources = snapshotToolcraftModelAppearanceResources(
          result.document,
          result.appearanceResources,
          normalizedPayload.limits,
        );
        decoded = Object.freeze({
          appearanceResources,
          bytes: copyBytes(bytes),
          diagnostics: snapshotToolcraftModelWorkerDecodeDiagnostics(
            result.diagnostics,
          ),
          digest: digestToolcraftModelDocument(result.document, normalizedPayload.limits),
        });
        decodeCache.set(decodeKey, decoded);
      }
      const document = decodeToolcraftModelDocument(decoded.bytes, normalizedPayload.limits);
      publishProgress(job, "decoding", 0.9);
      if (cancelled(job)) return;

      const draftBytes = copyBytes(decoded.bytes);
      const draftAppearanceResources = copyAppearanceResources(
        decoded.appearanceResources,
      );
      const draftWithoutReceipt = Object.freeze({
        appearanceResources: draftAppearanceResources,
        canonicalDocument: draftBytes.buffer,
        canonicalDocumentDigest: decoded.digest,
      });
      postFor(job, {
        draft: {
          ...draftWithoutReceipt,
          receiptDigest: createToolcraftModelWorkerDraftReceiptDigest({
            draft: draftWithoutReceipt,
            generation: job.generation,
            jobId: job.jobId,
          }),
        },
        kind: "draft",
      }, [
        draftBytes.buffer,
        ...draftAppearanceResources.map(({ bytes }) => bytes),
      ]);
      if (cancelled(job)) return;

      phase = "analyzing";
      publishProgress(job, "analyzing", 0.05);
      const analysisKey = createToolcraftModelAnalysisCacheKey({
        canonicalDocumentDigest: decoded.digest,
        topologyProfile: payload.topologyProfile,
      });
      let analysis = analysisCache.get(analysisKey);
      if (!analysis || !analysisUsesLimits(analysis, normalizedPayload.limits)) {
        analysis = snapshotToolcraftModelWorkerAnalysis(
          analyze(document, payload.topologyProfile, normalizedPayload.limits),
        );
        analysisCache.set(analysisKey, analysis);
      }
      if (cancelled(job)) return;
      publishProgress(job, "analyzing", 0.9);
      const diagnosticSnapshot = snapshotToolcraftModelWorkerDiagnosticStream(
        decoded.diagnostics ?? [],
        analysis.diagnostics,
      );
      for (const diagnostic of diagnosticSnapshot) {
        if (cancelled(job)) return;
        postFor(job, { diagnostic, kind: "diagnostic" });
      }

      const resultBytes = copyBytes(decoded.bytes);
      const resultAppearanceResources = copyAppearanceResources(
        decoded.appearanceResources,
      );
      const analysisSummary = snapshotToolcraftModelWorkerAnalysisSummary(analysis);
      const plan = analysis.repairPlan;
      const envelopeBytes = plan === undefined
        ? undefined
        : encodeToolcraftModelRepairPlanEnvelope(plan, {
            maxByteLength: getToolcraftModelRepairPlanEnvelopeByteLimit(
              normalizedPayload.limits,
            ),
          });
      const repairPlanEnvelope = plan === undefined || envelopeBytes === undefined
        ? undefined
        : Object.freeze({
            bytes: envelopeBytes.buffer,
            envelopeDigest: digestToolcraftModelWorkerBytes(envelopeBytes),
            planDigest: plan.planDigest,
            version: 1 as const,
          });
      const resultWithoutReceipt = Object.freeze({
        analysis: analysisSummary,
        appearanceResources: resultAppearanceResources,
        canonicalDocument: resultBytes.buffer,
        canonicalDocumentDigest: decoded.digest,
        operation: "decode-and-analyze" as const,
        ...(repairPlanEnvelope === undefined ? {} : { repairPlanEnvelope }),
      });
      postFor(job, {
        kind: "result",
        result: {
          ...resultWithoutReceipt,
          receiptDigest: createToolcraftModelWorkerReceiptDigest({
            generation: job.generation,
            jobId: job.jobId,
            result: resultWithoutReceipt,
          }),
        },
      }, [
        resultBytes.buffer,
        ...resultAppearanceResources.map(({ bytes }) => bytes),
        ...(repairPlanEnvelope === undefined ? [] : [repairPlanEnvelope.bytes]),
      ]);
    } catch (error) {
      if (cancelled(job)) return;
      postFor(job, { feedback: typedFeedback(error) ?? genericFeedback(phase), kind: "error" });
    }
  };

  const repairDocument = async (
    job: ActiveJob,
    payload: ToolcraftModelRepairWorkerPayload,
  ): Promise<void> => {
    try {
      const limits = snapshotWorkerLimits(payload.limits);
      publishProgress(job, "repairing", 0.05);
      const envelope = payload.repairPlanEnvelope;
      if (envelope.version !== 1 || !(envelope.bytes instanceof ArrayBuffer) ||
          envelope.bytes.byteLength === 0 ||
          envelope.bytes.byteLength > getToolcraftModelRepairPlanEnvelopeByteLimit(limits)) {
        throw Object.assign(new Error("The repair-plan envelope is malformed."), {
          category: "repair",
          code: "repair-plan-envelope-invalid",
        });
      }
      if (digestToolcraftModelWorkerBytes(envelope.bytes) !== envelope.envelopeDigest) {
        throw Object.assign(new Error("The repair-plan envelope digest does not match."), {
          category: "repair",
          code: "repair-plan-envelope-digest-mismatch",
        });
      }
      const document = decodeToolcraftModelDocument(
        new Uint8Array(payload.canonicalDocument),
        limits,
      );
      if (digestToolcraftModelDocument(document, limits) !== payload.canonicalDocumentDigest) {
        throw Object.assign(new Error("The canonical document digest does not match its bytes."), {
          category: "repair",
          code: "repair-document-digest-mismatch",
        });
      }
      const plan = decodeToolcraftModelRepairPlanEnvelope(envelope.bytes, {
        expectedPlanDigest: envelope.planDigest,
        expectedSourceDocumentDigest: digestToolcraftTopologyDocument(document),
        limits,
        maxByteLength: getToolcraftModelRepairPlanEnvelopeByteLimit(limits),
      });
      const repairKey = createToolcraftModelRepairCacheKey({
        canonicalDocumentDigest: payload.canonicalDocumentDigest,
        repairPlanDigest: plan.planDigest,
      });
      let repaired = repairCache.get(repairKey);
      if (!repaired) {
        const repairedDocument = repair(document, plan);
        if (cancelled(job)) return;
        const bytes = encodeToolcraftModelDocument(repairedDocument, limits);
        repaired = Object.freeze({
          analysis: snapshotToolcraftModelWorkerAnalysis(
            analyze(repairedDocument, plan.profile, limits),
          ),
          bytes: copyBytes(bytes),
          digest: digestToolcraftModelDocument(repairedDocument, limits),
        });
        repairCache.set(repairKey, repaired);
      } else {
        const cachedDocument = decodeToolcraftModelDocument(repaired.bytes, limits);
        if (digestToolcraftModelDocument(cachedDocument, limits) !== repaired.digest) {
          throw Object.assign(new Error("The cached repair result failed verification."), {
            category: "repair",
            code: "repair-cache-verification-failed",
          });
        }
        if (!analysisUsesLimits(repaired.analysis, limits)) {
          repaired = Object.freeze({
            ...repaired,
            analysis: snapshotToolcraftModelWorkerAnalysis(
              analyze(cachedDocument, plan.profile, limits),
            ),
          });
          repairCache.set(repairKey, repaired);
        }
      }
      if (cancelled(job)) return;
      publishProgress(job, "repairing", 0.9);
      const diagnosticSnapshot = snapshotToolcraftModelWorkerDiagnosticStream(
        [],
        repaired.analysis.diagnostics,
      );
      for (const diagnostic of diagnosticSnapshot) {
        if (cancelled(job)) return;
        postFor(job, { diagnostic, kind: "diagnostic" });
      }
      const resultBytes = copyBytes(repaired.bytes);
      const resultWithoutReceipt = Object.freeze({
        analysis: snapshotToolcraftModelWorkerAnalysisSummary(repaired.analysis),
        canonicalDocument: resultBytes.buffer,
        canonicalDocumentDigest: repaired.digest,
        operation: "repair" as const,
        repairPlanDigest: plan.planDigest,
      });
      postFor(job, {
        kind: "result",
        result: {
          ...resultWithoutReceipt,
          receiptDigest: createToolcraftModelWorkerReceiptDigest({
            generation: job.generation,
            jobId: job.jobId,
            repairPlanEnvelope: {
              byteLength: envelope.bytes.byteLength,
              envelopeDigest: envelope.envelopeDigest,
              planDigest: envelope.planDigest,
              version: envelope.version,
            },
            result: resultWithoutReceipt,
          }),
        },
      }, [resultBytes.buffer]);
    } catch (error) {
      if (cancelled(job)) return;
      postFor(job, { feedback: typedFeedback(error) ?? genericFeedback("repairing"), kind: "error" });
    }
  };

  const extractModelPackage = (
    job: ActiveJob,
    payload: ToolcraftModelPackageExtractWorkerPayload,
  ): void => {
    try {
      const limits = snapshotWorkerLimits(payload.limits);
      if (
        !(payload.archive instanceof ArrayBuffer) ||
        payload.archive.byteLength === 0 ||
        payload.archive.byteLength > limits.maxSourceBytes
      ) {
        throw Object.assign(
          new Error("The transferred model archive exceeds its source byte limit."),
          {
            category: "resource-limit",
            code: "archive-source-byte-limit-exceeded",
          },
        );
      }
      if (digestToolcraftModelWorkerBytes(payload.archive) !== payload.archiveDigest) {
        throw Object.assign(new Error("The model archive digest does not match."), {
          category: "bundle",
          code: "archive-digest-mismatch",
        });
      }
      const entries = extractToolcraftModelPackageZip(
        new Uint8Array(payload.archive),
        {
          limits,
          onProgress: (progress) => publishProgress(job, "extracting", progress),
          signal: job.controller.signal,
        },
      );
      if (cancelled(job)) return;
      const resultWithoutReceipt = Object.freeze({
        archiveDigest: payload.archiveDigest,
        entries,
        operation: "extract-model-package" as const,
      });
      postFor(job, {
        kind: "package-result",
        result: {
          ...resultWithoutReceipt,
          receiptDigest: createToolcraftModelWorkerReceiptDigest({
            generation: job.generation,
            jobId: job.jobId,
            result: resultWithoutReceipt,
          }),
        },
      }, entries.map(({ bytes }) => bytes));
    } catch (error) {
      if (cancelled(job)) return;
      postFor(job, {
        feedback: typedFeedback(error) ?? genericFeedback("extracting"),
        kind: "error",
      });
    }
  };

  const handleMessage = async (request: ToolcraftModelWorkerRequest): Promise<void> => {
    if (disposed) return;
    if (request.kind === "cancel") {
      if (
        activeJob &&
        activeJob.generation === request.generation &&
        activeJob.jobId === request.jobId
      ) {
        activeJob.cancelled = true;
        activeJob.controller.abort(new DOMException("Model worker job cancelled.", "AbortError"));
        publishCancelled(activeJob);
      } else {
        options.post({
          generation: request.generation,
          jobId: request.jobId,
          kind: "cancelled",
        });
      }
      return;
    }
    if (activeJob) {
      options.post({
        feedback: {
          category: "resource-unavailable",
          code: "model-worker-busy",
          message: "The model worker is already processing another job.",
        },
        generation: request.generation,
        jobId: request.jobId,
        kind: "error",
      });
      return;
    }

    const job: ActiveJob = {
      cancelled: false,
      cancellationPublished: false,
      controller: new AbortController(),
      generation: request.generation,
      jobId: request.jobId,
    };
    activeJob = job;
    try {
      if (request.kind === "decode-and-analyze") {
        await decodeAndAnalyze(job, request.payload);
      } else if (request.kind === "repair") {
        await repairDocument(job, request.payload);
      } else {
        extractModelPackage(job, request.payload);
      }
    } finally {
      if (activeJob === job) activeJob = undefined;
    }
  };

  const clearCaches = (): void => {
    decodeCache.clear();
    analysisCache.clear();
    repairCache.clear();
  };

  return Object.freeze({
    clearCaches,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      if (activeJob) {
        activeJob.cancelled = true;
        activeJob.controller.abort(new DOMException("Model worker disposed.", "AbortError"));
      }
      activeJob = undefined;
      decodeCache.dispose();
      analysisCache.dispose();
      repairCache.dispose();
    },
    handleMessage,
    inspectCacheSizes: () => Object.freeze({
      analysis: analysisCache.size(),
      decode: decodeCache.size(),
      maxAggregateBytes: cacheCoordinator.maxAggregateBytes,
      repair: repairCache.size(),
      retainedBytes: cacheCoordinator.retainedBytes(),
    }),
  });
}

export function createDefaultToolcraftModelWorkerRuntime(
  post: CreateToolcraftModelWorkerRuntimeOptions["post"],
): ToolcraftModelWorkerRuntime {
  return createToolcraftModelWorkerRuntime({
    adapters: TOOLCRAFT_PRODUCTION_MODEL_FORMAT_ADAPTER_REGISTRY.adapters,
    geometryDecoderVersions: TOOLCRAFT_PRODUCTION_GEOMETRY_DECODER_VERSIONS,
    post,
  });
}


=== PATH: toolcraft-main\starter\src\app\app-acceptance.layers.test.ts ===
import { exportRequestFixture } from "./app-acceptance.export-request-test-fixtures";
import { describe, expect, it } from "vitest";
import { layersModule } from "@/toolcraft/runtime";

import {
  contractAcceptanceFixture,
  contractSchemaFixture,
  defineContractSchemaFixture,
  validateContractAcceptance,
} from "./app-acceptance.contract-fixtures";
import { playbackTimelineAcceptance } from "./app-acceptance.timeline-test-utils";
import type {
  ToolcraftComponentAcceptance,
  ToolcraftProductReadiness,
} from "./acceptance/types";

const layersProductReadiness: ToolcraftProductReadiness = {
  exportIntent: {
    image: {
      evidence: exportRequestFixture(
        "Remove image export; this fixture must not offer downloadable artifacts.",
      ),
      mode: "user-removed",
    },
    svg: { mode: "not-requested" },
    video: { mode: "not-requested" },
  },
  interactionOwnership: [],
  mode: "product",
  productName: "Layers fixture",
  productSummary: "A fixture for runtime layer management.",
  requestedBehavior: "Manage structured content through Layers.",
  viewInteraction: {
    mode: "non-spatial",
    reason: "The layers fixture has no spatial view.",
  },
};

const layersPersistenceAcceptance: ToolcraftComponentAcceptance = {
  automated: true,
  automatedTestName: "layers state restores after reload",
  browser: {
    budget: "standard" as const,
    file: "e2e/app-controls.spec.ts",
    testName: "browser: layers state restores after reload",
  },
  componentType: "persistence",
  evidence: "persistence-state",
  expectedObservable: "Layer state restores after a real browser reload.",
  fixture: "layers persistence fixture",
  id: "persistence.reload",
  kind: "runtime",
  persistenceCoverage: "reload",
  persistenceSlices: ["layers"],
  userAction: "Edit layers, reload the page, and inspect restored state.",
};

describe("starter acceptance layers contract", () => {
  it("requires layer behavior coverage when a layers panel is enabled", () => {
    const layersSchema = defineContractSchemaFixture({
      base: {
        canvas: { enabled: true },
        identity: { id: "layers-fixture", title: "Layers fixture" },
        panels: { controls: { sections: [], title: "Controls" } },
      },
      modules: [layersModule()],
    });

    expect(
      validateContractAcceptance({
        schema: layersSchema,
        acceptance: [...contractAcceptanceFixture, layersPersistenceAcceptance],
        productReadiness: layersProductReadiness,
      }),
    ).toEqual(
      expect.arrayContaining([
        'panels.layers requires a runtime acceptance entry with layerCoverage "selection" proving layer selection behavior.',
        'panels.layers requires a runtime acceptance entry with layerCoverage "visibility" proving layer visibility behavior.',
        'panels.layers requires a runtime acceptance entry with layerCoverage "reorder" proving layer reorder behavior.',
        'panels.layers requires a runtime acceptance entry with layerCoverage "grouping" proving layer grouping behavior.',
      ]),
    );
  });

  it("rejects selectedLayer targets when the layers panel is disabled", () => {
    const schemaWithSelectedLayerControl = {
      ...contractSchemaFixture,
      panels: {
        ...contractSchemaFixture.panels,
        controls: {
          sections: [
            {
              controls: {
                opacity: {
                  applicability: {
                    mode: "always" as const,
                    origin: "explicit" as const,
                  },
                  defaultValue: 75,
                  label: "Opacity",
                  max: 100,
                  min: 0,
                  target: "selectedLayer.opacity",
                  type: "slider" as const,
                  variant: "continuous" as const,
                },
              },
              id: "layer",
              title: "Layer",
            },
          ],
          title: "Controls",
        },
      },
    };

    expect(
      validateContractAcceptance({
        schema: schemaWithSelectedLayerControl,
        acceptance: [
          playbackTimelineAcceptance,
          {
            automated: true,
            automatedTestName: "opacity changes rendered output",
            browser: {
              budget: "standard",
              file: "e2e/app-controls.spec.ts",
              testName: "browser: opacity slider changes rendered output",
            },
            componentType: "slider",
            evidence: "rendered-pixels",
            expectedObservable: "Changing Opacity changes layer transparency.",
            fixture: "opacity fixture",
            id: "selectedLayer.opacity",
            kind: "control",
            target: "selectedLayer.opacity",
            userAction: "Drag the Opacity slider.",
          },
        ],
      }),
    ).toEqual(
      expect.arrayContaining([
        "Layer / opacity (selectedLayer.opacity) uses reserved selectedLayer.* target without panels.layers enabled. Use an app-specific target for single-layer apps or enable layers with layerCoverage.",
      ]),
    );
  });

  it("requires selectedLayer controls to prove currently selected layer behavior", () => {
    const layeredSchema = {
      ...contractSchemaFixture,
      panels: {
        ...contractSchemaFixture.panels,
        controls: {
          sections: [
            {
              controls: {
                opacity: {
                  applicability: {
                    mode: "always" as const,
                    origin: "explicit" as const,
                  },
                  defaultValue: 75,
                  label: "Opacity",
                  max: 100,
                  min: 0,
                  target: "selectedLayer.opacity",
                  type: "slider" as const,
                  variant: "continuous" as const,
                },
              },
              id: "layer",
              title: "Layer",
            },
          ],
          title: "Controls",
        },
        layers: true,
      },
    };

    expect(
      validateContractAcceptance({
        schema: layeredSchema,
        acceptance: [
          playbackTimelineAcceptance,
          {
            automated: true,
            automatedTestName: "layer selection changes selected runtime layer",
            browser: {
              budget: "standard",
              file: "e2e/app-controls.spec.ts",
              testName:
                "browser: layers selection changes selected runtime layer",
            },
            componentType: "layers",
            evidence: "product-output",
            expectedObservable:
              "Selecting another layer changes which output layer is edited.",
            fixture: "layered output fixture",
            id: "layers.selection",
            kind: "runtime",
            layerCoverage: "selection",
            userAction: "Select another layer.",
          },
          {
            automated: true,
            automatedTestName: "layer visibility hides nested layer output",
            browser: {
              budget: "standard",
              file: "e2e/app-controls.spec.ts",
              testName: "browser: layers visibility hides nested layer output",
            },
            componentType: "layers",
            evidence: "product-output",
            expectedObservable:
              "Toggling layer visibility removes that layer from output.",
            fixture: "layered output fixture",
            id: "layers.visibility",
            kind: "runtime",
            layerCoverage: "visibility",
            userAction: "Toggle a layer visibility button.",
          },
          {
            automated: true,
            automatedTestName: "layer reorder changes render order",
            browser: {
              budget: "standard",
              file: "e2e/app-controls.spec.ts",
              testName: "browser: layers reorder changes render order",
            },
            componentType: "layers",
            evidence: "product-output",
            expectedObservable:
              "Dragging a layer changes composited render order.",
            fixture: "overlapping layers fixture",
            id: "layers.reorder",
            kind: "runtime",
            layerCoverage: "reorder",
            userAction: "Drag a layer before another layer.",
          },
          {
            automated: true,
            automatedTestName: "layer grouping nests layer output",
            browser: {
              budget: "standard",
              file: "e2e/app-controls.spec.ts",
              testName: "browser: layers grouping nests layer output",
            },
            componentType: "layers",
            evidence: "product-output",
            expectedObservable:
              "Dragging a layer into a group nests it and group visibility affects the nested output.",
            fixture: "grouped layers fixture",
            id: "layers.grouping",
            kind: "runtime",
            layerCoverage: "grouping",
            userAction: "Drag a layer into a group.",
          },
          {
            automated: true,
            automatedTestName: "opacity changes rendered output",
            browser: {
              budget: "standard",
              file: "e2e/app-controls.spec.ts",
              testName: "browser: opacity slider changes rendered output",
            },
            componentType: "slider",
            evidence: "rendered-pixels",
            expectedObservable: "Changing Opacity changes layer transparency.",
            fixture: "opacity fixture",
            id: "selectedLayer.opacity",
            kind: "control",
            target: "selectedLayer.opacity",
            userAction: "Drag the Opacity slider.",
          },
        ],
      }),
    ).toEqual(
      expect.arrayContaining([
        'selectedLayer.opacity must declare selectionScopeCoverage "two-entity-isolation" proving edits stay on the selected entity.',
        'selectedLayer.opacity targets selectedLayer.* and must declare layerCoverage "selected-layer-controls" together with two-entity isolation.',
      ]),
    );
  });
});


=== PATH: toolcraft-main\starter\src\toolcraft\runtime\modules\built-ins\masks\masks-module.ts ===
import { createBuiltInToolcraftProductModuleDefinition } from "../../contract/module-definition";
import { validateContribution } from "./declaration";
import type { ToolcraftMasksModuleOptions } from "./contracts";
import { createToolcraftMasksSettings } from "./settings";

export function masksModule(options: ToolcraftMasksModuleOptions = {}) {
  if (Object.keys(options).some(key => key !== "spatialFields" && key !== "guideSurface")
    || (options.spatialFields !== undefined && options.spatialFields !== "editable" && options.spatialFields !== "read-only")
    || (options.guideSurface !== undefined && options.guideSurface !== "canvas")) throw new Error("Invalid masks module options.");
  return createBuiltInToolcraftProductModuleDefinition({
    id: "masks", provides: ["foreground.soft-ellipses"], requires: [], defaultProviders: [], portRequirements: [],
    contributions: [{ id: "masks.settings", moduleId: "masks", kind: "control-section", runtimeSectionId: "runtime.masks", placement: { slot: "product-settings", before: [], after: [] }, section: createToolcraftMasksSettings(options) }],
  }, validateContribution);
}


=== PATH: toolcraft-main\examples\frozen-matter\src\toolcraft\runtime\react\controls-panel\actions\controls-panel-actions.ts ===
"use client";

import * as React from "react";

import type { ToolcraftRendererPipelineClient } from "../../../rendering";
import type {
  ToolcraftActionCommand,
  ToolcraftActionSchema,
} from "../../../schema/types";
import type {
  ToolcraftCommand,
  ToolcraftState,
} from "../../../state/types";
import type { ActionControlRunAction } from "../renderers/controls-panel-action-renderer";
import { useToolcraftPipeline } from "../../app-shell/use-toolcraft-pipeline";

export type ToolcraftPanelActionContext = {
  action: ToolcraftActionSchema;
  dispatch: React.Dispatch<ToolcraftCommand>;
  reportProgress: (progress: number) => void;
  rendererPipeline?: ToolcraftRendererPipelineClient | null;
  state: ToolcraftState;
};

export type ToolcraftPanelActionHandler = (
  context: ToolcraftPanelActionContext,
) => PromiseLike<unknown> | void;

type FooterActionProgressEntry = {
  id: number;
  progress: number | null;
};

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    "then" in value &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

function noopReportProgress(): void {}

function clampFooterActionProgress(progress: number): number {
  if (!Number.isFinite(progress)) {
    return 0;
  }

  return Math.max(0, Math.min(1, progress));
}

function getActionCommand(action: ToolcraftActionSchema): ToolcraftActionCommand | null {
  if (action.command) {
    return action.command;
  }

  switch (action.value.toLowerCase()) {
    case "apply":
      return "controls.apply";
    case "reset":
      return "controls.reset";
    default:
      return null;
  }
}

export function useControlsPanelActions({
  dispatch,
  getState,
  onPanelAction,
}: {
  dispatch: React.Dispatch<ToolcraftCommand>;
  getState: () => ToolcraftState;
  onPanelAction?: ToolcraftPanelActionHandler;
}): {
  runAction: ActionControlRunAction;
  stickyFooterActive: boolean;
  stickyFooterProgress: number | null;
} {
  const rendererPipeline = useToolcraftPipeline();
  const nextFooterActionIdRef = React.useRef(0);
  const [footerActionProgressEntries, setFooterActionProgressEntries] =
    React.useState<readonly FooterActionProgressEntry[]>([]);
  const stickyFooterProgress = React.useMemo(() => {
    for (let index = footerActionProgressEntries.length - 1; index >= 0; index -= 1) {
      const progress = footerActionProgressEntries[index]?.progress;

      if (typeof progress === "number") {
        return progress;
      }
    }

    return null;
  }, [footerActionProgressEntries]);

  function createFooterActionProgressTracker(): {
    reportProgress: (progress: number) => void;
    trackResult: (result: PromiseLike<unknown> | void) => void;
  } {
    const id = nextFooterActionIdRef.current;
    nextFooterActionIdRef.current += 1;

    let latestProgress: number | null = null;
    let isTracked = false;

    function reportProgress(progress: number): void {
      latestProgress = clampFooterActionProgress(progress);

      if (!isTracked) {
        return;
      }

      setFooterActionProgressEntries((entries) =>
        entries.map((entry) =>
          entry.id === id ? { ...entry, progress: latestProgress } : entry,
        ),
      );
    }

    function trackResult(result: PromiseLike<unknown> | void): void {
      if (!isPromiseLike(result)) {
        return;
      }

      isTracked = true;
      setFooterActionProgressEntries((entries) => [
        ...entries,
        { id, progress: latestProgress },
      ]);

      void Promise.resolve(result)
        .catch((error: unknown) => {
          console.error("Toolcraft panel action failed.", error);
        })
        .finally(() => {
          setFooterActionProgressEntries((entries) =>
            entries.filter((entry) => entry.id !== id),
          );
        });
    }

    return { reportProgress, trackResult };
  }

  function runAction(
    action: ToolcraftActionSchema,
    options: { trackFooterPending?: boolean } = {},
  ): void {
    const command = action.command ?? (onPanelAction ? null : getActionCommand(action));

    if (command) {
      dispatch({ type: command });
      return;
    }

    const footerActionProgressTracker = options.trackFooterPending
      ? createFooterActionProgressTracker()
      : null;
    const result = onPanelAction?.({
      action,
      dispatch,
      reportProgress:
        footerActionProgressTracker?.reportProgress ?? noopReportProgress,
      rendererPipeline,
      state: getState(),
    });

    footerActionProgressTracker?.trackResult(result);
  }

  return {
    runAction,
    stickyFooterActive: footerActionProgressEntries.length > 0,
    stickyFooterProgress,
  };
}


=== PATH: toolcraft-main\examples\frozen-matter\src\app\acceptance\control-acceptance-policy.ts ===
import { getToolcraftControlKeyframeCapability } from "@/toolcraft/runtime";

import { getConditionValidationErrors } from "./conditions";
import {
  getCodeTextareaControlError,
  getCurveIntentError,
  getSingleActionsControlLabelError,
  getTimelineTransportControlText,
  getToggleControlLabelError,
  shouldUseSingleCurveVariant,
} from "./control-component-rules";
import type { ToolcraftControlRuleContext } from "./control-acceptance-context";

const timelineTransportControlPattern =
  /\b(play|pause|paused|resume|animate|restart)\b/i;

function getControlComponentPolicyErrors({
  control,
  controlId,
  label,
  sectionTitle,
}: Pick<
  ToolcraftControlRuleContext,
  "control" | "controlId" | "label" | "sectionTitle"
>): string[] {
  const errors: string[] = [];
  const toggleLabelError = getToggleControlLabelError(control, sectionTitle);
  const singleActionsLabelError = getSingleActionsControlLabelError(control);
  const codeTextareaError = getCodeTextareaControlError({
    control,
    controlId,
    label,
  });
  const curveIntentError = getCurveIntentError(control, label);

  if (toggleLabelError) {
    errors.push(`${label} ${toggleLabelError}`);
  }

  if (singleActionsLabelError) {
    errors.push(`${label} ${singleActionsLabelError}`);
  }

  if (codeTextareaError) {
    errors.push(codeTextareaError);
  }

  if (curveIntentError) {
    errors.push(curveIntentError);
  }

  if (
    control.type === "rangeSlider" &&
    Array.isArray(control.defaultValue) &&
    typeof control.defaultValue[0] === "number" &&
    typeof control.defaultValue[1] === "number" &&
    control.defaultValue[0] === control.defaultValue[1]
  ) {
    errors.push(
      `${label} rangeSlider defaultValue must start with different lower and upper values so the two-thumb control does not collapse into a single-value slider.`,
    );
  }

  if (shouldUseSingleCurveVariant(control)) {
    errors.push(
      `${label} is a semantic single curve and must set variant: "single"; RGB/R/G/B curve tabs are reserved for color-correction or channel-specific curves.`,
    );
  }

  return errors;
}

function getControlTimelinePolicyErrors({
  control,
  controlId,
  label,
  timelineMode,
}: Pick<
  ToolcraftControlRuleContext,
  "control" | "controlId" | "label" | "timelineMode"
>): string[] {
  const errors: string[] = [];
  const keyframeCapability = getToolcraftControlKeyframeCapability(control);

  if (
    control.type !== "panelActions" &&
    timelineTransportControlPattern.test(getTimelineTransportControlText(controlId, control))
  ) {
    errors.push(
      `${label} looks like an app-wide timeline transport control. Play, Pause, Animate, Resume, and Restart animation belong to the top timeline; keep right-panel controls for renderer parameters, generation/apply actions, and output delivery.`,
    );
  }

  if (control.keyframeable === true && !keyframeCapability.capable) {
    errors.push(
      `${label} sets keyframeable true, but this control type or runtime-owned target cannot create timeline keyframes.`,
    );
  }

  if (
    timelineMode === "keyframes" &&
    keyframeCapability.capable &&
    control.keyframeable === false
  ) {
    errors.push(
      `${label} is keyframe-capable by Toolcraft control type; remove keyframeable: false and provide keyframe evaluator coverage instead of hiding the diamond.`,
    );
  }

  return errors;
}

function getControlLayerPolicyErrors({
  control,
  label,
  layersEnabled,
}: Pick<
  ToolcraftControlRuleContext,
  "control" | "label" | "layersEnabled"
>): string[] {
  const errors: string[] = [];
  const isSelectedLayerTarget = control.target.startsWith("selectedLayer.");

  if (isSelectedLayerTarget && !layersEnabled) {
    errors.push(
      `${label} uses reserved selectedLayer.* target without panels.layers enabled. Use an app-specific target for single-layer apps or enable layers with layerCoverage.`,
    );
  }

  return errors;
}

function getControlStatePolicyErrors({
  control,
  controlTargets,
  label,
}: Pick<
  ToolcraftControlRuleContext,
  "control" | "controlTargets" | "label"
>): string[] {
  const errors: string[] = [];

  if (control.visibleWhen) {
    errors.push(
      ...getConditionValidationErrors({
        condition: control.visibleWhen,
        conditionName: "visibleWhen",
        controlTargets,
        label,
      }),
    );
  }

  if (control.disabledWhen) {
    errors.push(
      ...getConditionValidationErrors({
        condition: control.disabledWhen,
        conditionName: "disabledWhen",
        controlTargets,
        label,
      }),
    );
  }

  if (control.disabled === true) {
    errors.push(
      `${label} sets disabled: true. Generated product panels should show only controls usable in the current state; hide unavailable product controls with visibleWhen instead of rendering disabled controls.`,
    );
  }

  if (control.disabledWhen) {
    errors.push(
      `${label} uses disabledWhen. Generated product panels should show only controls usable in the current state; hide unavailable product controls with visibleWhen instead of rendering disabled controls.`,
    );
  }

  return errors;
}

export function getControlPreAcceptanceErrors(
  context: ToolcraftControlRuleContext,
): string[] {
  return [
    ...getControlComponentPolicyErrors(context),
    ...getControlTimelinePolicyErrors(context),
    ...getControlLayerPolicyErrors(context),
    ...getControlStatePolicyErrors(context),
  ];
}


=== PATH: toolcraft-main\examples\frozen\src\toolcraft\ui\components\composites\index.ts ===
"use client";

export * from "./accordion";
export * from "./alert";
export * from "./alert-dialog";
export * from "./aspect-ratio";
export * from "./avatar";
export * from "./badge";
export * from "./breadcrumb";
export * from "./card";
export * from "./combobox";
export * from "./command";
export * from "./context-menu";
export * from "./dialog";
export * from "./dropdown-menu";
export * from "./empty";
export * from "./hover-card";
export * from "./menubar";
export * from "./navigation-menu";
export * from "./pagination";
export * from "./progress";
export * from "./radio-group";
export * from "./resizable";
export * from "./sheet";
export * from "./sidebar";
export * from "./sidebar-structural";
export * from "./sonner";
export * from "./spinner";
export * from "./table";
export * from "./tabs";


=== PATH: toolcraft-main\examples\frozen-matter\NOTICE.md ===
# Toolcraft Notice

This application was generated with Toolcraft and includes Toolcraft runtime,
starter, UI component, documentation, and template source code.

Use of that Toolcraft code is governed by the MIT License in `LICENSE.md`.
Product-specific design, content, configuration, and application code that you
create remain yours.


=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\runtime\react\controls-panel\layout\controls-panel-section.tsx ===
"use client";

import * as React from "react";
import { useToolcraftSharedControlsDisabled } from "../../external-document/shared-values-context";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import {
  Button,
  PanelSection,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/toolcraft/ui";

import type { ResolvedToolcraftControlSectionSchema } from "../../../schema/types";
import { toolcraftRuntimeDefaultsSectionId } from "../../../schema/runtime-defaults-section";
import type { ToolcraftStoreDependency } from "../../../state/toolcraft-external-store-dependencies";
import type {
  ToolcraftCommand,
  ToolcraftState,
  ToolcraftTimelineKeyframeGroup,
} from "../../../state/types";
import { useToolcraftDependencySelector } from "../../app-shell/toolcraft-selectors";
import type { ToolcraftControlRendererMap } from "../control-renderers";
import { getControlsPanelTargetDependencies } from "../conditions/control-condition-dependencies";
import { getToolcraftTargetValue } from "../conditions/control-conditions";
import {
  createControlsPanelKeyframeActions,
  getControlsPanelSectionHeaderKeyframeEntry,
} from "../keyframes/controls-panel-keyframes";
import type { ActionControlRunAction } from "../renderers/controls-panel-action-renderer";
import { formatControlValueLabel } from "../values/controls-panel-values";
import {
  ControlsPanelControlGroup,
  type ControlsPanelSetControlValue,
} from "./controls-panel-control-group";
import {
  getInlineLayoutGroupByControlId,
  renderControlLayoutGroups,
  shouldHideToggleParameterControlLabel,
} from "./controls-panel-inline-layout";
import {
  type ControlEntry,
  getControlName,
  getControlRenderGroupIds,
  getControlRenderGroups,
  getControlsPanelRenderableEntries,
  getControlsRecord,
  getRenderedControlsSectionTitle,
  isColorOnlySection,
} from "./controls-panel-layout";

export type ControlsPanelSectionGroupsArgs = {
  controlRenderers?: ToolcraftControlRendererMap;
  dispatch: React.Dispatch<ToolcraftCommand>;
  dispatchCommand: (command: ToolcraftCommand) => void;
  entries: readonly ControlEntry[];
  headerKeyframeTarget: string | null;
  keyframesSupported: boolean;
  runAction: ActionControlRunAction;
  section: ResolvedToolcraftControlSectionSchema;
  setControlValue: ControlsPanelSetControlValue;
  vectorPadShape: "compact" | "square";
};

export type ControlsPanelSectionProps = Omit<
  ControlsPanelSectionGroupsArgs,
  "headerKeyframeTarget"
> & {
  "data-toolcraft-panel-section": "";
  actionGroup: ResolvedToolcraftControlSectionSchema["actionGroup"];
  collapsed: boolean;
  onCollapsedChange: (sectionCollapseKey: string, collapsed: boolean) => void;
  sectionCollapseKey: string;
  sectionNavigationId?: string;
};

type ControlsPanelSectionHeaderActionProps = {
  dispatchCommand: (command: ToolcraftCommand) => void;
  entries: readonly ControlEntry[];
  headerKeyframeTarget: string | null;
  keyframesSupported: boolean;
  renderedSectionTitle: React.ReactNode;
  resetEnabled: boolean;
  sectionControls: ResolvedToolcraftControlSectionSchema["controls"];
};

type SectionKeyframeSelection = {
  group: ToolcraftTimelineKeyframeGroup | undefined;
  keyframeControlsEnabled: boolean;
  selectedKeyframeId: string | null;
  value: unknown;
};

function sectionKeyframeSelectionsEqual(
  previous: SectionKeyframeSelection,
  next: SectionKeyframeSelection,
): boolean {
  return (
    Object.is(previous.group, next.group) &&
    previous.keyframeControlsEnabled === next.keyframeControlsEnabled &&
    previous.selectedKeyframeId === next.selectedKeyframeId &&
    Object.is(previous.value, next.value)
  );
}

function getHeaderKeyframeDependencies(
  target: string | null,
): ToolcraftStoreDependency[] {
  if (!target) {
    return [];
  }

  return [
    ...getControlsPanelTargetDependencies([target]),
    { kind: "keyframeGroup", target },
    { kind: "keyframeSelection", target },
    { kind: "timeline.expanded" },
  ];
}

function entriesEqual(
  previous: readonly ControlEntry[],
  next: readonly ControlEntry[],
): boolean {
  return (
    previous.length === next.length &&
    previous.every(
      ([id, control], index) =>
        id === next[index]?.[0] && Object.is(control, next[index]?.[1]),
    )
  );
}

function sectionPropsEqual(
  previous: ControlsPanelSectionProps,
  next: ControlsPanelSectionProps,
): boolean {
  return (
    previous.actionGroup === next.actionGroup &&
    previous.collapsed === next.collapsed &&
    previous.controlRenderers === next.controlRenderers &&
    previous.dispatch === next.dispatch &&
    previous.dispatchCommand === next.dispatchCommand &&
    entriesEqual(previous.entries, next.entries) &&
    previous.keyframesSupported === next.keyframesSupported &&
    previous.onCollapsedChange === next.onCollapsedChange &&
    previous.runAction === next.runAction &&
    previous.section === next.section &&
    previous.sectionCollapseKey === next.sectionCollapseKey &&
    previous.sectionNavigationId === next.sectionNavigationId &&
    previous.setControlValue === next.setControlValue &&
    previous.vectorPadShape === next.vectorPadShape
  );
}

export const ControlsPanelSectionHeaderAction = React.memo(
  function ControlsPanelSectionHeaderAction({
    dispatchCommand,
    entries,
    headerKeyframeTarget,
    keyframesSupported,
    renderedSectionTitle,
    resetEnabled,
    sectionControls,
  }: ControlsPanelSectionHeaderActionProps): React.JSX.Element | null {
    const sharedDisabled = useToolcraftSharedControlsDisabled(Object.values(sectionControls).map(control => control.target));
    const headerKeyframeEntry =
      keyframesSupported && headerKeyframeTarget
        ? getControlsPanelSectionHeaderKeyframeEntry(
            entries,
            renderedSectionTitle,
          )
        : null;
    const dependencies = React.useMemo(
      () => getHeaderKeyframeDependencies(headerKeyframeTarget),
      [headerKeyframeTarget],
    );
    const selection = useToolcraftDependencySelector(
      React.useCallback(
        (state: ToolcraftState): SectionKeyframeSelection => {
          const group = headerKeyframeTarget
            ? state.timeline.keyframeGroups.find(
                (candidate) => candidate.controlId === headerKeyframeTarget,
              )
            : undefined;

          return {
            group,
            keyframeControlsEnabled:
              headerKeyframeTarget !== null && state.timeline.expanded,
            selectedKeyframeId:
              group?.keyframes.some(
                (keyframe) => keyframe.id === state.timeline.selectedKeyframeId,
              ) === true
                ? state.timeline.selectedKeyframeId
                : null,
            value: headerKeyframeTarget
              ? getToolcraftTargetValue(state, headerKeyframeTarget)
              : undefined,
          };
        },
        [headerKeyframeTarget],
      ),
      sectionKeyframeSelectionsEqual,
      dependencies,
    );
    const getControlValue = (): unknown =>
      selection.value ?? headerKeyframeEntry?.[1].defaultValue;
    const keyframeActions = createControlsPanelKeyframeActions({
      dispatchCommand,
      formatValueLabel: formatControlValueLabel,
      getControlName,
      getControlValue,
      keyframeControlsEnabled: selection.keyframeControlsEnabled,
      keyframedControlIds: new Set(
        selection.group ? [selection.group.controlId] : [],
      ),
      keyframeGroups: selection.group ? [selection.group] : [],
      selectedKeyframeId: selection.selectedKeyframeId,
    });
    const keyframeAction = headerKeyframeEntry
      ? keyframeActions.getSectionHeaderKeyframeAction(headerKeyframeEntry)
      : null;
    const resetLabel = `Reset ${
      typeof renderedSectionTitle === "string"
        ? renderedSectionTitle
        : "section"
    } section`;

    if (!keyframeAction && !resetEnabled) {
      return null;
    }

    return (
      <>
        {keyframeAction}
        {resetEnabled ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  disabled={sharedDisabled}
                  aria-label={resetLabel}
                  data-control-section-reset-button=""
                  onClick={() => {
                    dispatchCommand({
                      label: resetLabel,
                      targets: Array.from(
                        new Set(Object.values(sectionControls).map((control) => control.target)),
                      ),
                      type: "controls.resetTargets",
                    });
                  }}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                />
              }
            >
              <ArrowCounterClockwiseIcon />
            </TooltipTrigger>
            <TooltipContent side="top">{resetLabel}</TooltipContent>
          </Tooltip>
        ) : null}
      </>
    );
  },
);

export const ControlsPanelSection = React.memo(function ControlsPanelSection({
  actionGroup,
  collapsed,
  controlRenderers,
  dispatch,
  dispatchCommand,
  entries,
  keyframesSupported,
  onCollapsedChange,
  runAction,
  section,
  sectionCollapseKey,
  sectionNavigationId,
  setControlValue,
  vectorPadShape,
}: ControlsPanelSectionProps): React.JSX.Element {
  const renderableEntries = getControlsPanelRenderableEntries(entries);
  const isDefaultsSection = section.id === toolcraftRuntimeDefaultsSectionId;
  const renderedSectionTitle = isDefaultsSection
    ? undefined
    : getRenderedControlsSectionTitle(section);
  const isSectionCollapsible = renderedSectionTitle !== undefined;
  const headerKeyframeEntry = keyframesSupported
    ? getControlsPanelSectionHeaderKeyframeEntry(entries, section.title)
    : null;
  const headerKeyframeTarget = headerKeyframeEntry?.[1].target ?? null;

  return (
    <PanelSection
      data-toolcraft-controls-section-anchor={sectionNavigationId}
      action={
        isSectionCollapsible || headerKeyframeTarget ? (
          <ControlsPanelSectionHeaderAction
            dispatchCommand={dispatchCommand}
            entries={entries}
            headerKeyframeTarget={headerKeyframeTarget}
            keyframesSupported={keyframesSupported}
            renderedSectionTitle={section.title}
            resetEnabled={isSectionCollapsible}
            sectionControls={section.controls}
          />
        ) : undefined
      }
      actionGroup={actionGroup}
      allowCompoundDividers={renderableEntries.length > 1}
      collapsed={isSectionCollapsible && collapsed}
      collapsible={isSectionCollapsible}
      description={section.description}
      onCollapsedChange={(nextCollapsed) => {
        onCollapsedChange(sectionCollapseKey, nextCollapsed);
      }}
      spacing={isDefaultsSection ? "technical" : "default"}
      title={renderedSectionTitle}
    >
      {getControlsPanelSectionGroups({
        controlRenderers,
        dispatch,
        dispatchCommand,
        entries,
        headerKeyframeTarget,
        keyframesSupported,
        runAction,
        section,
        setControlValue,
        vectorPadShape,
      })}
    </PanelSection>
  );
}, sectionPropsEqual);

export function getControlsPanelSectionGroups({
  controlRenderers,
  dispatch,
  dispatchCommand,
  entries,
  headerKeyframeTarget,
  keyframesSupported,
  runAction,
  section,
  setControlValue,
  vectorPadShape,
}: ControlsPanelSectionGroupsArgs): React.ReactNode[] {
  const renderableEntries = getControlsPanelRenderableEntries(entries);
  const visibleControls = getControlsRecord(renderableEntries);
  const sectionHasOnlyColorFields = isColorOnlySection(renderableEntries);
  const inlineLayoutGroupByControlId = getInlineLayoutGroupByControlId({
    controlsById: visibleControls,
    layoutGroups: section.layoutGroups,
  });
  const renderedGroups = getControlRenderGroups(
    renderableEntries,
    sectionHasOnlyColorFields,
  ).map(
    (group) => {
      const ids = getControlRenderGroupIds(group);
      const groupEntries =
        group.kind === "colorGroup" ? group.entries : [group.entry];
      const singleEntry = group.kind === "control" ? group.entry : undefined;
      const inlineLayoutGroup = singleEntry
        ? inlineLayoutGroupByControlId.get(singleEntry[0])
        : undefined;
      const hasVisibleInlinePeer = inlineLayoutGroup?.controls.some(
        (id) => id !== singleEntry?.[0] && visibleControls[id],
      ) ?? false;

      return {
        ids,
        node: (
          <ControlsPanelControlGroup
            plainColorFullWidth={group.kind === "control" && (
              group.plainColorFullWidth === true || hasVisibleInlinePeer
            )}
            controlRenderers={controlRenderers}
            dispatch={dispatch}
            dispatchCommand={dispatchCommand}
            entries={groupEntries}
            headerKeyframeTarget={headerKeyframeTarget}
            hideControlLabel={
              singleEntry
                ? shouldHideToggleParameterControlLabel({
                    control: singleEntry[1],
                    controlsById: visibleControls,
                    layoutGroup: inlineLayoutGroup,
                  })
                : false
            }
            key={ids.join("|")}
            keyframesSupported={keyframesSupported}
            runAction={runAction}
            sectionHasOnlyColorFields={sectionHasOnlyColorFields}
            sectionTitle={section.title}
            setControlValue={setControlValue}
            vectorPadShape={vectorPadShape}
          />
        ),
      };
    },
  );

  return renderControlLayoutGroups({
    controlsById: visibleControls,
    layoutGroups: section.layoutGroups,
    renderedGroups,
  });
}


=== PATH: toolcraft-main\examples\work-with-masks\src\app\acceptance\motion-reference-evidence.mjs ===
import {
  validateToolcraftMotionReferenceTimingAndWindows,
} from "./motion-reference-evidence-windows.mjs";
import {
  hasExactKeys,
  isRecord,
  isSha256,
  isStudyId,
  nonemptyString,
  nonnegativeInteger,
  positiveInteger,
  requireValue,
} from "./motion-reference-evidence-validation.mjs";

const SOURCE_KINDS = new Set([
  "contact-sheet", "frame-sequence", "gif", "screen-recording", "video",
]);
function validateContactSheet(sheet, evidence, errors) {
  const label = "motion reference evidence contactSheet";
  if (!hasExactKeys(sheet,
    ["columns", "height", "path", "rows", "sha256", "width"], [], label, errors)) return;
  requireValue(positiveInteger(sheet.columns), `${label}.columns must be a positive safe integer.`, errors);
  requireValue(positiveInteger(sheet.rows), `${label}.rows must be a positive safe integer.`, errors);
  requireValue(positiveInteger(sheet.width), `${label}.width must be a positive safe integer.`, errors);
  requireValue(positiveInteger(sheet.height), `${label}.height must be a positive safe integer.`, errors);
  requireValue(isSha256(sheet.sha256), `${label}.sha256 must be a lowercase SHA-256 hash.`, errors);
  requireValue(
    sheet.path === `src/app/reference-studies/${evidence.studyId}/contact-sheet.png`,
    `${label}.path must name the contact sheet in the canonical study directory.`, errors,
  );
}
function validateSource(evidence, errors) {
  requireValue(SOURCE_KINDS.has(evidence.sourceKind),
    "motion reference evidence sourceKind is unsupported.", errors);
  requireValue(isSha256(evidence.sourceSha256),
    "motion reference evidence sourceSha256 must be a lowercase SHA-256 hash.", errors);
  requireValue(nonemptyString(evidence.sourceBasename) &&
    !/[\\/]/u.test(evidence.sourceBasename),
  "motion reference evidence sourceBasename must be a basename.", errors);
  if (evidence.sourceKind === "contact-sheet") {
    if (hasExactKeys(evidence.sourceGrid, ["columns", "rows"], [],
      "motion reference evidence sourceGrid", errors)) {
      requireValue(positiveInteger(evidence.sourceGrid.columns) &&
        positiveInteger(evidence.sourceGrid.rows),
      "motion reference evidence sourceGrid dimensions must be positive safe integers.", errors);
    }
  }
}
function validateFrames(evidence, errors) {
  if (!Array.isArray(evidence.reviewedFrames)) {
    errors.push("motion reference evidence reviewedFrames must be an array.");
    return new Map();
  }
  requireValue(evidence.reviewedFrames.length > 0 && evidence.reviewedFrames.length <= 120,
    "motion reference evidence must contain between 1 and at most 120 reviewed frames.", errors);
  const frames = new Map();
  let previousIndex = -1;
  for (const [position, frame] of evidence.reviewedFrames.entries()) {
    const label = `motion reference evidence reviewedFrames[${position}]`;
    const keys = ["cell", "frameId", "sourceFrameIndex", "sourceLocator", "sourceSha256",
      ...(evidence.timingMode === "seconds" ? ["timeSeconds"] : [])];
    if (!hasExactKeys(frame, keys, [], label, errors)) continue;
    if (hasExactKeys(frame.cell, ["column", "row"], [], `${label}.cell`, errors)) {
      requireValue(nonnegativeInteger(frame.cell.column) && nonnegativeInteger(frame.cell.row),
        `${label}.cell coordinates must be nonnegative safe integers.`, errors);
      requireValue(frame.cell.column === position % evidence.contactSheet?.columns &&
        frame.cell.row === Math.floor(position / evidence.contactSheet?.columns),
      `${label}.cell must follow canonical contact-sheet order.`, errors);
    }
    requireValue(nonnegativeInteger(frame.sourceFrameIndex) &&
      frame.sourceFrameIndex < evidence.decodedFrameCount &&
      frame.sourceFrameIndex > previousIndex,
      `${label}.sourceFrameIndex must be in strictly increasing order.`, errors);
    requireValue(frame.frameId === `source-frame:${frame.sourceFrameIndex}`,
      `${label}.frameId must be canonical for its sourceFrameIndex.`, errors);
    requireValue(nonemptyString(frame.sourceLocator), `${label}.sourceLocator must be nonempty.`, errors);
    requireValue(frame.sourceSha256 === evidence.sourceSha256 && isSha256(frame.sourceSha256),
      `${label}.sourceSha256 must match the evidence source hash.`, errors);
    previousIndex = frame.sourceFrameIndex;
    if (frames.has(frame.frameId)) errors.push(`${label}.frameId is duplicated.`);
    frames.set(frame.frameId, frame);
  }
  if (positiveInteger(evidence.contactSheet?.columns)) {
    requireValue(evidence.contactSheet.rows ===
      Math.ceil(evidence.reviewedFrames.length / evidence.contactSheet.columns),
    "motion reference evidence contactSheet.rows must fit reviewedFrames exactly.", errors);
  }
  return frames;
}

export function getToolcraftMotionReferenceEvidenceErrors(value) {
  const errors = [];
  const timingMode = value?.timingMode;
  const sourceKind = value?.sourceKind;
  const required = ["changeMetric", "contactSheet", "decodedFrameCount", "detectedEvents",
    "evidenceVersion", "ffmpegVersion", "ffprobeVersion", "focusWindows", "height",
    "overviewFrameIds", "reviewedFrames", "scannedFrameCount", "sourceBasename",
    "sourceKind", "sourceSha256", "studyId", "timingMode", "width",
    ...(sourceKind === "contact-sheet" ? ["sourceGrid"] : []),
    ...(timingMode === "seconds" ? ["durationSeconds", "maximumSourceFrameGapSeconds",
      "overviewTargetFps", "timing"] : [])];
  const optional = timingMode === "seconds" ?
    ["nominalFrameRate", "reviewPartition", "segment"] : [];
  if (!hasExactKeys(value, required, optional, "motion reference evidence", errors)) return errors;
  requireValue(value.evidenceVersion === 1, "motion reference evidence evidenceVersion must be 1.", errors);
  requireValue(value.changeMetric === "max-yuva-diff-v1", "motion reference evidence changeMetric is invalid.", errors);
  requireValue(isStudyId(value.studyId), "motion reference evidence studyId must match motion-v1-<64 lowercase hex>.", errors);
  requireValue(positiveInteger(value.decodedFrameCount) && positiveInteger(value.scannedFrameCount),
    "motion reference evidence frame counts must be positive safe integers.", errors);
  requireValue(value.decodedFrameCount === value.scannedFrameCount,
    "motion reference evidence decodedFrameCount must equal scannedFrameCount.", errors);
  requireValue(positiveInteger(value.width) && positiveInteger(value.height),
    "motion reference evidence dimensions must be positive safe integers.", errors);
  requireValue(nonemptyString(value.ffmpegVersion) && nonemptyString(value.ffprobeVersion),
    "motion reference evidence tool versions must be nonempty.", errors);
  requireValue(value.timingMode === "ordinal" || value.timingMode === "seconds",
    "motion reference evidence timingMode is invalid.", errors);
  validateSource(value, errors);
  validateContactSheet(value.contactSheet, value, errors);
  const frames = validateFrames(value, errors);
  validateToolcraftMotionReferenceTimingAndWindows(value, frames, errors);
  return errors;
}

function deepFreeze(value) {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
export function defineToolcraftMotionReferenceEvidence(value) {
  const errors = getToolcraftMotionReferenceEvidenceErrors(value);
  if (errors.length > 0) throw new TypeError(`Invalid Toolcraft motion reference evidence:\n${errors.join("\n")}`);
  return deepFreeze(value);
}
function sortJson(value) {
  if (Array.isArray(value)) return value.map(sortJson);
  if (isRecord(value)) return Object.fromEntries(Object.keys(value).sort()
    .map((key) => [key, sortJson(value[key])]));
  return value;
}
export function writeCanonicalToolcraftMotionReferenceEvidence(evidence) {
  return `${JSON.stringify(sortJson(evidence), null, 2)}\n`;
}


=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\runtime\testing\performance-fixture-numeric.ts ===
const toolcraftFixtureComparisonUlps = 8;

export function areToolcraftFixtureValuesEqual(
  left: number,
  right: number,
): boolean {
  if (left === right) return true;
  if (!Number.isFinite(left) || !Number.isFinite(right)) return false;

  const scale = Math.max(Math.abs(left), Math.abs(right));
  const ulp = Math.max(Number.MIN_VALUE, Number.EPSILON * scale);
  return Math.abs(left - right) <= toolcraftFixtureComparisonUlps * ulp;
}

export function isToolcraftFixtureValueWithinRange(
  value: number,
  minimum: number,
  maximum: number,
): boolean {
  return (
    (value > minimum || areToolcraftFixtureValuesEqual(value, minimum)) &&
    (value < maximum || areToolcraftFixtureValuesEqual(value, maximum))
  );
}


=== PATH: toolcraft-main\examples\polar-signals\scripts\toolcraft-flow-operation-worlds-round37-timing.test.mjs ===
import assert from "node:assert/strict";
import test from "node:test";

import { UNKNOWN, emptyState, toolcraftEmptyPropertyRemainder, withCompletion } from
  "./toolcraft-flow-facts.mjs";
import { normalizeOperationWorlds } from "./toolcraft-flow-operation-worlds.mjs";
import { toolcraftDataDescriptor } from
  "./toolcraft-flow-property-descriptors.mjs";

test("4096 typed operation worlds deterministically exhaust at or below 128", async () => {
  const { createOperationExhaustionWorld, createOperationWorld,
    operationWorldSemanticKey } = await import(
    "./toolcraft-flow-operation-world-types.mjs"
  );
  const worlds = Array.from({ length: 4096 }, (_, position) => {
    const completion = position % 17 === 0 ? "throw" : "normal";
    return createOperationWorld({ completion,
      cursor: `cursor:${position}`, descriptorMode: "spread-copy",
      kind: "property-copy", owner: `owner:${position % 257}`,
      patchPresence: "none", payload: {
        descriptors: position === 0 || position === 2048 || position === 4095
          ? new Map([["danger", toolcraftDataDescriptor(UNKNOWN)]]) : new Map(),
        propertyRemainder: toolcraftEmptyPropertyRemainder(),
      },
      state: withCompletion(emptyState(), completion) });
  });
  const forward = normalizeOperationWorlds(worlds);
  const reverse = normalizeOperationWorlds([...worlds].reverse());
  assert.equal(forward.length <= 128, true, forward.length);
  assert.equal(forward.every(({ exhausted, exhaustionEvent, state }) =>
    exhausted === true && exhaustionEvent?.kind === "ExhaustionEvent" &&
      exhaustionEvent.originalCardinality > 0 && state.overflow === false), true);
  assert.equal(forward.reduce((total, { exhaustionEvent }) =>
    total + exhaustionEvent.originalCardinality, 0), 4096);
  assert.deepEqual(forward.map(operationWorldSemanticKey),
    reverse.map(operationWorldSemanticKey));
  assert.equal(forward.some(({ payload }) =>
    payload.descriptors.get("danger")?.alternatives.some(
      ({ kind }) => kind !== "absent"
    )), true);
  assert.equal(forward.some(({ payload }) => {
    const descriptor = payload.descriptors.get("danger");
    return descriptor?.alternatives.some(({ kind }) => kind === "absent") &&
      descriptor.alternatives.some(({ kind }) => kind !== "absent");
  }), true);

  const safe = normalizeOperationWorlds(worlds.map((world) => createOperationWorld({
    ...world, payload: { descriptors: new Map(),
      propertyRemainder: toolcraftEmptyPropertyRemainder() },
  })));
  assert.equal(safe.some(({ payload }) => payload.descriptors.has("danger")), false);

  const raised = normalizeOperationWorlds(worlds.slice(0, 129), { limit: 1000 });
  assert.equal(raised.length <= 128, true, raised.length);

  const mixed = normalizeOperationWorlds(Array.from({ length: 129 }, (_, position) =>
    createOperationWorld({ completion: "normal", cursor: `mixed:${position}`,
      descriptorMode: position === 0 ? "spread-copy" : "current",
      kind: "property-copy", owner: "mixed-owner", patchPresence: "none",
      payload: position === 0 ? {
        descriptors: new Map([["danger", toolcraftDataDescriptor(UNKNOWN)]]),
        propertyRemainder: toolcraftEmptyPropertyRemainder(),
      } : {}, state: emptyState() })));
  const mixedDanger = mixed[0].payload.descriptors.get("danger");
  assert.equal(mixedDanger.alternatives.some(({ kind }) => kind === "absent"), true);
  assert.equal(mixedDanger.alternatives.some(({ kind }) => kind !== "absent"), true);

  const currentOnly = normalizeOperationWorlds(Array.from({ length: 129 },
    (_, position) => createOperationWorld({ completion: "normal",
      cursor: `current:${position}`, descriptorMode: "current",
      kind: "property-copy", owner: "current-owner", patchPresence: "none",
      payload: {}, state: emptyState() })));
  assert.deepEqual(currentOnly[0].payload, {});

  assert.throws(() => createOperationWorld({ ...worlds[1], completion: "throw" }),
    TypeError);
  assert.throws(() => createOperationExhaustionWorld({ completion: "throw",
    cursors: ["cursor"], descriptorModes: ["current"], kind: "property-copy",
    originalCardinality: 1, owners: ["owner"], patchPresences: ["none"],
    payload: {}, state: emptyState() }), TypeError);
  assert.throws(() => normalizeOperationWorlds([
    Object.freeze({ ...worlds[1], phase: "forged" }),
  ]), TypeError);
  const propertyCursor = { alternatives: Object.freeze([]),
    coverage: toolcraftEmptyPropertyRemainder().coverage,
    dynamicId: "cursor", kind: "PropertyKeyFact", unbounded: false };
  assert.throws(() => createOperationWorld({ ...worlds[1], cursor: {
    ...propertyCursor, phase: "before" } }), TypeError);
  assert.throws(() => createOperationWorld({ ...worlds[1], cursor: {
    ...propertyCursor, [Symbol("phase")]: "after" } }), TypeError);
});


=== PATH: toolcraft-main\examples\neon-iceberg\src\toolcraft\runtime\modules\built-ins\spatial-view\product-policy.ts ===
import type { ToolcraftProductBase } from "../../../schema/product-base";
import type { ToolcraftProductModulePolicyFacts } from "../../../schema/product-module-facts";
import { hasOrientationGizmo, hasCapability } from "../../../schema/product-module-facts";

export function validateProductPolicy(base: ToolcraftProductBase, resolution: ToolcraftProductModulePolicyFacts): readonly string[] {
  const errors: string[] = [];
  const orientationGizmo = hasOrientationGizmo(base);
  const hasSpatialView = hasCapability(resolution, "spatial.view");
  if (orientationGizmo && !hasSpatialView) {
    errors.push(
      'An orientationGizmo control requires resolved capability "spatial.view".',
    );
  }
  if (hasSpatialView && !orientationGizmo) {
    errors.push(
      'Resolved capability "spatial.view" requires an orientationGizmo control.',
    );
  }

  return errors;
}


=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\ui\lib\style-guide-color-utils.ts ===
export type HsvColor = {
  h: number;
  s: number;
  v: number;
};

function normalizeHue(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return ((value % 360) + 360) % 360;
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function normalizeHexColor(hex: string | null | undefined): string | null {
  if (typeof hex !== "string") return null;

  const raw = hex.trim();
  if (!raw) return null;

  const hashless = raw.startsWith("#") ? raw.slice(1) : raw;
  if (![3, 6].includes(hashless.length)) return null;
  if (!/^[\da-f]+$/i.test(hashless)) return null;

  if (hashless.length === 3) {
    const expanded = hashless
      .split("")
      .map((char) => `${char}${char}`)
      .join("");
    return `#${expanded.toLowerCase()}`;
  }

  return `#${hashless.toLowerCase()}`;
}

export function hexToHsv(hex: string): HsvColor {
  const normalized = normalizeHexColor(hex);
  if (!normalized) {
    throw new Error(`Invalid hex color: ${hex}`);
  }

  const value = normalized.slice(1);
  const r = Number.parseInt(value.slice(0, 2), 16) / 255;
  const g = Number.parseInt(value.slice(2, 4), 16) / 255;
  const b = Number.parseInt(value.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let hue = 0;
  if (delta !== 0) {
    if (max === r) {
      hue = ((g - b) / delta) % 6;
    } else if (max === g) {
      hue = (b - r) / delta + 2;
    } else {
      hue = (r - g) / delta + 4;
    }
  }

  hue = normalizeHue(hue * 60);

  return {
    h: hue,
    s: max === 0 ? 0 : delta / max,
    v: max,
  };
}

export function hsvToHex(color: HsvColor): string {
  const hue = normalizeHue(color.h);
  const saturation = clampNumber(color.s, 0, 1);
  const value = clampNumber(color.v, 0, 1);
  const chroma = value * saturation;
  const hueSegment = hue / 60;
  const x = chroma * (1 - Math.abs((hueSegment % 2) - 1));
  const match = value - chroma;

  let red = 0;
  let green = 0;
  let blue = 0;

  if (hueSegment >= 0 && hueSegment < 1) {
    red = chroma;
    green = x;
  } else if (hueSegment >= 1 && hueSegment < 2) {
    red = x;
    green = chroma;
  } else if (hueSegment >= 2 && hueSegment < 3) {
    green = chroma;
    blue = x;
  } else if (hueSegment >= 3 && hueSegment < 4) {
    green = x;
    blue = chroma;
  } else if (hueSegment >= 4 && hueSegment < 5) {
    red = x;
    blue = chroma;
  } else {
    red = chroma;
    blue = x;
  }

  const toHex = (channel: number) =>
    Math.round((channel + match) * 255)
      .toString(16)
      .padStart(2, "0");

  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`;
}


=== PATH: toolcraft-main\starter\src\toolcraft\ui\components\controls\gradient\gradient-stop-list.tsx ===
import { MinusIcon, PlusIcon } from "@phosphor-icons/react";
import * as React from "react";
import {
  Button,
  Field,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "../../primitives";
import { selectedItemSurfaceClassName } from "../../primitives/selection-state";
import { cn } from "../../../lib/utils";

import {
  formatStopPosition,
  maxGradientStops,
  minGradientStops,
  normalizeStopOpacity,
  parseStopOpacity,
  parseStopPosition,
  type IndexedGradientStop,
} from "./gradient-control-utils";
import { ColorValueControl } from "../color";
import { ControlFieldLabel } from "../../control-layout";

function GradientStopsHeader({
  canAdd,
  onAdd,
}: {
  canAdd: boolean;
  onAdd: () => void;
}): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-2">
      <ControlFieldLabel>Stops</ControlFieldLabel>
      <Button
        aria-label="Add gradient stop"
        disabled={!canAdd}
        onClick={onAdd}
        size="icon-sm"
        type="button"
        variant="ghost"
      >
        <PlusIcon />
      </Button>
    </div>
  );
}

function GradientStopColorControls({
  onColorChange,
  onOpacityChange,
  stop,
  stopLabel,
  stopName,
}: {
  onColorChange: (nextColor: string) => void;
  onOpacityChange: (nextOpacity: number) => void;
  stop: IndexedGradientStop;
  stopLabel: string;
  stopName: string;
}): React.JSX.Element {
  return (
    <ColorValueControl
      className="min-w-0"
      color={stop.color}
      inputName={`${stopName}-color`}
      label={stopLabel}
      nativeInputName={`${stopName}-native-color`}
      onColorChange={onColorChange}
    >
      <GradientStopOpacityInput
        onOpacityChange={onOpacityChange}
        stop={stop}
        stopLabel={stopLabel}
        stopName={stopName}
      />
    </ColorValueControl>
  );
}

function GradientStopOpacityInput({
  onOpacityChange,
  stop,
  stopLabel,
  stopName,
}: {
  onOpacityChange: (nextOpacity: number) => void;
  stop: IndexedGradientStop;
  stopLabel: string;
  stopName: string;
}): React.JSX.Element {
  const committedOpacity = String(parseStopOpacity(stop.opacity));
  const [draftOpacity, setDraftOpacity] = React.useState(committedOpacity);

  React.useEffect(() => {
    setDraftOpacity(committedOpacity);
  }, [committedOpacity]);

  function commitOpacity(nextDraft = draftOpacity): void {
    const trimmedDraft = nextDraft.trim();

    if (trimmedDraft === "" || !Number.isFinite(Number.parseFloat(trimmedDraft))) {
      setDraftOpacity(committedOpacity);
      return;
    }

    const nextOpacity = normalizeStopOpacity(trimmedDraft);

    setDraftOpacity(String(nextOpacity));

    if (nextOpacity !== parseStopOpacity(stop.opacity)) {
      onOpacityChange(nextOpacity);
    }
  }

  return (
    <InputGroup className="w-14 flex-none rounded-l-none [&:not(:focus-within):hover]:!border-[color:color-mix(in_oklab,var(--border)_20%,transparent)] [&:not(:focus-within):hover]:text-[color:var(--foreground)]">
      <InputGroupInput
        aria-label={`${stopLabel} opacity`}
        autoComplete="off"
        className="pl-[5px] pr-1 text-right font-mono"
        inputMode="numeric"
        name={`${stopName}-opacity`}
        onBlur={() => commitOpacity()}
        onChange={(event) => setDraftOpacity(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commitOpacity(event.currentTarget.value);
            event.currentTarget.blur();
            return;
          }

          if (event.key === "Escape") {
            event.preventDefault();
            setDraftOpacity(committedOpacity);
            event.currentTarget.blur();
          }
        }}
        type="text"
        value={draftOpacity}
      />
      <InputGroupAddon align="inline-end" className="pr-1.5 pl-0">
        <InputGroupText className="group-hover/input-group:text-[color:var(--foreground)]">
          %
        </InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}

function getStopPositionInputValue(position: string): string {
  return String(Math.round(parseStopPosition(position) * 100));
}

function getNormalizedStopPositionFromInputValue(value: string): string | null {
  const parsedValue = Number.parseFloat(value);

  if (!Number.isFinite(parsedValue)) {
    return null;
  }

  return formatStopPosition(parsedValue / 100);
}

function GradientStopPositionInput({
  onPositionChange,
  stop,
  stopLabel,
  stopName,
}: {
  onPositionChange: (nextPosition: string) => void;
  stop: IndexedGradientStop;
  stopLabel: string;
  stopName: string;
}): React.JSX.Element {
  const committedPosition = formatStopPosition(parseStopPosition(stop.position));
  const committedInputValue = getStopPositionInputValue(stop.position);
  const [draftValue, setDraftValue] = React.useState(committedInputValue);
  const skipNextBlurCommitRef = React.useRef(false);

  React.useEffect(() => {
    setDraftValue(committedInputValue);
  }, [committedInputValue]);

  function commitPosition(nextValue = draftValue): void {
    const nextPosition = getNormalizedStopPositionFromInputValue(nextValue);

    if (nextPosition === null) {
      setDraftValue(committedInputValue);
      return;
    }

    setDraftValue(getStopPositionInputValue(nextPosition));

    if (nextPosition !== committedPosition) {
      onPositionChange(nextPosition);
    }
  }

  return (
    <InputGroup className="min-w-0">
      <InputGroupInput
        aria-label={`${stopLabel} position`}
        autoComplete="off"
        className="pl-[5px] pr-1 text-left font-mono"
        inputMode="numeric"
        name={`${stopName}-position`}
        onBlur={() => {
          if (skipNextBlurCommitRef.current) {
            skipNextBlurCommitRef.current = false;
            return;
          }

          commitPosition();
        }}
        onChange={(event) => setDraftValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commitPosition(event.currentTarget.value);
            skipNextBlurCommitRef.current = true;
            event.currentTarget.blur();
          }

          if (event.key === "Escape") {
            event.preventDefault();
            setDraftValue(committedInputValue);
            skipNextBlurCommitRef.current = true;
            event.currentTarget.blur();
          }
        }}
        type="text"
        value={draftValue}
      />
      <InputGroupAddon align="inline-end" className="pr-1.5 pl-0">
        <InputGroupText className="group-hover/input-group:text-[color:var(--foreground)]">
          %
        </InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}

function GradientStopRowSelectionSurface({
  isSelected,
}: {
  isSelected: boolean;
}): React.JSX.Element {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute -inset-[5px] rounded-[7px] opacity-0 data-[selected=true]:opacity-100",
        selectedItemSurfaceClassName,
      )}
      data-selected={isSelected}
      data-slot="gradient-stop-row-surface"
    />
  );
}

function GradientStopRow({
  canRemove,
  isSelected,
  onColorChange,
  onOpacityChange,
  onPositionChange,
  onRemove,
  onSelect,
  stop,
}: {
  canRemove: boolean;
  isSelected: boolean;
  onColorChange: (nextColor: string) => void;
  onOpacityChange: (nextOpacity: number) => void;
  onPositionChange: (nextPosition: string) => void;
  onRemove: () => void;
  onSelect: () => void;
  stop: IndexedGradientStop;
}): React.JSX.Element {
  const stopLabel = `Stop ${stop.originalIndex + 1}`;
  const stopName = `gradient-stop-${stop.originalIndex + 1}`;

  function selectAndChangeColor(nextColor: string): void {
    onSelect();
    onColorChange(nextColor);
  }

  function selectAndChangeOpacity(nextOpacity: number): void {
    onSelect();
    onOpacityChange(nextOpacity);
  }

  function selectAndChangePosition(nextPosition: string): void {
    onSelect();
    onPositionChange(nextPosition);
  }

  return (
    <Field
      className="min-w-0 rounded-none p-0"
      data-selected={isSelected}
      onFocusCapture={onSelect}
      onPointerDownCapture={onSelect}
      orientation="horizontal"
    >
      <div className="min-w-0 flex-1 py-1" data-slot="gradient-stop-row-gutter">
        <div className="relative min-w-0" data-slot="gradient-stop-row-content">
          <GradientStopRowSelectionSurface isSelected={isSelected} />
          <div
            className="relative grid min-w-0 grid-cols-[3.5rem_minmax(0,1fr)_1.5rem] items-center gap-[6px]"
            data-slot="gradient-stop-row-grid"
          >
            <GradientStopPositionInput
              onPositionChange={selectAndChangePosition}
              stop={stop}
              stopLabel={stopLabel}
              stopName={stopName}
            />
            <GradientStopColorControls
              onColorChange={selectAndChangeColor}
              onOpacityChange={selectAndChangeOpacity}
              stop={stop}
              stopLabel={stopLabel}
              stopName={stopName}
            />
            <Button
              aria-label={`Remove ${stopLabel.toLowerCase()}`}
              disabled={!canRemove}
              onClick={onRemove}
              size="icon-sm"
              type="button"
              variant="ghost"
            >
              <MinusIcon />
            </Button>
          </div>
        </div>
      </div>
    </Field>
  );
}

export function GradientStopsList({
  onAdd,
  onColorChange,
  onOpacityChange,
  onPositionChange,
  onRemove,
  onSelect,
  selectedIndex,
  stops,
}: {
  onAdd: () => void;
  onColorChange: (index: number, nextColor: string) => void;
  onOpacityChange: (index: number, nextOpacity: number) => void;
  onPositionChange: (index: number, nextPosition: string) => void;
  onRemove: (index: number) => void;
  onSelect: (index: number) => void;
  selectedIndex: number | null;
  stops: readonly IndexedGradientStop[];
}): React.JSX.Element {
  const canAdd = stops.length < maxGradientStops;
  const canRemove = stops.length > minGradientStops;

  return (
    <div
      className="flex min-w-0 flex-col gap-1"
      data-slot="gradient-stops-list"
    >
      <GradientStopsHeader canAdd={canAdd} onAdd={onAdd} />
      <div
        className="flex min-w-0 flex-col gap-[2px]"
        data-slot="gradient-stops-list-rows"
      >
        {stops.map((stop) => (
          <GradientStopRow
            canRemove={canRemove}
            isSelected={selectedIndex === stop.originalIndex}
            key={stop.originalIndex}
            onColorChange={(nextColor) =>
              onColorChange(stop.originalIndex, nextColor)
            }
            onOpacityChange={(nextOpacity) =>
              onOpacityChange(stop.originalIndex, nextOpacity)
            }
            onPositionChange={(nextPosition) =>
              onPositionChange(stop.originalIndex, nextPosition)
            }
            onRemove={() => onRemove(stop.originalIndex)}
            onSelect={() => onSelect(stop.originalIndex)}
            stop={stop}
          />
        ))}
      </div>
    </div>
  );
}


=== PATH: toolcraft-main\examples\editorial-pattern-studio\src\toolcraft\runtime\state\types.ts ===
import type {
  ToolcraftCanvasSize,
  ToolcraftFileDropAssetKind,
  ResolvedToolcraftAppSchema,
} from "../schema/types";

export type ToolcraftCommand =
  | {
      history?: ToolcraftHistoryMode;
      historyGroup?: string;
      label?: string;
      target: string;
      type: "controls.setValue";
      value: unknown;
    }
  | { type: "controls.apply" }
  | { type: "controls.reset" }
  | { label?: string; targets: string[]; type: "controls.resetTargets" }
  | { insertIndex?: number; layer?: ToolcraftLayerDraft; type: "layers.add" }
  | { layerId: string; type: "layers.delete" }
  | { layerIds: string[]; parentGroupId: string | null; type: "layers.moveToGroup" }
  | { layerId: string; type: "layers.select" }
  | { layerId: string; name: string; type: "layers.rename" }
  | { layerId: string; type: "layers.toggleCollapsed" }
  | { layerId: string; type: "layers.toggleVisibility" }
  | { layers: ToolcraftLayer[]; selectedLayerId?: string | null; type: "layers.reorder" }
  | { delta: ToolcraftPoint; type: "canvas.panBy" }
  | { offset: ToolcraftPoint; type: "canvas.setOffset" }
  | { size: ToolcraftCanvasSize; type: "canvas.setSize" }
  | { type: "canvas.center" }
  | { type: "canvas.zoomIn" }
  | { type: "canvas.zoomOut" }
  | { type: "canvas.zoomReset" }
  | { offset: ToolcraftPoint; type: "canvas.setViewport"; zoom: number }
  | {
      offset: ToolcraftPanelState["offset"];
      panelId: ToolcraftPanelId;
      type: "panels.setOffset";
    }
  | {
      hidden: boolean;
      panelId: ToolcraftPanelId;
      type: "panels.setHidden";
    }
  | { panelId: ToolcraftPanelId; type: "panels.resetOffset" }
  | {
      asset: Omit<ToolcraftMediaAsset, "id" | "layerId"> & {
        id?: string;
        layerId?: string;
        layerName?: string;
      };
      replaceExisting?: boolean;
      type: "media.import";
    }
  | { mediaId: string; type: "media.delete" }
  | { mediaIds: string[]; type: "media.reorder" }
  | {
      mediaId: string;
      operation: ToolcraftMediaTransformOperation;
      type: "media.transform";
    }
  | { currentTimeSeconds: number; type: "timeline.setCurrentTime" }
  | { durationSeconds: number; type: "timeline.setDuration" }
  | { expanded: boolean; type: "timeline.setExpanded" }
  | { isPlaying: boolean; type: "timeline.setPlaying" }
  | { type: "timeline.toggleExpanded" }
  | { type: "timeline.togglePlayback" }
  | { type: "timeline.toggleLoop" }
  | { keyframeId: string | null; type: "timeline.selectKeyframe" }
  | { keyframeId: string; type: "timeline.deleteKeyframe" }
  | { controlId: string; type: "timeline.deleteControlKeyframes" }
  | {
      controlId: string;
      controlLabel: string;
      timeSeconds?: number;
      type: "timeline.toggleControlKeyframes";
      value: unknown;
      valueLabel: string;
    }
  | {
      controlId: string;
      controlLabel: string;
      timeSeconds?: number;
      type: "timeline.upsertControlKeyframe";
      value: unknown;
      valueLabel: string;
    }
  | { keyframeId: string; timeSeconds: number; type: "timeline.moveKeyframe" }
  | {
      easing: ToolcraftTimelineKeyframeEasing;
      keyframeId: string;
      type: "timeline.changeKeyframeEasing";
    }
  | { type: "history.undo" }
  | { type: "history.redo" };

export const toolcraftRuntimeCommandTypes = [
  "controls.setValue",
  "controls.apply",
  "controls.reset",
  "controls.resetTargets",
  "layers.add",
  "layers.delete",
  "layers.moveToGroup",
  "layers.select",
  "layers.rename",
  "layers.toggleCollapsed",
  "layers.toggleVisibility",
  "layers.reorder",
  "canvas.panBy",
  "canvas.setOffset",
  "canvas.setSize",
  "canvas.center",
  "canvas.zoomIn",
  "canvas.zoomOut",
  "canvas.zoomReset",
  "canvas.setViewport",
  "panels.setOffset",
  "panels.setHidden",
  "panels.resetOffset",
  "media.import",
  "media.delete",
  "media.reorder",
  "media.transform",
  "timeline.setCurrentTime",
  "timeline.setDuration",
  "timeline.setExpanded",
  "timeline.setPlaying",
  "timeline.toggleExpanded",
  "timeline.togglePlayback",
  "timeline.toggleLoop",
  "timeline.selectKeyframe",
  "timeline.deleteKeyframe",
  "timeline.deleteControlKeyframes",
  "timeline.toggleControlKeyframes",
  "timeline.upsertControlKeyframe",
  "timeline.moveKeyframe",
  "timeline.changeKeyframeEasing",
  "history.undo",
  "history.redo",
] as const satisfies readonly ToolcraftCommand["type"][];

export type ToolcraftPoint = {
  x: number;
  y: number;
};

export type ToolcraftCanvasState = {
  offset: ToolcraftPoint;
  size: ToolcraftCanvasSize;
  zoom: number;
};

export type ToolcraftLayerKind = "group" | "layer";

export type ToolcraftLayer = {
  collapsed?: boolean;
  displayName?: string;
  id: string;
  kind?: ToolcraftLayerKind;
  name: string;
  parentGroupId?: string;
  visible: boolean;
};

export type ToolcraftLayerDraft = {
  collapsed?: boolean;
  displayName?: string;
  id?: string;
  kind?: ToolcraftLayerKind;
  name?: string;
  parentGroupId?: string;
  visible?: boolean;
};

export type ToolcraftMediaAsset = {
  assetKind?: ToolcraftFileDropAssetKind;
  dataUrl: string;
  fileName: string;
  id: string;
  layerId: string;
  mimeType: string;
  position: ToolcraftPoint;
  size?: ToolcraftCanvasSize;
  sourceTarget?: string;
  transform?: ToolcraftMediaTransform;
};

export type ToolcraftMediaTransform = {
  flipHorizontal?: boolean;
  flipVertical?: boolean;
  rotationDeg?: 0 | 90 | 180 | 270;
};

export type ToolcraftMediaTransformOperation =
  | "flip-horizontal"
  | "flip-vertical"
  | "rotate-left"
  | "rotate-right";

export type ToolcraftHistoryPatch = {
  after: Record<string, unknown>;
  before: Record<string, unknown>;
  group?: string;
  label: string;
};

export type ToolcraftHistoryMode = "merge" | "record" | "skip";

export type ToolcraftTimelineBezierControlPoints = [number, number, number, number];

export type ToolcraftTimelineKeyframeEasing =
  | {
      controlPoints: ToolcraftTimelineBezierControlPoints;
      type: "bezier";
    }
  | {
      type: "step";
    };

export type ToolcraftTimelineKeyframe = {
  controlId: string;
  controlLabel: string;
  easing?: ToolcraftTimelineKeyframeEasing;
  id: string;
  timeSeconds: number;
  value?: unknown;
  valueLabel: string;
};

export type ToolcraftTimelineKeyframeGroup = {
  controlId: string;
  keyframes: ToolcraftTimelineKeyframe[];
  label: string;
};

export type ToolcraftTimelineState = {
  currentTimeSeconds: number;
  durationSeconds: number;
  expanded: boolean;
  isLooping: boolean;
  isPlaying: boolean;
  keyframeGroups: ToolcraftTimelineKeyframeGroup[];
  selectedKeyframeId: string | null;
};

export type ToolcraftPanelId = "controls" | "layers" | "timeline" | "toolbar";

export type ToolcraftPanelState = {
  collapsed?: boolean;
  extended?: boolean;
  hidden?: boolean;
  offset: { x: number; y: number };
};

export type ToolcraftState = {
  canvas: ToolcraftCanvasState;
  defaults: Record<string, unknown>;
  history: {
    redo: ToolcraftHistoryPatch[];
    undo: ToolcraftHistoryPatch[];
  };
  layers: ToolcraftLayer[];
  mediaAssets: ToolcraftMediaAsset[];
  panels: Record<ToolcraftPanelId, ToolcraftPanelState>;
  schema: ResolvedToolcraftAppSchema;
  selectedLayerId: string | null;
  timeline: ToolcraftTimelineState;
  values: Record<string, unknown>;
};

export type ToolcraftInitialState = {
  canvas?: Partial<ToolcraftCanvasState>;
  layers?: ToolcraftLayer[];
  mediaAssets?: ToolcraftMediaAsset[];
  panels?: Partial<Record<ToolcraftPanelId, Partial<ToolcraftPanelState>>>;
  selectedLayerId?: string | null;
  timeline?: Partial<ToolcraftTimelineState>;
  values?: Record<string, unknown>;
};


=== PATH: toolcraft-main\examples\studio-room\src\section\components\pages\home\studio-room-inner-grid.ts ===
export type StudioRoomInnerGridLines = {
  horizontal: number[];
  vertical: number[];
};

export type StudioRoomInnerGridMaskStop = {
  alpha: number;
  offset: number;
};

export type StudioRoomInnerGridMaskDepths = {
  depthX: number;
  depthY: number;
};

const VIEWBOX_SIZE = 1000;

function resolveInteriorFractions(divisions: number) {
  return Array.from({ length: Math.max(0, divisions - 1) }, (_, index) => (index + 1) / divisions);
}

export function resolveInnerGridLines(columns: number, rows: number): StudioRoomInnerGridLines {
  return {
    horizontal: resolveInteriorFractions(rows),
    vertical: resolveInteriorFractions(columns),
  };
}

export function resolveInnerGridMaskStops(
  falloff: number,
  stopCount = 6,
): StudioRoomInnerGridMaskStop[] {
  const count = Math.max(2, Math.round(stopCount));

  return Array.from({ length: count }, (_, index) => {
    const offset = index / (count - 1);
    return { alpha: (1 - offset) ** falloff, offset };
  });
}

export function resolveInnerGridMaskDepths(
  panelWidth: number,
  panelHeight: number,
  depthPercent: number,
): StudioRoomInnerGridMaskDepths {
  const width = Number.isFinite(panelWidth) && panelWidth > 0 ? panelWidth : VIEWBOX_SIZE;
  const height = Number.isFinite(panelHeight) && panelHeight > 0 ? panelHeight : VIEWBOX_SIZE;
  const depth = Number.isFinite(depthPercent) ? Math.max(0, depthPercent) : 0;
  const physicalDepth = Math.min(width, height) * (depth / 100);

  return {
    depthX: (physicalDepth / width) * VIEWBOX_SIZE,
    depthY: (physicalDepth / height) * VIEWBOX_SIZE,
  };
}


=== PATH: toolcraft-main\examples\polar-signals\src\app\app-acceptance.ts ===
import {
  getToolcraftControlKeyframeCapability,
  type ResolvedToolcraftAppSchema,
} from "@/toolcraft/runtime";

import { getRequiredToolcraftControlPartCoverage } from "./acceptance/control-parts";
export type { ToolcraftExportRequestEvidence } from "./acceptance/types";
export {
  getToolcraftApplicabilitySelectorDomain,
  getToolcraftControlApplicabilityErrors,
  type ToolcraftApplicabilitySelectorDomain,
  type ToolcraftApplicabilitySelectorValue,
} from "./acceptance/control-applicability";
export {
  getToolcraftApplicabilityRequirementId,
  getToolcraftControlApplicabilityCases,
  type ToolcraftControlApplicabilityCase,
} from "./acceptance/control-applicability-cases";
import {
  createToolcraftFeatureVerificationSelection,
  type ToolcraftFeatureVerificationSelection,
  type ToolcraftFeatureVerificationRequest,
} from "./acceptance/feature-verification-selection";
import {
  getToolcraftControlOrder as getToolcraftControlOrderForSchema,
  getToolcraftControlOrderTargets as getToolcraftControlOrderTargetsForSchema,
  inferToolcraftControlOrderRole,
} from "./acceptance/control-order";
import type {
  ToolcraftAcceptanceEvidence,
  ToolcraftAnimationIntent,
  ToolcraftAutonomousAnimationCoverage,
  ToolcraftBuiltInControlType,
  ToolcraftBuiltInFitCheck,
  ToolcraftBackgroundOutputCoverage,
  ToolcraftCanvasSizingCoverage,
  ToolcraftComponentAcceptance,
  ToolcraftControlOrderItem,
  ToolcraftControlPartCoverage,
  ToolcraftControlSectionInventoryEntry,
  ToolcraftFiniteSelectorInventoryEntry,
  ToolcraftCustomControlCoverage,
  ToolcraftExportArtifactCoverage,
  ToolcraftLayerCoverage,
  ToolcraftInteractionCapability,
  ToolcraftInteractionEvidenceSource,
  ToolcraftInteractionOwnershipEntry,
  ToolcraftInteractionSurface,
  ToolcraftInfinityCanvasCoverage,
  ToolcraftMediaLifecycleCoverage,
  ToolcraftModelImportCoverage,
  ToolcraftOrientationGizmoCoverage,
  ToolcraftMotionReferenceBehavior,
  ToolcraftMotionReferenceCoverage,
  ToolcraftMotionReferenceEvent,
  ToolcraftMotionReferenceEvidence,
  ToolcraftMotionReferenceEvidenceEvent,
  ToolcraftMotionReferenceInput,
  ToolcraftMotionReferenceOrdinalFrame,
  ToolcraftMotionReferencePhase,
  ToolcraftMotionReferenceSourceKind,
  ToolcraftMotionReferenceStudy,
  ToolcraftMotionReferenceTimedFrame,
  ToolcraftMotionReferenceTimingClaim,
  ToolcraftMotionReferenceTimingMode,
  ToolcraftPersistenceCoverage,
  ToolcraftProductReadiness,
  ToolcraftReferenceCoverage,
  ToolcraftReferenceFeatureInventoryItem,
  ToolcraftReferenceFeatureStatus,
  ToolcraftReferenceInput,
  ToolcraftReferenceStudyEvidence,
  ToolcraftReferenceStudyStatus,
  ToolcraftReferenceTimelineContract,
  ToolcraftReferenceTimelineCoverage,
  ToolcraftReferenceTimelineMode,
  ToolcraftRenderScaleCoverage,
  ToolcraftRenderScaleState,
  ToolcraftSettingsTransferCoverage,
  ToolcraftSelectionScopeCoverage,
  ToolcraftTimelineLoopDurationIntent,
  ToolcraftTimelineLoopDurationSource,
  ToolcraftTimelinePlaybackCoverage,
  ToolcraftTransferMode,
  ToolcraftViewInteractionAuthority,
  ToolcraftViewInteractionIntent,
  ToolcraftVisibleControl,
} from "./acceptance/types";
import { TOOLCRAFT_REQUIRED_MODEL_IMPORT_COVERAGE } from "./acceptance/types";
import {
  collectToolcraftVisibleAcceptanceControls,
  validateToolcraftAcceptanceDiagnostics as validateToolcraftAcceptanceDiagnosticsInput,
  validateToolcraftAcceptanceCoverage as validateToolcraftAcceptanceInput,
  type ToolcraftAcceptanceValidationInput,
} from "./acceptance/validate-coverage";
import type { ToolcraftAcceptanceDiagnostic } from "./acceptance/validation-pipeline";
import {
  appAcceptance,
  appControlSectionInventory,
  appProductReadiness,
  appTransferMode,
} from "./app-acceptance-data";
import { appSchema } from "./app-schema";

export {
  createToolcraftFeatureVerificationSelection,
  getRequiredToolcraftControlPartCoverage,
  inferToolcraftControlOrderRole,
  appAcceptance,
  appControlSectionInventory,
  appProductReadiness,
  appTransferMode,
  TOOLCRAFT_REQUIRED_MODEL_IMPORT_COVERAGE,
};
export type {
  ToolcraftAcceptanceEvidence,
  ToolcraftAcceptanceDiagnostic,
  ToolcraftAnimationIntent,
  ToolcraftAutonomousAnimationCoverage,
  ToolcraftBuiltInControlType,
  ToolcraftBuiltInFitCheck,
  ToolcraftBackgroundOutputCoverage,
  ToolcraftCanvasSizingCoverage,
  ToolcraftComponentAcceptance,
  ToolcraftControlOrderItem,
  ToolcraftControlPartCoverage,
  ToolcraftControlSectionInventoryEntry,
  ToolcraftFiniteSelectorInventoryEntry,
  ToolcraftCustomControlCoverage,
  ToolcraftExportArtifactCoverage,
  ToolcraftFeatureVerificationRequest,
  ToolcraftFeatureVerificationSelection,
  ToolcraftLayerCoverage,
  ToolcraftInteractionCapability,
  ToolcraftInteractionEvidenceSource,
  ToolcraftInteractionOwnershipEntry,
  ToolcraftInteractionSurface,
  ToolcraftInfinityCanvasCoverage,
  ToolcraftMediaLifecycleCoverage,
  ToolcraftModelImportCoverage,
  ToolcraftOrientationGizmoCoverage,
  ToolcraftMotionReferenceBehavior,
  ToolcraftMotionReferenceCoverage,
  ToolcraftMotionReferenceEvent,
  ToolcraftMotionReferenceEvidence,
  ToolcraftMotionReferenceEvidenceEvent,
  ToolcraftMotionReferenceInput,
  ToolcraftMotionReferenceOrdinalFrame,
  ToolcraftMotionReferencePhase,
  ToolcraftMotionReferenceSourceKind,
  ToolcraftMotionReferenceStudy,
  ToolcraftMotionReferenceTimedFrame,
  ToolcraftMotionReferenceTimingClaim,
  ToolcraftMotionReferenceTimingMode,
  ToolcraftPersistenceCoverage,
  ToolcraftProductReadiness,
  ToolcraftReferenceCoverage,
  ToolcraftReferenceFeatureInventoryItem,
  ToolcraftReferenceFeatureStatus,
  ToolcraftReferenceInput,
  ToolcraftReferenceStudyEvidence,
  ToolcraftReferenceStudyStatus,
  ToolcraftReferenceTimelineContract,
  ToolcraftReferenceTimelineCoverage,
  ToolcraftReferenceTimelineMode,
  ToolcraftRenderScaleCoverage,
  ToolcraftRenderScaleState,
  ToolcraftSettingsTransferCoverage,
  ToolcraftSelectionScopeCoverage,
  ToolcraftTimelineLoopDurationIntent,
  ToolcraftTimelineLoopDurationSource,
  ToolcraftTimelinePlaybackCoverage,
  ToolcraftTransferMode,
  ToolcraftViewInteractionAuthority,
  ToolcraftViewInteractionIntent,
  ToolcraftVisibleControl,
};

export function createToolcraftFeaturePlanFromCurrentApp(
  request: ToolcraftFeatureVerificationRequest,
): ToolcraftFeatureVerificationSelection {
  return createToolcraftFeatureVerificationSelection({
    acceptance: appAcceptance,
    request,
    schema: appSchema,
    sectionInventory: appControlSectionInventory,
  });
}

export function validateToolcraftAcceptanceDiagnostics(
  input: ToolcraftAcceptanceValidationInput,
): ToolcraftAcceptanceDiagnostic[] {
  return validateToolcraftAcceptanceDiagnosticsInput(input);
}

export function collectToolcraftVisibleControls(
  schema: ResolvedToolcraftAppSchema = appSchema,
): ToolcraftVisibleControl[] {
  return collectToolcraftVisibleAcceptanceControls(schema);
}

export function collectToolcraftKeyframeableControls(
  schema: ResolvedToolcraftAppSchema = appSchema,
): ToolcraftVisibleControl[] {
  return collectToolcraftVisibleControls(schema).filter(
    ({ control }) => getToolcraftControlKeyframeCapability(control).capable,
  );
}

export function getToolcraftControlOrder(
  schema: ResolvedToolcraftAppSchema = appSchema,
): ToolcraftControlOrderItem[] {
  return getToolcraftControlOrderForSchema(schema);
}

export function getToolcraftControlOrderTargets(
  schema: ResolvedToolcraftAppSchema = appSchema,
): string[] {
  return getToolcraftControlOrderTargetsForSchema(schema);
}

function isToolcraftAcceptanceValidationInput(
  value: ToolcraftAcceptanceValidationInput | ResolvedToolcraftAppSchema,
): value is ToolcraftAcceptanceValidationInput {
  return (
    "acceptance" in value &&
    "productReadiness" in value &&
    "schema" in value &&
    "sectionInventory" in value &&
    "transferMode" in value
  );
}

export function validateToolcraftAcceptanceCoverage(
  input: ToolcraftAcceptanceValidationInput,
): string[];
export function validateToolcraftAcceptanceCoverage(
  schema?: ResolvedToolcraftAppSchema,
  acceptance?: readonly ToolcraftComponentAcceptance[],
  transferMode?: ToolcraftTransferMode,
  sectionInventory?: readonly ToolcraftControlSectionInventoryEntry[],
  productReadiness?: ToolcraftProductReadiness,
): string[];
export function validateToolcraftAcceptanceCoverage(
  inputOrSchema: ToolcraftAcceptanceValidationInput | ResolvedToolcraftAppSchema = appSchema,
  acceptance: readonly ToolcraftComponentAcceptance[] = appAcceptance,
  transferMode: ToolcraftTransferMode = appTransferMode,
  sectionInventory: readonly ToolcraftControlSectionInventoryEntry[] =
    appControlSectionInventory,
  productReadiness: ToolcraftProductReadiness = appProductReadiness,
): string[] {
  const input = isToolcraftAcceptanceValidationInput(inputOrSchema)
    ? inputOrSchema
    : {
        acceptance,
        productReadiness,
        schema: inputOrSchema,
        sectionInventory,
        transferMode,
      };

  return validateToolcraftAcceptanceInput(input);
}

export function validateProductAcceptanceCoverage(): string[] {
  return validateToolcraftAcceptanceCoverage({
    acceptance: appAcceptance,
    productReadiness: appProductReadiness,
    schema: appSchema,
    sectionInventory: appControlSectionInventory,
    transferMode: appTransferMode,
  });
}


=== PATH: toolcraft-main\examples\neon-globe\e2e\performance-model-import-appearance-fixture-support.ts ===
import type {
  ToolcraftModelBrowserFixture,
  ToolcraftModelBrowserFixtureFile,
} from "./performance-model-import-fixtures";

export function file(
  name: string,
  mimeType: string,
  bytes: Uint8Array,
): ToolcraftModelBrowserFixtureFile {
  return Object.freeze({
    buffer: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    mimeType,
    name,
  });
}

export function fixture(
  format: ToolcraftModelBrowserFixture["format"],
  encoding: ToolcraftModelBrowserFixture["encoding"],
  files: readonly ToolcraftModelBrowserFixtureFile[],
): ToolcraftModelBrowserFixture {
  return Object.freeze({
    encoding,
    files: Object.freeze([...files]),
    format,
    observed: Object.freeze({
      bundleFiles: files.length,
      sourceBytes: files.reduce((total, entry) => total + entry.buffer.byteLength, 0),
    }),
  });
}


=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\runtime\react\canvas\use-canvas-wheel-gestures.ts ===
"use client";
import * as React from "react";
import type { ToolcraftExternalStore } from "../../state/toolcraft-external-store";
import {
  createCanvasNavigationController,
  type CanvasNavigationInput,
} from "./canvas-navigation-controller";

export function useCanvasWheelGestures(
  store: ToolcraftExternalStore,
  viewportRef: React.RefObject<HTMLDivElement | null>,
) {
  const controller = React.useRef<ReturnType<typeof createCanvasNavigationController> | null>(null);
  const commitPendingWheel = React.useCallback(() => controller.current?.commit(), []);
  const handleViewportInput = React.useCallback(
    (input: CanvasNavigationInput) => controller.current?.input(input),
    [],
  );
  React.useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const owner = createCanvasNavigationController(store, viewport);
    controller.current = owner;
    const options: AddEventListenerOptions = { capture: true, passive: false };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const zoom = event.ctrlKey || event.metaKey;
      if (
        event.target instanceof HTMLIFrameElement &&
        !zoom &&
        event.target.dataset.toolcraftDocumentScroll !== "canvas"
      )
        return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
      owner.input({
        type: "wheel",
        clientX: event.clientX,
        clientY: event.clientY,
        deltaX: event.deltaX * unit,
        deltaY: event.deltaY * unit,
        zoom,
      });
    };
    const pinch = (event: Event) => {
      event.preventDefault();
      const native = event as Event & { clientX?: number; clientY?: number; scale?: number };
      const rect = viewport.getBoundingClientRect();
      owner.input({
        type: "gesture",
        phase: event.type.slice(7) as "start" | "change" | "end",
        clientX: native.clientX ?? rect.left + rect.width / 2,
        clientY: native.clientY ?? rect.top + rect.height / 2,
        scale: native.scale ?? 1,
      });
    };
    viewport.addEventListener("wheel", wheel, options);
    viewport.addEventListener("gesturestart", pinch, options);
    viewport.addEventListener("gesturechange", pinch, options);
    viewport.ownerDocument.addEventListener("gestureend", pinch, options);
    return () => {
      viewport.removeEventListener("wheel", wheel, options);
      viewport.removeEventListener("gesturestart", pinch, options);
      viewport.removeEventListener("gesturechange", pinch, options);
      viewport.ownerDocument.removeEventListener("gestureend", pinch, options);
      owner.commit();
      controller.current = null;
    };
  }, [store, viewportRef]);
  return { commitPendingWheel, handleViewportInput };
}


=== PATH: toolcraft-main\examples\editorial-pattern-studio\src\toolcraft\ui\components\composites\index.ts ===
"use client";

export * from "./accordion";
export * from "./alert";
export * from "./alert-dialog";
export * from "./aspect-ratio";
export * from "./avatar";
export * from "./badge";
export * from "./breadcrumb";
export * from "./card";
export * from "./combobox";
export * from "./command";
export * from "./context-menu";
export * from "./dialog";
export * from "./dropdown-menu";
export * from "./empty";
export * from "./hover-card";
export * from "./menubar";
export * from "./navigation-menu";
export * from "./pagination";
export * from "./progress";
export * from "./radio-group";
export * from "./resizable";
export * from "./sheet";
export * from "./sidebar";
export * from "./sidebar-structural";
export * from "./sonner";
export * from "./spinner";
export * from "./table";
export * from "./tabs";


=== PATH: hallmark-main\skills\hallmark\scripts\fixtures\exemplars\playful.html ===
<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Boiler Room, Hull: this month’s gigs and tickets</title>
<meta name="description" content="The Boiler Room is a 200-capacity music venue in Hull. Doors 7pm, first band 8pm. This month’s gigs and tickets.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anybody:wdth,wght@100..150,900&family=Archivo:wght@400;600&family=Archivo+Narrow:wght@600&display=swap" rel="stylesheet">
<style>
/* Hallmark · job: visit · shape: Photographic · genre: playful · theme: Overprint (by request)
 * hero: Poster · nav: slab, the ink bar with the wordmark in stock colour, three links and a knocked-out Tickets outline · footer: mast, the wordmark across the container over the bar rule · imagery: photographs, library 6, mono pulled through one pass each · signature: the bill knocked out of a gig photograph printed in the orange pass · overprint: newsprint
 * axes: light/grotesk-heavy/cool · posture: full-palette · contrast: pass · fold: pass · v2.0.0 */
/* Hallmark · pre-emit critique: P4 H5 E4 S4 R4 V4 · weakest: S, the brief names no acts, so the listing is one honest slot and the photographs and the two times carry the night */
/* Hallmark · hero-review: in-thread · fix · 2 findings · 1 resolved 1 partial (the stage act is a laptop duo; the library holds no band shot with a dark foot, so the handoff asks for the venue's own) · finish-review: in-thread · fix · 1 finding · 1 resolved (the bill's room under the Poster raised to 96px) · gap: the two passes never cross on this page, so the moss shows nowhere */
:root {
  color-scheme: light;
  --space-3xs: 2px; --space-2xs: 4px; --space-xs: 8px; --space-sm: 12px; --space-md: 16px; --space-lg: 24px; --space-xl: 40px; --space-2xl: 64px; --space-3xl: 96px; --space-4xl: 144px;
  --text-xs: 0.8125rem; --text-sm: 0.875rem; --text-md: 1rem; --text-lg: 1.25rem; --text-xl: 1.5625rem; --text-2xl: 1.953rem; --text-3xl: 2.441rem;
  --text-display-s: clamp(2.25rem, 4vw + 0.5rem, 3.75rem); --text-display: clamp(2.75rem, 5vw + 1rem, 5.25rem);
  --text-section: clamp(2rem, 2.5vw + 1rem, 3.5rem); --text-title: clamp(1.25rem, 0.75vw + 0.875rem, 1.625rem); --text-lead: clamp(1.125rem, 0.35vw + 1rem, 1.375rem);
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1); --ease-in: cubic-bezier(0.7, 0, 0.84, 0); --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --dur-micro: 120ms; --dur-short: 220ms; --dur-long: 420ms;
  --color-error: oklch(52% 0.19 27); --color-success: oklch(50% 0.12 150);
  --container: 1440px; --gutter: 64px; --gap-columns: 32px; --section-gap-s: 120px; --section-gap: 144px; --section-gap-l: 176px;
  --z-base: 1; --z-raised: 10; --z-dropdown: 100; --z-sticky: 200; --z-sticky-nav: 300; --z-modal: 400; --z-toast: 500; --z-tooltip: 600;
  --color-paper: oklch(91.5% 0.014 92); --color-paper-2: oklch(88% 0.017 90); --color-paper-3: oklch(84% 0.02 88);
  --color-ink: oklch(17% 0.008 60); --color-ink-2: oklch(29% 0.01 60); --color-muted: oklch(43% 0.012 70);
  --color-rule: oklch(79% 0.02 85);
  --color-accent: oklch(69% 0.105 213); --color-accent-ink: oklch(17% 0.008 60); --color-focus: oklch(44% 0.1 220);
  --color-accent-2: oklch(72% 0.185 52); --color-accent-2-ink: oklch(17% 0.008 60);
  --color-mix: oklch(40% 0.106 129);
  --blend: multiply; --texture-opacity: 0.05;
  --font-display: "Anybody", ui-sans-serif, sans-serif; --font-body: "Archivo", ui-sans-serif, sans-serif;
  --font-outlier: "Archivo Narrow", ui-sans-serif, sans-serif;
  --radius-card: 0; --radius-pill: 0; --rule-hair: 1px; --rule-bar: 3px;
  --shadow-card: none;
  --tracking-display: -0.01em; --display-stretch: 140%;
}
*, *::before, *::after { box-sizing: border-box; }
html, body { overflow-x: clip; }
html { scrollbar-color: var(--color-muted) var(--color-paper); scroll-padding-top: var(--space-3xl); }
body { margin: 0; background: var(--color-paper); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-md); line-height: 1.55; -webkit-font-smoothing: antialiased; caret-color: var(--color-accent); }
::selection { background: color-mix(in oklab, var(--color-accent-2) 40%, transparent); }
:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; }
a { color: inherit; text-decoration-thickness: 1px; text-underline-offset: 0.16em; }
h1, h2, h3 { margin: 0; font-family: var(--font-display); font-weight: var(--display-weight, 700); font-synthesis: none; letter-spacing: var(--tracking-display); line-height: 1.05; overflow-wrap: break-word; min-width: 0; text-wrap: balance; }
h1 { max-width: 20ch; font-size: var(--text-display); } h2 { max-width: 30ch; font-size: var(--text-section); } h3 { max-width: 40ch; font-size: var(--text-title); line-height: 1.2; }
.lead { font-size: var(--text-lead); line-height: 1.45; max-width: 52ch; }
p { margin: 0; text-wrap: pretty; }
p:not([class]) { max-width: 65ch; }
img, video { max-width: 100%; height: auto; display: block; }
svg { display: block; }
[hidden] { display: none !important; }
button, input, select, textarea { font: inherit; }
.container { width: 100%; max-width: var(--container); margin-inline: auto; padding-inline: var(--gutter); box-sizing: border-box; }
.num, .figure, td.num { font-variant-numeric: tabular-nums; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
[data-slot] { position: relative; overflow: hidden; background: linear-gradient(160deg, var(--color-paper-2, var(--color-paper)), var(--color-paper-3, var(--color-paper))); }
[data-slot] > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: 1; }
[data-slot]:has(> img) > :not(img):not([data-keep]) { display: none !important; }
@media (max-width: 60rem) { :root { --gutter: 24px; --section-gap-s: 80px; --section-gap: 96px; --section-gap-l: 120px; } }
@media (max-width: 40rem) { :root { --gutter: 16px; --section-gap-s: 56px; --section-gap: 72px; --section-gap-l: 96px; --gap-columns: 16px; } }
@media (prefers-reduced-motion: reduce) { *:not(.keep-motion), *:not(.keep-motion)::before, *:not(.keep-motion)::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; } }
/* photographs: mono con=30 */
[data-slot] > img { filter: grayscale(1) contrast(1.3); }
:root {
  --nav-h: 72px;
  --text-bill: clamp(2.125rem, 6vw, 5.75rem);
  --grain: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 9 -4'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E");
}

h1, h2, h3 { font-weight: 900; font-stretch: var(--display-stretch); text-transform: uppercase; line-height: 1.02; }

/* the skip link */
.skip { position: absolute; left: var(--space-md); top: calc(-1 * var(--space-3xl)); z-index: var(--z-toast); padding: var(--space-xs) var(--space-md); background: var(--color-ink); color: var(--color-paper); }
.skip:focus-visible { top: var(--space-md); outline-color: var(--color-accent); }

/* controls: the pass-1 fill beside an inset ink outline; the press changes a fill at once */
.btn { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 var(--space-lg); border: 0; border-radius: 0; background: none; font: 600 var(--text-sm)/1 var(--font-outlier); text-transform: uppercase; text-decoration: none; white-space: nowrap; cursor: pointer; }
.btn--primary { background: var(--color-accent); color: var(--color-accent-ink); }
.btn--primary:hover { background: color-mix(in oklab, var(--color-accent) 78%, var(--color-ink)); }
.btn--primary:active { background: color-mix(in oklab, var(--color-accent) 62%, var(--color-ink)); }
.btn--secondary { box-shadow: inset 0 0 0 2px var(--color-ink); color: var(--color-ink); }
.btn--secondary:hover { background: var(--color-ink); color: var(--color-paper); }
.btn--secondary:active { background: var(--color-ink-2); color: var(--color-paper); }
.btn--knock { box-shadow: inset 0 0 0 2px var(--color-paper); color: var(--color-paper); }
.btn--knock:hover { background: var(--color-paper); color: var(--color-ink); }
.btn--knock:active { background: var(--color-paper-3); color: var(--color-ink); }
.btn:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; }
.btn:disabled, .btn[aria-disabled="true"] { opacity: 0.55; cursor: not-allowed; }

/* the two passes: flat fills, multiplied, a photograph pulled through one of them */
.pass-1 { background: var(--color-accent); color: var(--color-accent-ink); mix-blend-mode: var(--blend); }
.pass-2 { background: var(--color-accent-2); color: var(--color-accent-2-ink); mix-blend-mode: var(--blend); }
.pass-1 > img, .pass-2 > img { mix-blend-mode: var(--blend); }
.grain { isolation: isolate; }
.grain::after { content: ""; position: absolute; inset: 0; z-index: 2; pointer-events: none; opacity: var(--texture-opacity); background: var(--grain) 0 0 / 200px; }

/* nav: the slab */
.slab { background: var(--color-ink); color: var(--color-paper); }
.slab__inner { display: flex; align-items: center; justify-content: space-between; gap: var(--space-lg); min-height: var(--nav-h); }
.wordmark { font: 900 1.375rem/1 var(--font-display); font-stretch: var(--display-stretch); text-transform: uppercase; letter-spacing: var(--tracking-display); color: var(--color-paper); text-decoration: none; white-space: nowrap; }
.slab__nav { display: flex; align-items: center; gap: var(--space-xl); }
.slab__links { display: flex; gap: var(--space-lg); margin: 0; padding: 0; list-style: none; }
.slab__links a { font: 600 var(--text-sm)/1 var(--font-outlier); color: var(--color-paper); text-decoration: underline; text-decoration-color: transparent; text-decoration-thickness: 2px; text-underline-offset: 0.35em; white-space: nowrap; }
.slab__links a:hover { text-decoration-color: var(--color-accent); }
.slab :focus-visible, .hero :focus-visible, .wordmark:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 3px; }

/* hero: Poster, the bill knocked out to the stock over the photograph's darkest third */
.hero { position: relative; isolation: isolate; display: grid; align-items: end; min-height: calc(100dvh - var(--nav-h)); background: var(--color-ink); color: var(--color-paper); }
.hero__photo { position: absolute; inset: 0; margin: 0; z-index: 0; mix-blend-mode: normal; }
.hero__photo > img { object-position: 50% 40%; }
.hero__scrim { position: absolute; inset: 0; z-index: 1; pointer-events: none; background: linear-gradient(to top, color-mix(in oklab, var(--color-ink) 62%, transparent), transparent 58%); }
.hero__inner { position: relative; z-index: 3; display: grid; justify-items: start; gap: var(--space-lg); padding-block: var(--space-3xl); }
.hero__head { max-width: none; font-size: var(--text-bill); color: var(--color-paper); }
.hero__lead { max-width: 34ch; color: var(--color-paper); }
.hero__actions { display: flex; flex-wrap: wrap; gap: var(--space-sm); }

/* photographs: square, no frame, each printed through one pass */
.photo { position: relative; margin: 0; }
.photo--tall { aspect-ratio: 4 / 5; }
.photo--wide { aspect-ratio: 21 / 9; width: 100%; }
.photo--hull { aspect-ratio: 4 / 3; }
.caption { margin-top: var(--space-sm); font-size: var(--text-sm); color: var(--color-ink-2); }
.fill { padding: 0 0.25em; border: 1px dashed color-mix(in oklch, var(--color-muted) 70%, transparent); border-radius: 3px; color: var(--color-muted); -webkit-box-decoration-break: clone; box-decoration-break: clone; }

/* this month: the listing beside a photograph in the teal pass */
.listing { padding-top: var(--section-gap); }
.listing__grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); column-gap: var(--gap-columns); align-items: center; }
.listing__text { grid-column: 1 / 8; display: grid; justify-items: start; }
.listing__text .lead { margin-top: var(--space-md); max-width: 44ch; }
.listing__shot { grid-column: 8 / 13; margin: 0; }
.bill { width: 100%; margin-block: var(--space-2xl) var(--space-xl); border-collapse: collapse; border-top: var(--rule-bar) solid var(--color-ink); font-variant-numeric: tabular-nums; }
.bill th { padding: var(--space-sm) var(--space-md) var(--space-sm) 0; border-bottom: var(--rule-hair) solid var(--color-rule); font: 600 var(--text-sm)/1.2 var(--font-outlier); text-align: left; white-space: nowrap; }
.bill td { padding: var(--space-lg) 0; border-bottom: var(--rule-hair) solid var(--color-rule); }

/* the room: the stage before doors, full bleed, then the night in two */
.room { padding-top: var(--section-gap-l); }
.room h2 { margin-bottom: var(--space-2xl); }
.room__pair { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); column-gap: var(--gap-columns); margin-top: var(--space-2xl); }
.room__shot { margin: 0; }
.room__shot--doors { grid-column: 1 / 5; }
.room__shot--doors .photo { aspect-ratio: 6 / 7; }
.room__shot--band { grid-column: 5 / 13; }
.room__shot--band .photo { aspect-ratio: 16 / 9; }

/* hull: the photograph on the other side, the facts as a list under the bar rule */
.hull { padding-block: var(--section-gap) var(--section-gap-s); }
.hull__grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); column-gap: var(--gap-columns); align-items: center; }
.hull__grid > .photo { grid-column: 1 / 7; }
.hull__text { grid-column: 8 / 13; }
.facts { margin: var(--space-2xl) 0 0; border-top: var(--rule-bar) solid var(--color-ink); }
.facts > div { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: var(--space-md); padding-block: var(--space-md); border-bottom: var(--rule-hair) solid var(--color-rule); }
.facts dt { font: 600 var(--text-sm)/1.5 var(--font-outlier); }
.facts dd { margin: 0; }

/* tickets: the ink band, stock type, the on-sale field */
.tickets { padding-block: var(--section-gap-s); background: var(--color-ink); color: var(--color-paper); }
.tickets__grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); column-gap: var(--gap-columns); align-items: end; }
.tickets__text { grid-column: 1 / 8; }
.tickets__text .lead { margin-top: var(--space-md); max-width: 40ch; }
.onsale { grid-column: 8 / 13; }
.onsale label { display: block; margin-bottom: var(--space-xs); font: 600 var(--text-sm)/1.2 var(--font-outlier); }
.onsale__row { display: flex; gap: var(--space-xs); }
.onsale input { flex: 1; min-width: 0; min-height: 48px; padding: 0 var(--space-md); border: 0; border-radius: 0; background: var(--color-ink); color: var(--color-paper); box-shadow: inset 0 0 0 2px var(--color-paper); font: 400 var(--text-md) var(--font-body); outline: 2px solid transparent; outline-offset: 2px; }
.onsale input:focus-visible { outline-color: var(--color-accent); }
.onsale input[aria-invalid] { box-shadow: inset 0 0 0 2px var(--color-error); }
.onsale__help { min-height: 1lh; margin-top: var(--space-xs); font-size: var(--text-sm); color: var(--color-paper-3); }
.tickets :focus-visible { outline-color: var(--color-accent); }

/* footer: the mast */
.mast { padding-block: var(--section-gap-s) var(--space-2xl); }
.mast__word { margin: 0; font: 900 clamp(1.5rem, 6.85vw, 6.15rem)/1.02 var(--font-display); font-stretch: var(--display-stretch); text-transform: uppercase; letter-spacing: var(--tracking-display); white-space: nowrap; }
.mast__row { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--space-lg); margin-top: var(--space-lg); padding-top: var(--space-lg); border-top: var(--rule-bar) solid var(--color-ink); }
.mast__links { display: flex; flex-wrap: wrap; gap: var(--space-lg); margin: 0; padding: 0; list-style: none; }
.mast__links a { font: 600 var(--text-sm)/1.2 var(--font-outlier); text-decoration: underline; text-decoration-color: var(--color-accent); text-decoration-thickness: 2px; text-underline-offset: 0.3em; }
.mast__links a:hover { text-decoration-color: var(--color-ink); }
.mast__note { margin: 0; font-size: var(--text-sm); color: var(--color-ink-2); }
.mast__credits { max-width: none; margin: var(--space-xl) 0 0; font-size: var(--text-sm); line-height: 1.6; color: var(--color-ink-2); }
.mast__credits span { white-space: nowrap; }
.mast__credits a { color: inherit; text-decoration: underline; text-decoration-color: var(--color-rule); text-decoration-thickness: 1px; text-underline-offset: 0.2em; }
.mast__credits a:hover { text-decoration-color: var(--color-ink); }

@media (max-width: 60rem) {
  .slab__links { display: none; }
  .hero { min-height: calc(92dvh - var(--nav-h)); }
  .listing__text, .listing__shot, .hull__grid > .photo, .hull__text, .tickets__text, .onsale { grid-column: 1 / -1; }
  .listing__shot, .hull__text, .onsale { margin-top: var(--space-2xl); }
  .room__shot--doors, .room__shot--band { grid-column: 1 / -1; }
  .room__shot--band { margin-top: var(--space-xl); }
}
@media (max-width: 40rem) {
  .wordmark { font-size: 1.0625rem; }
  .slab__nav { gap: var(--space-md); }
  .hero__inner { padding-block: var(--space-2xl) var(--space-xl); }
  .bill th:nth-child(n+3) { display: none; }
  .onsale__row { flex-direction: column; }
}
</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>

<header class="slab">
  <div class="container slab__inner">
    <a class="wordmark" href="#main" aria-label="The Boiler Room, home">The Boiler Room</a>
    <nav class="slab__nav" aria-label="Main">
      <ul class="slab__links">
        <li><a href="#this-month">This month</a></li>
        <li><a href="#the-room">The room</a></li>
        <li><a href="#hull">Hull</a></li>
      </ul>
      <a class="btn btn--knock" href="#tickets">Tickets</a>
    </nav>
  </div>
</header>

<main id="main">
  <section class="hero" aria-labelledby="hero-head">
    <figure class="hero__photo pass-2 grain" data-slot="hero" data-alt="A gig night at the Boiler Room: the crowd from behind, hands up, the stage lit, with a dark lower half for the bill">
      <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/d/d1/Lights_%282011-04-24_by_Ian_T._McFarland%29.jpg/1280px-Lights_%282011-04-24_by_Ian_T._McFarland%29.jpg" width="3198" height="2555" fetchpriority="high" alt="Two guitarists in silhouette on a small stage, lit through smoke" style="object-position: 55% 40%">
    </figure>
    <div class="hero__scrim" aria-hidden="true"></div>
    <div class="container hero__inner">
      <h1 id="hero-head" class="hero__head">Doors&nbsp;7pm.<br>First&nbsp;band 8pm.</h1>
      <p class="lead hero__lead">A 200-capacity music venue in Hull, with this month’s gigs below.</p>
      <div class="hero__actions">
        <a class="btn btn--primary" href="#this-month">This month’s gigs</a>
        <a class="btn btn--knock" href="#tickets">How tickets work</a>
      </div>
    </div>
  </section>

  <section id="this-month" class="listing" aria-labelledby="month-head">
    <div class="container listing__grid">
      <div class="listing__text">
        <h2 id="month-head">This month</h2>
        <p class="lead">Every gig goes up here with its night, its price and a link to its tickets.</p>
        <table class="bill">
          <caption class="visually-hidden">Gigs at the Boiler Room this month</caption>
          <thead>
            <tr><th scope="col">Night</th><th scope="col">Band</th><th scope="col">Price</th><th scope="col">Tickets</th></tr>
          </thead>
          <tbody>
            <tr><td colspan="4"><span class="fill" data-fill="line-up">This month’s line-up to be announced</span></td></tr>
          </tbody>
        </table>
        <a class="btn btn--secondary" href="#tickets">Hear when tickets go on sale</a>
      </div>
      <figure class="listing__shot">
        <div class="photo photo--tall pass-1 grain" data-slot="month" data-alt="A gig at the Boiler Room from the floor: a fan with both arms up, the band behind in the stage haze">
          <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/f/f6/Energetic_guitarist_performs_on_stage_during_a_lively_music_festival_at_night%2C_surrounded_by_vibrant_lights_and_excited_fans.jpg/1280px-Energetic_guitarist_performs_on_stage_during_a_lively_music_festival_at_night%2C_surrounded_by_vibrant_lights_and_excited_fans.jpg" width="2300" height="1530" loading="lazy" alt="A long-haired guitarist playing under the stage lights in haze" style="object-position: 45% 55%">
        </div>
      </figure>
    </div>
  </section>

  <section id="the-room" class="room" aria-labelledby="room-head">
    <div class="container">
      <h2 id="room-head">Room for two hundred</h2>
    </div>
    <div class="photo photo--wide pass-1 grain" data-slot="room" data-alt="The Boiler Room before doors: the stage, the drum kit and the microphone, wide, from the floor">
      <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/2/2f/Ansambel_SkaMeika%C2%B4.jpg/1280px-Ansambel_SkaMeika%C2%B4.jpg" width="5760" height="2880" loading="lazy" alt="The shadows of a band, horns and all, thrown on a lit screen behind the stage" style="object-position: 50% 55%">
    </div>
    <div class="container room__pair">
      <figure class="room__shot room__shot--doors">
        <div class="photo pass-1 grain" data-slot="doors" data-alt="People coming in at the Boiler Room as the doors open">
          <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/e/e0/Man_playing_an_acoustic_brazilian_guitar_%28Viol%C3%A3o%29_on_Marco_Zero_Square%2C_Refice%2C_Pernambuco%2C_Brazil.jpg/1280px-Man_playing_an_acoustic_brazilian_guitar_%28Viol%C3%A3o%29_on_Marco_Zero_Square%2C_Refice%2C_Pernambuco%2C_Brazil.jpg" width="1920" height="1280" loading="lazy" alt="A weathered hand picking the strings of a resonator guitar" style="object-position: 30% 45%">
        </div>
        <figcaption class="caption">Doors open at 7pm.</figcaption>
      </figure>
      <figure class="room__shot room__shot--band">
        <div class="photo pass-2 grain" data-slot="band" data-alt="The first band of the night on the Boiler Room stage">
          <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/4/4f/Kratzen_at_Puch_Open_Air_2024_02.jpg/1280px-Kratzen_at_Puch_Open_Air_2024_02.jpg" width="5472" height="3648" loading="lazy" alt="A bass player and a keyboard player on stage under the lights" style="object-position: 50% 40%">
        </div>
        <figcaption class="caption">The first band is on at 8pm.</figcaption>
      </figure>
    </div>
  </section>

  <section id="hull" class="hull" aria-labelledby="hull-head">
    <div class="container hull__grid">
      <div class="photo photo--hull pass-2 grain" data-slot="bar" data-alt="The Boiler Room on a gig night, the bar and the room from inside">
        <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/5/51/Cure_cocktail_bar_New_Orleans_2011.jpg/1280px-Cure_cocktail_bar_New_Orleans_2011.jpg" width="4752" height="3168" loading="lazy" alt="A dim bar with lit shelves of bottles and a bartender at work" style="object-position: 25% 35%">
      </div>
      <div class="hull__text">
        <h2 id="hull-head">Find us in Hull</h2>
        <dl class="facts">
          <div><dt>Where</dt><dd>Hull, <span class="fill" data-fill="address">street address to be announced</span></dd></div>
          <div><dt>Room</dt><dd>200 capacity</dd></div>
          <div><dt>Tickets</dt><dd>Sold on this page, gig by gig</dd></div>
        </dl>
      </div>
    </div>
  </section>

  <section id="tickets" class="tickets" aria-labelledby="tickets-head">
    <div class="container tickets__grid">
      <div class="tickets__text">
        <h2 id="tickets-head">Tickets, gig by gig</h2>
        <p class="lead">They go on sale here as each night is booked. Leave an email to hear first.</p>
      </div>
      <form class="onsale" data-endpoint="" novalidate>
        <label for="onsale-email">Email address</label>
        <div class="onsale__row">
          <input id="onsale-email" name="email" type="email" inputmode="email" autocomplete="email" required>
          <button class="btn btn--primary" type="submit">Send me on-sales</button>
        </div>
        <p class="onsale__help" id="onsale-help" aria-live="polite"></p>
      </form>
    </div>
  </section>
</main>

<footer class="mast">
  <div class="container">
    <p class="mast__word">The Boiler Room</p>
    <div class="mast__row">
      <nav aria-label="Footer">
        <ul class="mast__links">
          <li><a href="#this-month">This month</a></li>
          <li><a href="#the-room">The room</a></li>
          <li><a href="#hull">Hull</a></li>
          <li><a href="#tickets">Tickets</a></li>
        </ul>
      </nav>
      <p class="mast__note">A music venue in Hull. © 2026 The Boiler Room</p>
    </div>
    <p class="mast__credits" data-credits>Photographs: <a href="https://commons.wikimedia.org/wiki/File:Lights_(2011-04-24_by_Ian_T._McFarland).jpg">Ian T. McFarland</a> <span>(CC BY-SA 2.0)</span>, <a href="https://commons.wikimedia.org/wiki/File:Energetic_guitarist_performs_on_stage_during_a_lively_music_festival_at_night,_surrounded_by_vibrant_lights_and_excited_fans.jpg">Shixart1985</a> <span>(CC BY 2.0)</span>, <a href="https://commons.wikimedia.org/wiki/File:Ansambel_SkaMeika%C2%B4.jpg">Enel Lepik</a> <span>(CC BY-SA 4.0)</span>, <a href="https://commons.wikimedia.org/wiki/File:Man_playing_an_acoustic_brazilian_guitar_(Viol%C3%A3o)_on_Marco_Zero_Square,_Refice,_Pernambuco,_Brazil.jpg">Wilfredor</a> <span>(CC0)</span>, <a href="https://commons.wikimedia.org/wiki/File:Kratzen_at_Puch_Open_Air_2024_02.jpg">Kritzolina</a> <span>(CC BY-SA 4.0)</span>, <a href="https://commons.wikimedia.org/wiki/File:Cure_cocktail_bar_New_Orleans_2011.jpg">Chelsea Marie Hicks</a> <span>(CC BY 2.0)</span>, all via Wikimedia Commons.</p>
  </div>
</footer>

<script>
document.querySelectorAll('form[data-endpoint]').forEach((form) => {
  const input = form.querySelector('input'), help = form.querySelector('[aria-live]');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const ok = input.checkValidity();
    input.toggleAttribute('aria-invalid', !ok);
    if (!ok) { input.setAttribute('aria-describedby', help.id); help.textContent = 'That address looks incomplete. Write it as name@example.com.'; input.focus(); return; }
    if (!form.dataset.endpoint) { help.textContent = 'Nothing was sent: this form is not connected yet.'; return; }
    fetch(form.dataset.endpoint, { method: 'POST', body: new FormData(form) })
      .then((r) => { help.textContent = r.ok ? 'Thanks. On-sales go to ' + input.value.trim() + '.' : 'That did not go through. Try again in a minute.'; })
      .catch(() => { help.textContent = 'That did not go through. Try again in a minute.'; });
  });
});
window.hallmarkSlots = (m) => { for (const [k, v] of Object.entries(m)) { const s = document.querySelector(`[data-slot="${k}"]`); if (!s) continue; const im = new Image(); im.src = typeof v === 'string' ? v : v.src; im.alt = (typeof v === 'object' && v.alt) || s.dataset.alt || ''; s.querySelectorAll(':scope > img').forEach((o) => o.remove()); s.prepend(im); } };
document.querySelectorAll('[data-slot] > img').forEach((i) => { if (i.complete && !i.naturalWidth) i.remove(); else i.addEventListener('error', () => i.remove(), { once: true }); });
</script>
</body>
</html>


=== PATH: toolcraft-main\starter\src\app\app-acceptance.video-reference-study.test.ts ===
import { describe, expect, it } from "vitest";

import {
  contractAcceptanceFixture,
  contractSchemaFixture,
  contractTransferModeFixture,
  validateContractAcceptance,
} from "./app-acceptance.contract-fixtures";

describe("starter acceptance motion reference pipeline", () => {
  it("does not infer reference authority from prose when referenceInputs is explicitly empty", () => {
    expect(
      validateContractAcceptance({
        acceptance: contractAcceptanceFixture,
        schema: contractSchemaFixture,
        transferMode: {
          ...contractTransferModeFixture,
          animationIntent: {
            mode: "autonomous",
            behaviorCoverage: [
              "no-duration-control",
              "no-export-at-time",
              "no-loop-control",
              "no-play-pause",
              "no-scrub",
              "no-user-facing-transport",
            ],
            reason:
              "A decorative loop happens to mention an inspected video but owns no product time transport.",
          },
          referenceInputs: [],
        },
      }),
    ).toEqual([]);
  });

  it("routes explicit normalized reference inputs through the semantic validator", () => {
    expect(
      validateContractAcceptance({
        acceptance: contractAcceptanceFixture,
        schema: contractSchemaFixture,
        transferMode: {
          ...contractTransferModeFixture,
          referenceInputs: [
            {
              behaviors: [],
              kind: "motion-reference",
              referenceId:
                "motion-reference-v1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
              studies: [],
            },
          ],
        },
      }),
    ).toContain(
      'motion reference "motion-reference-v1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" must declare at least one study.',
    );
  });

});


=== PATH: toolcraft-main\examples\neon-iceberg\e2e\video-artifact-inspection.ts ===
import fs from "node:fs/promises";

import type { Download, Page } from "@playwright/test";
import {
  ALL_FORMATS,
  BlobSource,
  EncodedPacketSink,
  Input,
} from "mediabunny";

import {
  observeToolcraftDecodedPixels,
  type ToolcraftDecodedPixelObservation,
} from "./decoded-pixel-observation";
import type {
  ToolcraftVideoArtifactInspection,
  ToolcraftVideoPacketTiming,
} from "./export-artifact-helpers";

export type ToolcraftScheduledVideoFrame = Readonly<{
  durationSeconds: number;
  index: number;
  timeSeconds: number;
}>;

export function assertToolcraftVideoPacketSchedule({
  packetTimings,
  schedule,
  timeResolution,
}: Readonly<{
  packetTimings: readonly ToolcraftVideoPacketTiming[];
  schedule: readonly ToolcraftScheduledVideoFrame[];
  timeResolution: number;
}>): void {
  if (!Number.isFinite(timeResolution) || timeResolution <= 0) {
    throw new Error("Video packet proof requires a positive time resolution.");
  }
  if (packetTimings.length !== schedule.length) {
    throw new Error(
      `Encoded video contains ${packetTimings.length} packets; runtime scheduled ${schedule.length}.`,
    );
  }

  const toleranceSeconds = 1 / timeResolution;
  for (const [index, actual] of packetTimings.entries()) {
    const expected = schedule[index];
    if (!expected) {
      throw new Error(`Runtime schedule is missing frame ${index}.`);
    }
    if (
      !Number.isFinite(actual.timeSeconds) ||
      actual.timeSeconds < 0 ||
      !Number.isFinite(actual.durationSeconds) ||
      actual.durationSeconds <= 0
    ) {
      throw new Error(`Encoded packet ${index} has invalid timing metadata.`);
    }
    if (
      Math.abs(actual.timeSeconds - expected.timeSeconds) > toleranceSeconds
    ) {
      throw new Error(
        `Encoded packet ${index} timestamp does not match the runtime schedule.`,
      );
    }
    if (
      Math.abs(actual.durationSeconds - expected.durationSeconds) >
      toleranceSeconds
    ) {
      throw new Error(
        `Encoded packet ${index} duration does not match the runtime schedule.`,
      );
    }
  }
}

export type ToolcraftInspectedVideoArtifact = Readonly<{
  inspection: ToolcraftVideoArtifactInspection;
  observations: readonly ToolcraftDecodedPixelObservation[];
  sampleTimes: readonly number[];
  timeResolution: number;
}>;

function detectVideoMediaType(bytes: Uint8Array): "video/mp4" | "video/webm" {
  if (
    bytes.length >= 8 &&
    String.fromCharCode(...bytes.subarray(4, 8)) === "ftyp"
  ) {
    return "video/mp4";
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return "video/webm";
  }
  throw new Error("Downloaded artifact is not a supported MP4 or WebM video.");
}

function getSampleTimes(
  schedule: readonly ToolcraftScheduledVideoFrame[],
): readonly number[] {
  if (schedule.length === 0) {
    throw new Error("Video inspection requires a non-empty runtime frame schedule.");
  }
  const indices = [...new Set([0, Math.floor(schedule.length / 2), schedule.length - 1])];
  return Object.freeze(indices.map((index) => schedule[index]!.timeSeconds));
}

async function decodeSamplesInPage({
  bytes,
  mediaType,
  page,
  sampleTimes,
}: Readonly<{
  bytes: Uint8Array;
  mediaType: "video/mp4" | "video/webm";
  page: Page;
  sampleTimes: readonly number[];
}>): Promise<readonly Uint8ClampedArray[]> {
  const samples = await page.evaluate(
    async ({ base64, mediaType: decodedMediaType, times }) => {
      const binary = atob(base64);
      const data = Uint8Array.from(binary, (character) =>
        character.charCodeAt(0),
      );
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      const objectUrl = URL.createObjectURL(
        new Blob([data], { type: decodedMediaType }),
      );
      video.src = objectUrl;
      try {
        await new Promise<void>((resolve, reject) => {
          video.addEventListener("loadeddata", () => resolve(), { once: true });
          video.addEventListener(
            "error",
            () => reject(new Error("Browser could not decode exported video.")),
            { once: true },
          );
          video.load();
        });
        const canvas = document.createElement("canvas");
        canvas.width = 64;
        canvas.height = 64;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Unable to inspect exported video pixels.");
        const decodedSamples: number[][] = [];
        for (const timeSeconds of times) {
          if (Math.abs(video.currentTime - timeSeconds) > 1e-6) {
            await new Promise<void>((resolve, reject) => {
              video.addEventListener("seeked", () => resolve(), { once: true });
              video.addEventListener(
                "error",
                () => reject(new Error("Browser could not seek exported video.")),
                { once: true },
              );
              video.currentTime = timeSeconds;
            });
          }
          context.clearRect(0, 0, 64, 64);
          context.drawImage(video, 0, 0, 64, 64);
          decodedSamples.push(
            Array.from(context.getImageData(0, 0, 64, 64).data),
          );
        }
        return decodedSamples;
      } finally {
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(objectUrl);
      }
    },
    {
      base64: Buffer.from(bytes).toString("base64"),
      mediaType,
      times: sampleTimes,
    },
  );
  return Object.freeze(samples.map((sample) => Uint8ClampedArray.from(sample)));
}

export async function inspectToolcraftVideoDownload({
  backgroundRgba,
  download,
  page,
  schedule,
}: Readonly<{
  backgroundRgba: readonly [number, number, number, number];
  download: Download;
  page: Page;
  schedule: readonly ToolcraftScheduledVideoFrame[];
}>): Promise<ToolcraftInspectedVideoArtifact> {
  const downloadPath = await download.path();
  if (!downloadPath) {
    throw new Error("Playwright did not expose the downloaded video path.");
  }
  const bytes = await fs.readFile(downloadPath);
  if (bytes.byteLength === 0) {
    throw new Error("Downloaded video artifact is empty.");
  }
  const mediaType = detectVideoMediaType(bytes);
  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(new Blob([bytes], { type: mediaType })),
  });

  let durationSeconds: number;
  let height: number;
  let packetTimings: ToolcraftVideoPacketTiming[];
  let timeResolution: number;
  let width: number;
  try {
    const tracks = await input.getVideoTracks();
    const track = tracks[0];
    if (!track) throw new Error("Exported video does not contain a video track.");
    [durationSeconds, height, timeResolution, width] = await Promise.all([
      input.computeDuration([track]),
      track.getCodedHeight(),
      track.getTimeResolution(),
      track.getCodedWidth(),
    ]);
    packetTimings = [];
    const sink = new EncodedPacketSink(track);
    for await (const packet of sink.packets(undefined, undefined, {
      metadataOnly: true,
    })) {
      packetTimings.push(
        Object.freeze({
          durationSeconds: packet.duration,
          timeSeconds: packet.timestamp,
        }),
      );
    }
  } finally {
    input.dispose();
  }
  packetTimings.sort((left, right) => left.timeSeconds - right.timeSeconds);

  const sampleTimes = getSampleTimes(schedule);
  const decodedSamples = await decodeSamplesInPage({
    bytes,
    mediaType,
    page,
    sampleTimes,
  });
  const observations = await Promise.all(
    decodedSamples.map((pixels) =>
      observeToolcraftDecodedPixels({
        backgroundRgba,
        pixels,
        sourceHeight: 64,
        sourceWidth: 64,
      }),
    ),
  );
  const inspection: ToolcraftVideoArtifactInspection = Object.freeze({
    byteLength: bytes.byteLength,
    durationMs: durationSeconds * 1000,
    frameCount: packetTimings.length,
    height,
    kind: "video",
    mediaType,
    packetTimings: Object.freeze(packetTimings),
    samplePixelHashes: Object.freeze(
      observations.map(({ decodedPixelHash }) => decodedPixelHash),
    ),
    width,
  });

  return Object.freeze({
    inspection,
    observations: Object.freeze(observations),
    sampleTimes,
    timeResolution,
  });
}


=== PATH: toolcraft-main\examples\neon-globe\src\app\app-acceptance.custom-control-valid.test.ts ===
import { describe, expect, it } from "vitest";

import {
  defineContractSchemaFixture,
  validateContractAcceptance,
} from "./app-acceptance.contract-fixtures";

describe("starter acceptance valid custom control contract", () => {
  it("accepts custom controls with explicit custom control coverage", () => {
    const schema = defineContractSchemaFixture({
      canvas: { enabled: true },
      panels: {
        controls: {
          sections: [
            {
              controls: {
                glyphRamp: {
                  defaultValue: [],
                  label: "Glyph ramp",
                  orderRole: "input",
                  target: "glyph.ramp",
                  type: "glyphRamp",
                } as never,
              },
              title: "Glyphs",
            },
          ],
          title: "Controls",
        },
      },
    });

    expect(
      validateContractAcceptance({
        schema: schema,
        acceptance: [
          {
            automated: true,
            automatedTestName: "glyph ramp changes output",
            browser: true,
            browserTestName: "browser: glyph ramp changes output",
            builtInFitCheck: {
              capabilities: [
                "collection",
                "commands",
                "custom-interaction",
                "custom-value-model",
                "reorder",
                "selection",
              ],
              checkedBuiltIns: ["actions", "collectionActions", "fileDrop", "imagePicker", "select", "sourceCollection"],
              closestBuiltIn: "fileDrop",
              productObservable: "Ordering uploaded glyphs changes the rendered glyph ramp output.",
              whyInsufficient: "FileDrop imports source files, but it does not provide density ordering, per-glyph preview, reorder, and remove behavior in one runtime value.",
            },
            componentType: "glyphRamp",
            customControlCoverage: [
              "built-in-gap",
              "kit-primitives",
              "minimal-ui",
              "product-output",
              "runtime-state",
            ],
            evidence: "product-output",
            expectedObservable: "Choosing and ordering glyphs changes the rendered product output.",
            fixture: "glyph ramp fixture",
            id: "glyph.ramp",
            kind: "control",
            target: "glyph.ramp",
            userAction: "Upload, reorder, and remove glyphs.",
          },
        ],
      }),
    ).toEqual([]);
  });
});


=== PATH: toolcraft-main\examples\work-with-masks\src\toolcraft\runtime\react\panel-host\use-toolcraft-panel-binding.ts ===
"use client";

import * as React from "react";

import type {
  ToolcraftPanelId,
  ToolcraftPanelsState,
  ToolcraftPanelState,
  ToolcraftState,
} from "../../state/types";
import { useToolcraftCommittedSelector } from "../app-shell/toolcraft-selectors";
import { useToolcraftDispatch } from "../app-shell/use-toolcraft";
import type { PanelStateChange } from "./panel-host-types";

export type ToolcraftPanelBinding<PanelId extends ToolcraftPanelId> = {
  onPanelStateChange: PanelStateChange;
  panelState: ToolcraftPanelsState[PanelId];
};

export function useToolcraftPanelBinding<PanelId extends ToolcraftPanelId>({
  onPanelStateChange,
  panelId,
  panelState,
}: {
  onPanelStateChange?: PanelStateChange;
  panelId: PanelId;
  panelState?: ToolcraftPanelState;
}): ToolcraftPanelBinding<PanelId> {
  const dispatch = useToolcraftDispatch();
  const selectPanelState = React.useCallback(
    (state: ToolcraftState) => state.panels[panelId],
    [panelId],
  );
  const runtimePanelState = useToolcraftCommittedSelector(selectPanelState);
  const controlled = panelState !== undefined;
  const handlePanelStateChange = React.useCallback<PanelStateChange>(
    (patch) => {
      onPanelStateChange?.(patch);

      if (!controlled) {
        dispatch({ panelId, patch, type: "panels.update" });
      }
    },
    [controlled, dispatch, onPanelStateChange, panelId],
  );
  const resolvedPanelState: ToolcraftPanelsState[PanelId] =
    panelState === undefined
      ? runtimePanelState
      : { ...runtimePanelState, ...panelState };

  return {
    onPanelStateChange: handlePanelStateChange,
    panelState: resolvedPanelState,
  };
}


=== PATH: toolcraft-main\examples\polar-signals\docs\toolcraft\core\setup-export.md ===
# Setup, Background, And Export

Read this module before changing Setup, canvas sizing, background, image export, SVG export, video export, sticky actions, render scale, or timeline visibility.

## Runtime Setup

- Runtime Setup consists of a settings file/defaults action block followed by the mandatory `Settings` section, before all product sections. The schema IDs are `runtime.defaults` and `runtime.setup` respectively; the existing Settings identity and value targets stay stable.
- Explicitly user-requested application modes occupy the first product section immediately after Setup (Settings); the canonical rule and typed inventory are in [Explicit Product Modes](./layout.md#explicit-product-modes). Only controls applicable to the selected mode remain visible; hidden values are preserved.
- `Settings` uses the standard section header, scoped Reset and collapse controls. It stays mounted in every product mode; only its body collapses. Its collapse state persists as the usual panel preference.
- `Import Settings` and `Export Settings` share an equal-width row in the headerless, noncollapsible section above `Settings`. Local `Save State as Default` occupies a full-width row above them when source authoring is available. The panel-header Reset controls action remains available and restores the active schema defaults.
- Do not add settings import/export through `panelActions`, route-local file inputs, or app-authored controls.
- Source authoring is provided by the local development host. Preview and deployed builds keep Import/Export Settings and hide only Save State as Default. Import reads a user-selected JSON file; Export downloads JSON to the browser. Neither writes project files. Import and source save share one operation lock per runtime store, including panel remounts; file actions and Save stay disabled until the operation finishes or is cancelled.
- The runtime settings actions use JSON v3 to store control values, finite/Infinity canvas sizing, timeline playback settings and every runtime attachment's available source paths plus durable resource references. It does not embed file bytes or archive the whole workspace/keyframe timeline. Browser uploads expose file names or folder-relative paths, never absolute disk paths; model packages also record their internal source paths. Paths are metadata, not instructions to fetch a URL or reopen a disk file.
- The settings API validates the current app-specific settings envelope, checks attachments independently in the browser's Toolcraft repository, then applies settings and the available attachment list as one undoable operation. Missing, corrupt or malformed attachments are skipped, not inserted as unavailable placeholders and never allowed to fail otherwise valid settings. The list is restored in exported order with stable media IDs for per-file controls; an empty or wholly unavailable list restores no attachments. Non-media product layers remain intact. A different origin/browser or cleared repository may make every attachment unavailable even if the original file still exists on disk; the JSON is not a portable project archive. Do not create app-owned restoration or legacy-format fallbacks.
- Product-output, exportable, shader, procedural, reference-clone, and uploaded-background/source apps use `editable-output`.
- Product apps declare the standard background state pair in one authored `Background` source section. Runtime removes that visible section and places a `Background` switch beside `Infinity canvas` in Settings, with Background first.
- Runtime places `Background color` below that row, before finite canvas sizing.
- Runtime adds `Workspace` (`canvas.workspaceBackground`) to the right of `Background color` in an equal-width row. Without a product Background color it remains a standalone selector. Its options are `Blanc` and `Dots` (default). Workspace does not render a help icon; the selector remains available in Infinity and for other enabled canvas sizing modes. This non-keyframeable editor preference decorates the workspace only, independently of the product Background switch/color. It follows pan/zoom and persists with normal values, history and Save State as Default. Dots are SVG vectors using the local foreground token at 10% opacity, with 3px diameter / 24px center-to-center spacing at 100% zoom. They stay outside product scene bounds and all export formats.
- When the standard Background pair exists, `Infinity canvas` is available only while Background is on. Turning Background off exits infinite mode; turning it back on restores availability without enabling Infinity automatically.
- Finite `Aspect ratio`, `Canvas width`, and `Canvas height` follow Color; optional `Resolution scale` follows sizing.
- When present, `Timeline` and `Lock rotation` share the final Setup row, with Timeline on the left.
- Timeline and Infinity canvas are self-explanatory runtime switches and do not render help icons.
- App-authored sections must not declare runtime Setup targets: `runtime.settingsTransfer`, `canvas.infinity`, `canvas.aspectRatio`, `canvas.size.width`, `canvas.size.height`, `canvas.renderScale`, `canvas.rotationLocked`, `canvas.workspaceBackground`, or `panels.timeline.extended`.

## Save App Defaults

During local development, the dedicated runtime action section above Settings exposes `Save State as Default` above Import Settings / Export Settings. Import a settings file, then save to make the resulting current workspace the default. Click once to make the complete current workspace the application's starting state. The host saves files into the project, atomically replaces `src/app/app-defaults.json`, and reloads the application. The standard Button loading indicator remains active during resource capture, uploads and the final write, keeps its width and blocks duplicate clicks. Failures restore the idle button with a retryable error.

- Keep the generated JSON import with `with { type: "json" }` and `defaults: appDefaults` input in `defineToolcraft({ base, defaults, modules })`. The file starts as `null`; new saves use version 2 (`appId`, `state`, `resources`, `theme`). Version 1 parameter snapshots remain readable. Existing apps receive the updated source template and host integration through regeneration.
- The snapshot captures all runtime values, including hidden branches, compound and per-file values, collections, selection, Background, rotation lock, Resolution scale and export settings. It also saves finite/Infinity mode and dormant finite dimensions, canvas pan/zoom, panel positions/visibility/scroll/collapsed sections, layers and their order/visibility, and timeline duration, playhead, playback/loop state, keyframes and easing. Parameter values and keyframes remain separate; saving does not bake the evaluated frame into parameters. Theme preference is saved too.
- Uploaded resources are copied from the runtime repository into immutable `public/toolcraft-defaults/<folder>/<sha256>.bin` files. Images use `images/`, ordinary attachments use `files/`, and model resources use `models/sources/`, `models/bundles/`, `models/documents/`, `models/repairs/` and `models/textures/`. The JSON records project paths and resource metadata while preserving original source filenames/paths and stable media IDs. A path alone never substitutes for missing bytes. Missing resources or unfinished file operations prevent saving the snapshot. Legacy flat resource paths remain readable; the next save migrates active files into the appropriate folders.
- New workspaces start from this full snapshot even when local workspace persistence is disabled or excludes some slices. Existing local workspace data retains precedence until Reset. The panel-header Reset restores the saved workspace, media and theme; document Reset remains undoable. Section resets remain scoped and use the saved values/media for their targets. Undo/redo history, active uploads/repairs/exports and transient rendering resources are session operations and are not published as startup defaults.
- Editable slider scales are captured in optional `state.controlRanges` together with current values. Old version 2 snapshots without this field remain readable. Blur/Enter applies slider edits synchronously; only Save State as Default writes source files and uses the loading button.
- Builds include both JSON and packaged files, so media restoration works in a clean browser. Preview and deployed builds expose neither the source-writing endpoint nor Save State as Default. Header Reset remains available. Publishing remains a separate action.
- The host validates app identity, the full snapshot through canonical workspace/control codecs, resource reachability and byte hashes. Local session tokens and stale-revision checks protect writes. It atomically replaces the fixed JSON file only after every referenced binary exists; validation or commit failure preserves the previous snapshot and its files. New uploads are recorded durably before publication, with their file identity and a 24-hour retry grace period. Files left by a failed or abandoned save do not change active defaults; a later successful save removes expired unused uploads, including after a server restart. Upload scratch files live under `.toolcraft/scratch/default-uploads/` and are removed on completion; interrupted scratch is eligible for explicit file cleanup. Filesystem writes belong to the signed host, never product controls or routes.
- After committing the snapshot, the host removes files from previous saved defaults that are no longer referenced, then removes empty managed folders. Shared files and transitive model resources remain while the current snapshot needs them. Cleanup only considers previously recorded managed paths, including owned uploads whose retry grace has expired, and verifies their original bytes and unpublished-file identity; unrelated project files, edited files and symlinks are never deleted. A host-private pending-cleanup record survives interruption and retries on the next save. If cleanup fails after the JSON was committed, the panel reports that defaults were saved but file cleanup is incomplete, and retains the new revision so Save State as Default can retry.
- When changing schema targets or accepted values, migrate the saved workspace with the schema. Malformed or lossy state is rejected rather than silently discarded. Source default values are separate from the runtime's authored initial defaults: a saved user-selected Resolution scale or rotation lock becomes the new reset value without changing the authoring contract for these controls.

## Connected website settings

The website adapter uses the same runtime Import/Export Settings actions and app-specific JSON envelope. Imported parameter values dispatch one `settings.apply` command to the shared website authority as a bulk `setMany`; the normal shared acknowledgement/history flow updates the iframe and other editors. Import checks admission again after file/resource reads. Disconnected or read-only shared sessions disable file/default actions.

Local Save State as Default uses the source authoring capability: it waits for accepted shared values, waits for the current website document to confirm those values, then writes the website's source parameters through the existing host. A replaced/disconnected document aborts the save. The adapter does not write a runtime `app-defaults.json` or treat editor viewport, page navigation, toolbar preferences, graphics layers or timeline state as website CSS defaults. Production exposes no source authoring capability.

## Canvas Size Defaults

- When no explicit product size is provided, the default canvas size is `16:9` / `1920x1080`.
- Runtime aspect presets apply canonical canvas sizes; `16:9` is `1920x1080`.
- A prompt-provided, reference, fixed-format, or base/default size is only the initial `canvas.size`.
- Fixed/reference/base dimensions are not reasons to hide `Aspect ratio`, `Canvas width`, or `Canvas height`.
- Canvas width/height edits commit on blur or Enter, preserve the selected preset or custom proportion, and recalculate the other pixel dimension with integer rounding. Recommitting the same dimension is a no-op. `Custom` reveals `Ratio W` / `Ratio H` for positive integer proportions, independently of pixel dimensions. Selecting Custom preserves the current size; editing its proportion anchors the current canvas width and recalculates height. Invalid ratio input restores the last accepted value and Escape cancels the draft. Ratio, pixel dimensions and canvas bounds change atomically through history and survive persistence and Save State as Default.

The generic-section-title restriction applies to product-authored sections. Runtime-owned `runtime.setup` keeps the mandatory Settings title even when it contains the Background controls; those controls still require behavioral acceptance.

## Infinity Canvas

- `Infinity canvas` is the one runtime-owned mode switch for an unbounded workspace. Product code does not mirror it in `state.values` or create another canvas-mode control.
- Turning it on removes only the finite artboard boundary and clipping. `Aspect ratio`, `Canvas width`, and `Canvas height` disappear because they do not constrain the workspace.
- Product SVG roots and outer wrappers allow overflow in both modes (`overflow: visible`, no paint containment); libraries may retain default SVG clipping. Preserve viewBox and geometry. Internal semantic masks/nested SVG viewports remain valid. The mode observer checks every outer SVG, including unmarked roots beside raster output. Prove real pixels beyond each affected artboard edge in Infinity and their absence in finite mode. See `core/runtime-boundary.md#canvas-boundary` for renderer ownership.
- Runtime owns both live background surfaces. In finite mode it renders one pointer-transparent evaluated background layer below model/image media and below the transparent product foreground. Infinity mode omits that finite layer and fills the complete viewport with the same evaluated `Background color`; product code must not draw either background surface.
- Product output that semantically represents an editor environment rather than
  bounded scene geometry may use the `scene.infiniteCanvasContent` port.
  Runtime mounts it only in Infinity mode, below the transformed product world,
  across the full viewport, with pointer input disabled. It does not pan, zoom,
  contribute to `sceneBoundsProvider`, or enter image/SVG/video export.
- The last finite `canvas.size` remains dormant and immutable while Infinity canvas is on. Turning it off restores that exact size and clipping at the current offset and zoom without centering; reset, undo/redo, persistence, and settings transfer preserve the same canonical `canvas.mode` behavior.
- Offset, zoom, product/image/model world frames, mounted component and renderer identity, and live custom-renderer backing remain unchanged in both mode transitions. Zoom, pan, radar, and model orientation change presentation, not scene geometry or export bounds.
- Product `scene.canvasContent` and custom renderer output declare one direct `scene.sceneBoundsProvider`. It returns product world-space rectangles for the supplied exact frame state in both finite and infinite modes; do not use a registry, DOM measurement, source pixel dimensions, or app-authored time-range envelope.
- Runtime resolves that provider for the live committed state and positions one canonical product scene surface at the exact union in both modes. It gives product export the same provider rect as live output. Finite mode displays a centered artboard as the clip and output boundary without changing the scene or view; only a provider-less finite composition may fall back to the artboard rect.
- Canvas 2D, WebGL, and WebGPU renderers call `useToolcraftProductSceneFrame()` inside `scene.canvasContent` and use its canonical product rect for backing dimensions plus world-to-local translation. The live backing stays unchanged during a mode toggle. The hook reports `ready`, `empty`, or `unavailable`; `ready` carries the same canonical rect in finite and infinite modes, while empty/unavailable Infinity frames never silently render through finite fallback geometry.
- Image source pixels and image scene geometry are separate: intrinsic dimensions describe the decoded resource, while the runtime image transform supplies its world frame.
- PNG/JPEG/SVG export always uses the saved centered finite artboard, including in Infinity mode. Content outside that rectangle is clipped; pan, zoom and workspace mode never change the export. Hidden or unavailable layers, runtime media suppressed by the composition, and editor-only handles or gizmos remain excluded. SVG requires real vector content; runtime media/model pixels are not traced or wrapped in SVG.
- Prove unavailable-image exclusion with `createToolcraftUnavailableImageResourceFixture` and `expectToolcraftInfinityCanvasUnavailableImageExportEvidence`; product tests never mutate storage/state or call the reserved bridge, and evidence publishes only after deterministic cleanup restores the ready resource.
- Video exports the same saved artboard in both modes. Runtime evaluates the provider once per scheduled frame while encoding; there is no separate bounds-union prepass. Resolution, duration, frame schedule and background remain unchanged by Infinity.
- Product renderers receive the canonical provider rect used by the live scene, while artifact output uses the saved centered artboard. The product world frame and the export crop have separate responsibilities in both modes.
- Missing/invalid required product bounds and artifacts above `8192px` per edge or `67,108,864` pixels produce typed `scene-bounds-unavailable` or `scene-export-too-large` failures. Invalid video frame geometry cancels the encoder and releases backing resources. Empty scenes retain the same background-only behavior as finite mode.

Infinity artifact proof uses the existing `scene-bounds-image-export`, `scene-bounds-svg-export` and `scene-bounds-video-export` coverage keys. The helpers accept one `expectedSize` for both modes and compare decoded image pixels, SVG viewBox/content, or video duration/frame count/decoded samples. Test matching scene/artboard bounds, smaller and larger artboards, and shifted content; equal dimensions alone cannot prove correct cropping. The unavailable-image helper proves resource exclusion only and never substitutes for finite/Infinity parity.

For a processing source image, `finite-media-stacking` proves Background → processed product with `mediaVisible: false`. For a visible runtime image/model, it proves Background → media → product with `mediaVisible: true`. Observed visibility must match the expected presentation before and after the Background action; only visible contributors occur in `layerOrder`. Keep upload/remove/persistence proof regardless of presentation.

## Resolution Scale

- Non-vector raster, Canvas 2D, WebGL, and WebGPU previews author `canvas.renderScale` as `true` or `{ step }`. For this control, product code may customize only the slider step; it cannot author `enabled`, `min`, `defaultValue`, or `max`.
- Runtime resolves the enabled slider to canonical `min: 1`, `defaultValue: 2`, and `max: 2`; the default step is `0.25`.
- A custom step must be finite, between `0.01` and `1`, and evenly partition the canonical `1..2` range so the `2` maximum remains reachable. Invalid or non-partitioning steps fail schema resolution instead of being clamped.
- Runtime then appends `Resolution scale` after canvas sizing.
- `Resolution scale` changes backing pixels from `1` to `2` without changing visible CSS size or product output dimensions.
- The product acceptance matrix adds exactly one browser runtime row targeting `canvas.renderScale` with `renderScaleCoverage: { kind: "selected-backing-pixels", states: ["interaction", "steady"] }`; insert `"playback"` in sorted order when timeline is enabled.
- The product browser scenario uses `expectToolcraftCanvasRenderScaleEvidence` for every declared state. Only after CSS size remains stable and actual backing dimensions equal `css size × devicePixelRatio × selected scale` within the one-physical-pixel tolerance does the protected reporter emit `canvas-render-scale-backing`.
- Any quality clamp or lower-resolution stretch is a functional failure without measured performance.
- DOM/SVG/vector-native previews should not use render scale.
- Performance fixes must preserve the user's selected render scale. Do not pass budgets by silently downsampling, stretching a lower-resolution backing canvas, blurring output, or clamping render scale below the chosen value.

## Timeline Setup Switch

- When a Timeline module is present, runtime adds the `Timeline` mode switch to Setup.
- Off shows compact Play-only transport.
- On shows the extended timeline with scrubber, duration, loop, and keyframe UI.
- The switch controls runtime presentation only. It does not pause playback, change product values, remove keyframes, alter export, or reset with `Reset controls`.
- When no Timeline module is present, the Timeline switch must not appear.

## Rotation Lock

- An app with an `orientationGizmo` receives the runtime-owned `Lock rotation` switch (`canvas.rotationLocked`), off by default. It sits right of Timeline in the final Setup row, or alone when Timeline is absent; it does not enable Timeline. Apps without a gizmo do not receive this switch.
- Turning it on stops manual gizmo drag, axis snap, double-click reset, and direct model orbit. Active gestures release pointer capture and pending snap/orbit frames are discarded immediately. Unlocking never replays those frames or changes the current pose.
- The complete gizmo, including its backing, remains visible at `1 / 1.5` (two-thirds) normal opacity and exposes `aria-disabled`. Pan and zoom remain available; a locked model press passes through to canvas navigation.
- This is a manual-interaction lock, not a fixed-camera product declaration: timeline evaluation, explicit runtime pose commands, settings import, undo/redo and export keep their normal semantics. The boolean uses canonical runtime values, local workspace persistence and settings transfer; Reset controls restores its source-saved value, or the initial default `false` when no source snapshot exists. It is not keyframeable.
- Product code must not author a duplicate switch, rotate through a separate gesture handler, or recreate disabled gizmo visuals.

## Background

- Every product app declares one authored `Background` source section containing:
  - `export.includeBackground` as a switch;
  - the product background color control.
- Runtime consumes that pair into Setup, labels the switch `Background`, places it left of `Infinity canvas` in an equal-width row, and labels the color below it `Background color`. The `Blanc` / `Dots` workspace selector sits to the right of the color in the same row.
- Background is a prerequisite for Infinity canvas. Disabling it atomically restores finite mode and disables Infinity; re-enabling it does not change the current finite mode.
- A separate visible Background section is stale layout and fails acceptance.
- Use a schema `color` target such as `appearance.background` or `scene.background`.
- Do not hardcode a configurable background in CSS, Canvas `fillStyle`, or WebGL clear color.
- Live preview never paints a product-owned bounded background. Runtime removes its finite layer when Background is off or Infinity canvas is on, and uses the timeline-evaluated Background color for the one active finite or Infinity surface.
- Runtime image export reads Background directly: PNG can be transparent, while JPG remains opaque.
- Runtime SVG export reads Background directly: enabled output gets one runtime-owned vector background rectangle; disabled output remains transparent.
- Runtime video export keeps the selected background even when Background is off.

## Artifact Export Intent

Use this sequence as the single authority for choosing product artifact delivery:

1. Start every product with image export.
2. Add SVG export only when the user explicitly requests SVG delivery.
3. Add video export only when the user explicitly requests video delivery.
4. Do not infer SVG from an SVG preview renderer, or video from animation, playback, keyframes, or timeline.
5. Keep image with requested SVG/video unless the user explicitly requests image removal.
6. Record all three decisions in `productReadiness.exportIntent`.

Product-mode readiness requires all three discriminated decisions. Image uses `toolcraft-default`, `user-requested`, or `user-removed`: `user-requested` requires non-empty structured user-message evidence, and `user-removed` requires non-empty structured user-removal evidence. SVG and video each use `not-requested` or `user-requested`; `user-requested` requires non-empty structured user-message evidence. Do not add optional modes, legacy fallbacks, or schema-derived inference.

### Primary Request Evidence

Before planning an optional export module, inspect the original user message,
not an earlier agent's claim about that message. Every nondefault decision uses
`ToolcraftExportRequestEvidence` with exactly these four fields (synthetic example):

```ts
video: {
  mode: "user-requested",
  evidence: {
    source: "user-message",
    messageRef: "conversation-id/user-message-id",
    messageText: "Make a six-second loop. Add MP4 video export as well.",
    quote: "Add MP4 video export as well.",
  },
}
```

- `messageRef` locates the inspected primary message: a host conversation/message
  identifier or an actual transcript path with a message/line locator. A date,
  invented identifier, plan path, or worklog reference is not sufficient.
- `messageText` preserves the complete original user message relevant to this
  decision. `quote` is a nonblank verbatim contiguous substring, including the
  context needed to understand the requested artifact or removal. Do not
  translate, normalize whitespace/Unicode, paraphrase, or clip away a negation.
- Plans, worklogs, assistant messages, summaries, and reference apps are not
  primary request evidence. Do not copy their attributed quotes forward without
  finding the original. Generic approval to execute a plan does not authenticate
  a quote that the plan attributed to the user. For a short acceptance of an
  explicit export offer, inspect the actual offer/answer exchange; keep the
  user's answer verbatim and record the interpretation separately in the worklog.
- Reconcile later user exclusions before reusing earlier evidence. A request for
  animation, a loop, timeline, presets, reference parity, or static comparison
  renders does not request video delivery. Adding an export capability and
  executing an artifact render are separate scope decisions.
- If the primary request is unavailable or does not establish explicit artifact
  intent, leave SVG/video `not-requested` and image `toolcraft-default`. Do not
  invent consent or add optional export code/tests as a precaution. Preserve an
  already established explicit user removal; ambiguity is not permission to
  reverse it. Record the uncertainty rather than promoting an agent assertion.

The protected validator checks source shape and exact quote membership. It does
not authenticate chat authorship, fetch `messageRef`, or decide natural-language
permission. Fabricating both `messageText` and `quote` cannot be detected without
a trusted host transcript source; the agent must inspect and assess the original.
Passing structural validation alone is not proof of user authorization.

Image/video settings keep their existing base layout:

| Resolved delivery       | Settings layout                                                                                | Sticky export actions                          | Artifact acceptance               |
| ----------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------- | --------------------------------- |
| Image only              | `Image Export` directly above sticky actions                                                   | Image action primary                           | Complete image coverage only      |
| Image and video         | `Image Export` immediately before `Video Export`; `Video Export` directly above sticky actions | Image action secondary, Video action primary | Complete image and video coverage |
| Video only              | `Video Export` directly above sticky actions                                                   | Video action primary                         | Complete video coverage only      |
| Explicit no image/video | No image or video settings section                                                             | No image or video export action                | No image or video artifact row    |

SVG is an orthogonal enabled capability: enable `svgExportModule()` and complete its SVG artifact row. When image export is also enabled, runtime adds SVG to `export.image.format` and presents one still-export button. The typed image and SVG actions remain separate internal dispatch/proof records, not separate visible buttons. SVG-only products keep a single Export SVG button with no raster settings. Image Export/Video Export adjacency is unchanged. SVG-only requires explicit SVG request evidence plus explicit image removal and video `not-requested`. Explicit no-export requires non-empty image-removal evidence with SVG/video both `not-requested`.

## Export Job Lifetime

- Image, SVG, and video share one active export slot per runtime store. A second export reports `export-busy`; it is not queued. Non-export controls/actions remain usable, and hiding or remounting the panel does not replace the job.
- Runtime captures one isolated, deeply readonly state snapshot when it accepts the export. Live edits apply to the next export, not an in-flight file. Product callbacks must treat their supplied `state` as immutable and use it instead of reading the live store.
- Raster and SVG `renderFrame` contexts include an `AbortSignal` named `signal`. Check `signal.throwIfAborted()` around asynchronous work and pass the signal to cancellable APIs. Cancellation is cooperative: runtime waits for actual callback/encoder settlement and cleanup; it never frees an in-use resource to pretend that a job finished.
- Root teardown and renderer-pipeline replacement cancel the affected export. Runtime checks cancellation again before downloading, so a late renderer, encoder, or `toBlob` result cannot download after cancellation. There is no product-owned queue or additional Cancel control.
- Runtime retains source, model, and renderer resources for the job and releases them after settlement. Image decoding is cached within that job only; repeated frames or assets sharing a resource reuse the decoded source while retaining their own scene transforms.
- The saved finite artboard crop, selected resolution and 30 FPS video cadence apply in both modes. Video evaluates immutable frame states on demand without a bounds prepass or retaining complete state copies.
- Low-level runtime export requests now require `signal` and readonly state; runtime scene rendering also receives the session image loader. Generated product code continues to supply `scene.rasterFrameRenderer` / `scene.vectorFrameRenderer` callbacks, not low-level exporters or resource owners. Cleanup failures remain failures, including when cancellation or rendering also failed.

## Image Export

- Every app with `Export PNG` exposes a separate `Image Export` section.
- `Image Export` uses two `select` controls in one compact two-column inline row:
  - `export.image.format`, default `png`, with exactly `PNG` and `JPG`, plus `SVG` only when `svgExportModule()` is enabled;
  - `export.image.resolution`, default `4k`, with `2K`, `4K`, and `8K`; normal schema applicability hides this control while SVG is selected and preserves its value for the next raster export. Format keeps the left half of the two-column row; the right half stays empty.
- Image-only apps place `Image Export` directly above sticky footer actions.
- Apps with both image and video export place `Image Export` immediately before `Video Export`.
- `imageExportModule()` owns the typed action/settings. Runtime resolves the current scene frame, selected format and resolution, allocates the exact backing, composites background plus visible runtime media/models, awaits `scene.rasterFrameRenderer`, encodes the selected artifact, downloads it, and reports typed progress/failures.
- Product code supplies only the shared deterministic `scene.rasterFrameRenderer.renderFrame` callback in scene coordinates. It must not allocate an export canvas, call `toBlob`/`toDataURL`, create object URLs, or download the artifact.
- The selected `export.image.resolution` must produce real 2048/4096/8192px long-edge PNG output for 2K/4K/8K. Retina sizing is only the fallback for current/omitted resolution.

When `rendererTechnique.gpu.export` selects VGPU, follow the canonical
[`Renderer Technique: Opt-In VGPU Setup`](../renderer-technique.md#opt-in-vgpu-setup)
before authoring export code. Each export call renders the exact artifact state
into a fixed offscreen VGPU target, reads its RGBA pixels, and paints them into the
runtime-supplied CanvasRenderingContext2D. Runtime still owns bounds, resolution,
background composition, validation, encoding, download, and typed failures; the
product never reuses a prior destination paint or encodes the canvas itself. A
preview-only VGPU selection adds no VGPU export requirement.

## Video Export

- Only products with video `user-requested` intent and non-empty explicit user-request evidence expose `Export Video`; animation and timeline behavior do not authorize it.
- Any app with `Export Video` must enable the bottom Toolcraft timeline.
- Apps with `Export Video` expose a separate `Video Export` section directly above sticky footer actions. When image export is also enabled, `Image Export` sits immediately before it.
- `Video Export` uses two `select` controls in one compact two-column inline row by default:
  - `export.video.format`, default `mp4`, with baseline `MP4` and `WebM` options;
  - `export.video.resolution`, default `current`, with baseline `Current` and `4K` options.
- Stack the pair only when labels or selected values would clip, and record that fit reason in the worklog.
- Runtime uses the pinned Mediabunny timestamped encoder to select an actually supported container and codec. It reports the real MIME/extension or a typed visible failure.
- `MOV` and `ProRes` are not baseline browser outputs; use them only with a custom encoder/transcoder plus acceptance and performance coverage.
- Use `getToolcraftVideoExportSize` for video dimensions. `current` uses current canvas/output size with even encoder-safe rounding; `4k` fits inside 3840x2160, preserves aspect ratio, and returns even dimensions.
- Runtime renders the same shared product frame callback at a fixed 30 FPS offline schedule, evaluates each immutable frame state at its timeline timestamp, and writes explicit packet timestamps/durations. Renderer wall-clock cost changes export latency only, never media cadence or duration.
- Product code must not instantiate `MediaRecorder` or `VideoEncoder`, call `canvas.captureStream()`, import `mediabunny`, or provide a wall-clock fallback.
- Protected browser acceptance decodes representative video frames, enumerates actual encoded packet timings, and proves dimensions, duration, cadence, background, and changing product pixels before publishing evidence.

## SVG Export

- Only products with SVG `user-requested` intent and non-empty explicit request evidence expose `Export SVG`.
- SVG means a standalone, self-contained, editable vector artifact. Raster-in-SVG (`image`, data URLs), `foreignObject`, scripts, event handlers, animation elements, external resources, and external `url(...)` references are rejected.
- SVG has no separate settings section or raster resolution. Combined image/SVG apps select SVG in Image Export and use the same still-export button. Runtime derives `width`, `height`, and `viewBox` from the same finite or Infinity scene frame used by artifact export.
- Use `svgExportModule()` and provide the renderer value as `scene.vectorFrameRenderer` through `composeToolcraftApp`. The product `svgExportRenderer` callback appends namespace-aware vector nodes only to the supplied detached group:

```ts
export const svgExportRenderer = {
  baseFileName: "column-graph",
  renderFrame: ({ container, frame, state }) => {
    const rect = container.ownerDocument.createElementNS(
      "http://www.w3.org/2000/svg",
      "rect",
    );
    rect.setAttribute("data-column-track", "true");
    rect.setAttribute("x", String(frame.x));
    rect.setAttribute("y", String(frame.y));
    rect.setAttribute("width", String(frame.width));
    rect.setAttribute("height", String(frame.height));
    rect.setAttribute("fill", String(state.values["appearance.foreground"]));
    container.append(rect);
  },
} satisfies ToolcraftProductSvgExportRenderer;
```

- Product code never receives the final `<svg>` root and never serializes XML, constructs the Blob, opens a file picker, creates an object URL, or downloads the artifact. Runtime owns root/frame/background assembly, strict validation and reparse, serialization, progress, typed failures, and `.svg` download.
- Canvas 2D, WebGL, WebGPU, photos, videos, and models are not automatically vectorized. If the requested product output cannot be represented as vector geometry/text, record the incompatibility instead of emitting a fake SVG.
- Browser coverage for combined image/SVG apps first selects SVG in the Format control, then activates the single Export SVG button. Format option coverage includes SVG; resolution coverage exercises PNG/JPG and proves absence during SVG plus restoration of its retained value.
- Acceptance declares `all-required-svg-export-behavior` and uses `expectToolcraftSvgExportArtifact` on the real Playwright `Download`. The protected recipe verifies the exact downloaded bytes, `.svg` filename, strict XML/namespace, dimensions/viewBox, vector-only self-containment, native decode, SHA-256 hash, and non-empty exact product element expectations before attaching `svg-export-artifact` evidence. Generic exported-artifact evidence cannot satisfy this requirement.

## Sticky Product Actions

- Export actions in sticky `panelActions` match the resolved artifact intent exactly. Explicit no-export products have no image, SVG, or video export action.
- Clipboard copy may be an additional product action, but it never changes or substitutes for the recorded artifact intent.
- Runtime button text and accessible names follow the selected format: `Export PNG` / `Export JPG` / `Export SVG` from `export.image.format`, and `Export MP4` / `Export WebM` from `export.video.format`. SVG-only products show fixed `Export SVG`. This applies immediately, after restore/import, Undo/Redo and reset. Typed backend roles and action values stay fixed; the shared still button retains its identity and dispatches the selected typed image or SVG action. Schema labels are metadata, not current-format authority. Product code must not rename or replace these actions. Keep the runtime export icon `upload-simple`. Changes during an export affect the next request, not the accepted job snapshot.
- Runtime export actions own their real Promise and report render/encode/download progress through the sticky footer indicator.
- Async non-export download/copy/generate/apply handlers return the real Promise from `actions.onPanelAction` and use `reportProgress(0..1)` when determinate progress is available.


=== PATH: toolcraft-main\examples\work-with-masks\package.json ===
{
  "name": "work-with-masks",
  "private": true,
  "license": "MIT",
  "type": "module",
  "packageManager": "pnpm@10.11.0",
  "scripts": {
    "ai:check": "node scripts/check-toolcraft-code-health.mjs",
    "dev": "node scripts/run-vite-on-free-port.mjs dev",
    "dev:restart": "node scripts/run-vite-on-free-port.mjs dev --toolcraft-restart",
    "build": "tsc -p tsconfig.json --noEmit && vite build",
    "preview": "node scripts/run-vite-on-free-port.mjs preview",
    "preview:restart": "node scripts/run-vite-on-free-port.mjs preview --toolcraft-restart",
    "reference:study": "node scripts/create-toolcraft-motion-reference-study.mjs",
    "docs:check": "node scripts/check-toolcraft-docs.mjs",
    "test": "node scripts/check-toolcraft-docs.mjs && node scripts/check-toolcraft-integrity.mjs && node --test scripts/*.test.mjs && vitest run src --passWithNoTests --reporter=default --reporter=./scripts/toolcraft-vitest-runtime-evidence-reporter.mjs",
    "test:browser": "playwright install chromium && playwright test --grep-invert \"browser perf:|toolcraft kernel:\"",
    "test:feature": "node scripts/gallery-workflow/feature.mjs",
    "toolcraft:renderer": "node scripts/toolcraft-renderer-provider.mjs",
    "typecheck": "tsc -p tsconfig.json --noEmit && node scripts/toolcraft-renderer-provider-typecheck.mjs",
    "verify:delivery": "node scripts/gallery-workflow/delivery.mjs",
    "verify:perf": "node scripts/run-browser-performance.mjs",
    "verify:kernel": "node scripts/run-kernel-benchmarks.mjs",
    "verify:receipt": "node scripts/toolcraft-verification-receipt.mjs validate"
  },
  "dependencies": {
    "@base-ui/react": "^1.4.1",
    "@dnd-kit/core": "^6.3.1",
    "@dnd-kit/sortable": "^10.0.0",
    "@dnd-kit/utilities": "^3.2.2",
    "@fontsource-variable/inter": "^5.2.8",
    "@gltf-transform/core": "4.4.1",
    "@gltf-transform/extensions": "4.4.1",
    "@phosphor-icons/react": "^2.1.10",
    "@tanstack/react-router": "1.170.6",
    "class-variance-authority": "^0.7.1",
    "clsx": "^2.1.1",
    "cmdk": "^1.1.1",
    "cross-spawn": "^7.0.6",
    "fflate": "0.8.3",
    "lucide-react": "^0.511.0",
    "mediabunny": "1.52.2",
    "meshoptimizer": "1.2.0",
    "motion": "^11.16.3",
    "react": "^19.2.0",
    "react-dom": "^19.2.0",
    "react-resizable-panels": "^4.10.0",
    "sonner": "^2.0.7",
    "tailwind-merge": "^3.5.0",
    "three": "0.185.1"
  },
  "devDependencies": {
    "@playwright/test": "^1.51.1",
    "postcss": "^8.5.6",
    "postcss-selector-parser": "^7.1.0",
    "@tailwindcss/vite": "^4.1.18",
    "@types/node": "22.19.19",
    "@types/react": "^19.2.14",
    "@types/react-dom": "^19.2.3",
    "@types/three": "0.185.0",
    "@vitejs/plugin-react": "^6.0.1",
    "fake-indexeddb": "6.2.5",
    "tailwindcss": "^4.1.18",
    "tw-animate-css": "^1.4.0",
    "typescript": "^6.0.3",
    "vite": "^8.0.0",
    "vitest": "^3.0.5"
  }
}


=== PATH: toolcraft-main\examples\neon-globe\e2e\product-landing-globe-background.spec.ts ===
import { expectToolcraftBackgroundOutputSemantics } from "./browser-background-output-evidence";
import { expectToolcraftInfinityCanvasBackgroundEvidence, observeInfinityCanvasBackground } from "./browser-infinity-canvas-evidence";
import { createToolcraftBrowserProofSession } from "./browser-proof-session";
import { expectToolcraftProductObservableToChange } from "./product-observable-helpers";
import { test } from "./toolcraft-product-test";
import {
  ACTIONS_TARGET,
  BACKGROUND_TARGET,
  INCLUDE_BACKGROUND_TARGET,
  INFINITY_TARGET,
  exportImage,
  fillControlText,
  inspectBackgroundImage,
} from "./product-landing-globe-helpers";

test("browser: background inclusion changes bounded globe background output", async ({
  page,
}) => {
  await page.goto("/");
  const session = await createToolcraftBrowserProofSession(page);
  const observePreview = session.observe(() => {
    const switchElement = document.querySelector<HTMLElement>(
      '[data-toolcraft-control-target="export.includeBackground"] [role="switch"]',
    );
    const checked = switchElement?.getAttribute("aria-checked") === "true";
    return {
      backgroundVisible: checked,
      outputSignature: checked ? "background:on" : "background:off",
    };
  });

  await expectToolcraftBackgroundOutputSemantics(
    observePreview,
    session.controlAction(INCLUDE_BACKGROUND_TARGET, async (control) => {
      await control.getByRole("switch").click();
    }),
    { backgroundVisible: false, outputSignature: "background:off" },
    session.targetAction(ACTIONS_TARGET, (currentPage) => exportImage(currentPage)),
    (download) => inspectBackgroundImage(page, download),
    {
      requirementId: "background.include",
      stabilityIntervalMs: 0,
      target: INCLUDE_BACKGROUND_TARGET,
    },
  );

  const backgroundExcluded = await observeInfinityCanvasBackground(page);
  await page
    .locator(`[data-toolcraft-control-target="${INCLUDE_BACKGROUND_TARGET}"] [role="switch"]`)
    .click();
  const backgroundRestored = await observeInfinityCanvasBackground(page);
  await page
    .locator(`[data-toolcraft-control-target="${INFINITY_TARGET}"] [role="switch"]`)
    .click();
  const infinite = await observeInfinityCanvasBackground(page);
  await expectToolcraftInfinityCanvasBackgroundEvidence(
    { backgroundExcluded, backgroundRestored, infinite },
    {
      expectedBackgroundColor: "#000000",
      requirementId: "background.include",
      target: INCLUDE_BACKGROUND_TARGET,
    },
  );
});

test("browser: background color changes globe canvas fill", async ({ page }) => {
  await page.goto("/");
  const session = await createToolcraftBrowserProofSession(page);
  await expectToolcraftProductObservableToChange(
    session,
    session.controlAction(BACKGROUND_TARGET, (control) =>
      fillControlText(control, "#101820"),
    ),
    { requirementId: "background.color", stabilityIntervalMs: 0 },
  );
});


=== PATH: toolcraft-main\starter\src\app\acceptance\artifact-export-request-evidence.ts ===
export {
  getToolcraftUserRequestEvidenceErrors as getToolcraftExportRequestEvidenceErrors,
  type ToolcraftUserRequestEvidence as ToolcraftExportRequestEvidence,
} from "./user-request-evidence";


=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\integrations\vgpu\export.ts ===
import { frame, type Frame, type Target } from "vgpu";

import type {
  ToolcraftVgpuProvider,
  ToolcraftVgpuProviderState,
} from "./provider";
import { compositeStraightAlphaSourceOver } from "./rgba-composite";

export type ToolcraftVgpuExportFailureCode =
  | "vgpu-export-disposed"
  | "vgpu-export-device-lost"
  | "vgpu-export-failed"
  | "vgpu-export-not-ready"
  | "vgpu-export-unsupported";

export class ToolcraftVgpuExportError extends Error {
  readonly code: ToolcraftVgpuExportFailureCode;

  constructor(
    code: ToolcraftVgpuExportFailureCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ToolcraftVgpuExportError";
    this.code = code;
  }
}

export type ToolcraftVgpuExportFrameInput = Readonly<{
  context: Pick<CanvasRenderingContext2D, "getImageData" | "putImageData">;
  height: number;
  imageDataConstructor?: typeof ImageData;
  provider: Pick<
    ToolcraftVgpuProvider,
    "getState" | "withExportTarget"
  >;
  render: (currentFrame: Frame, output: Target) => void;
  width: number;
}>;

function providerStateError(
  state: Exclude<ToolcraftVgpuProviderState, { status: "ready" }>,
): ToolcraftVgpuExportError {
  switch (state.status) {
    case "disposed":
      return new ToolcraftVgpuExportError("vgpu-export-disposed", state.message);
    case "unsupported":
      return new ToolcraftVgpuExportError(
        "vgpu-export-unsupported",
        state.message,
      );
    case "device-lost":
      return new ToolcraftVgpuExportError(
        "vgpu-export-device-lost",
        state.message,
        { cause: state.reason },
      );
    case "failed":
      return new ToolcraftVgpuExportError("vgpu-export-failed", state.message, {
        cause: state.error,
      });
    case "initializing":
      return new ToolcraftVgpuExportError(
        "vgpu-export-not-ready",
        "The VGPU renderer is still initializing.",
      );
  }
}

function assertExportSize(width: number, height: number): number {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new RangeError(
      "VGPU export dimensions must be positive safe integers.",
    );
  }
  const expectedByteLength = width * height * 4;
  if (!Number.isSafeInteger(expectedByteLength)) {
    throw new RangeError("VGPU export byte length exceeds the safe integer range.");
  }
  return expectedByteLength;
}

function resolveImageDataConstructor(
  override: typeof ImageData | undefined,
): typeof ImageData {
  if (override) {
    return override;
  }
  if (typeof ImageData === "undefined") {
    throw new Error("ImageData is unavailable in this export environment.");
  }
  return ImageData;
}

export async function renderToolcraftVgpuExportFrame({
  context,
  height,
  imageDataConstructor,
  provider,
  render,
  width,
}: ToolcraftVgpuExportFrameInput): Promise<void> {
  const expectedByteLength = assertExportSize(width, height);
  const initialState = provider.getState();
  if (initialState.status !== "ready") {
    throw providerStateError(initialState);
  }

  try {
    const rgba = await provider.withExportTarget(
      [width, height],
      async (gpu, output) => {
        const renderAttempt: { error: unknown; failed: boolean } = {
          error: undefined,
          failed: false,
        };
        const submitted = frame(gpu, (currentFrame) => {
          try {
            render(currentFrame, output);
          } catch (error) {
            renderAttempt.error = error;
            renderAttempt.failed = true;
          }
        });
        await submitted.done;
        await gpu.settled();
        if (renderAttempt.failed) {
          throw renderAttempt.error;
        }
        const readback = await output.read();
        if (readback.byteLength !== expectedByteLength) {
          throw new RangeError(
            `VGPU export readback returned ${readback.byteLength} bytes; expected ${expectedByteLength}.`,
          );
        }
        const settledState = provider.getState();
        if (settledState.status !== "ready") {
          throw providerStateError(settledState);
        }
        return readback;
      },
    );
    const postLeaseState = provider.getState();
    if (postLeaseState.status !== "ready") {
      throw providerStateError(postLeaseState);
    }
    const destination = context.getImageData(0, 0, width, height);
    if (destination.data.byteLength !== expectedByteLength) {
      throw new RangeError(
        `VGPU export destination returned ${destination.data.byteLength} bytes; expected ${expectedByteLength}.`,
      );
    }
    const composited = compositeStraightAlphaSourceOver(
      destination.data,
      rgba,
    );

    const ImageDataConstructor = resolveImageDataConstructor(
      imageDataConstructor,
    );
    context.putImageData(
      new ImageDataConstructor(composited, width, height),
      0,
      0,
    );
  } catch (error) {
    if (error instanceof ToolcraftVgpuExportError) {
      throw error;
    }
    const currentState = provider.getState();
    if (currentState.status !== "ready") {
      throw providerStateError(currentState);
    }
    throw new ToolcraftVgpuExportError(
      "vgpu-export-failed",
      "The VGPU export frame failed.",
      { cause: error },
    );
  }
}


=== PATH: toolcraft-main\starter\src\toolcraft\runtime\modules\built-ins\media-source\media-source-module.ts ===
import { validateContribution } from "./declaration";
import { TOOLCRAFT_MEDIA_SOURCE_KINDS } from "../../contract/contribution";
import { createBuiltInToolcraftProductModuleDefinition } from "../../contract/module-definition";

const mediaSourceModuleDefinition =
  createBuiltInToolcraftProductModuleDefinition({
    contributions: [
      {
        id: "media-source.policy",
        kind: "media-policy",
        moduleId: "media-source",
        policy: "source-workflow",
        sourceKinds: TOOLCRAFT_MEDIA_SOURCE_KINDS,
      },
      {
        id: "media-source.persistence",
        kind: "persistence-requirement",
        moduleId: "media-source",
        slice: "media",
      },
    ],
    defaultProviders: [],
    id: "media-source",
    portRequirements: [],
    provides: ["media.source"],
    requires: [],
  }, validateContribution);

export function mediaSourceModule() {
  return mediaSourceModuleDefinition;
}


=== PATH: toolcraft-main\examples\work-with-masks\toolcraft\renderer-providers\vgpu\tests\public-entry.typecheck.ts ===
import type { Clock, Frame, Gpu, Surface, Target } from "vgpu";

import {
  advanceToolcraftVgpuAutonomousClock,
  createToolcraftVgpuTargetPresentation,
  createToolcraftVgpuProvider,
  getToolcraftVgpuRuntimeAttributes,
  renderToolcraftVgpuExportFrame,
  resolveToolcraftVgpuBackingSize,
  syncToolcraftVgpuClock,
  synchronizeToolcraftVgpuSurface,
  ToolcraftVgpuExportError,
  type ToolcraftVgpuClockState,
  type ToolcraftVgpuConfiguredSurface,
  type ToolcraftVgpuExportFailureCode,
  type ToolcraftVgpuExportFrameInput,
  type ToolcraftVgpuProvider,
  type ToolcraftVgpuProviderState,
  type ToolcraftVgpuTimelineClockInput,
  type ToolcraftVgpuTargetPresentation,
  type ToolcraftVgpuTargetPresentationSnapshot,
} from "../../../../src/toolcraft/integrations/vgpu/index";

declare const canvas: HTMLCanvasElement;
declare const configuredSurface: ToolcraftVgpuConfiguredSurface;
declare const context: CanvasRenderingContext2D;
declare const clock: Clock;
declare const currentFrame: Frame;
declare const gpu: Gpu;

const provider: ToolcraftVgpuProvider = createToolcraftVgpuProvider({
  init: async () => gpu,
  navigator: { gpu: {} },
});
const targetPresentation: ToolcraftVgpuTargetPresentation =
  createToolcraftVgpuTargetPresentation({ provider });
const targetPresentationSnapshot: ToolcraftVgpuTargetPresentationSnapshot =
  targetPresentation.getSnapshot();
const state: ToolcraftVgpuProviderState = provider.getState();
const surface: Surface = provider.createSurface(canvas, [1600, 900]);
const targetResult: Promise<Target> = provider.withExportTarget(
  [1600, 900],
  async (_gpu, output) => output,
);
const backing: readonly [number, number] | null =
  resolveToolcraftVgpuBackingSize({
    cssHeight: 450,
    cssWidth: 800,
    devicePixelRatio: 1,
    renderScale: 2,
  });
const next: ToolcraftVgpuConfiguredSurface | null =
  synchronizeToolcraftVgpuSurface({
    canvas,
    current: configuredSurface,
    frame: {
      cssHeight: 450,
      cssWidth: 800,
      devicePixelRatio: 1,
      renderScale: 2,
    },
    provider,
  });
const attributes: Readonly<Record<string, string | undefined>> =
  getToolcraftVgpuRuntimeAttributes(
    state,
    next ? { mode: "canvas-surface", surface: next } : null,
  );
const clockInput: ToolcraftVgpuTimelineClockInput = {
  previousSeconds: 0.5,
  seconds: 1,
};
const clockState: ToolcraftVgpuClockState = syncToolcraftVgpuClock(
  clock,
  clockInput,
);
advanceToolcraftVgpuAutonomousClock(clock, 1 / 60);
const exportInput: ToolcraftVgpuExportFrameInput = {
  context,
  height: 900,
  provider,
  render: (submittedFrame, output) => {
    const typedFrame: Frame = submittedFrame;
    const typedOutput: Target = output;
    void [typedFrame, typedOutput];
  },
  width: 1600,
};
const exported: Promise<void> = renderToolcraftVgpuExportFrame(exportInput);
const errorCode: ToolcraftVgpuExportFailureCode = new ToolcraftVgpuExportError(
  "vgpu-export-failed",
  "failed",
).code;

function assertReadonlyState(snapshot: ToolcraftVgpuProviderState) {
  // @ts-expect-error Provider states are immutable snapshots.
  snapshot.status = "failed";
}

function assertReadonlyReadyState(
  readyState: Extract<ToolcraftVgpuProviderState, { status: "ready" }>,
) {
  // @ts-expect-error Ready-state resources are readonly.
  readyState.gpu = gpu;
}

void [
  assertReadonlyReadyState,
  assertReadonlyState,
  attributes,
  backing,
  clockState,
  currentFrame,
  errorCode,
  exported,
  surface,
  targetPresentation,
  targetPresentationSnapshot,
  targetResult,
];


=== PATH: toolcraft-main\examples\work-with-masks\e2e\app-browser-model-performance.spec.ts ===
import { expect, test } from "@playwright/test";

import { deriveToolcraftModelPerformancePaths } from "@/toolcraft/runtime";

import { appSchema } from "../src/app/app-schema";
import {
  createToolcraftModelCompatibilityFixtures,
  createToolcraftModelPressureFixture,
} from "./performance-model-import-fixtures";
import { createToolcraftModelAppearanceFixtures } from "./performance-model-import-appearance-fixtures";
import {
  importToolcraftModelFixture,
  measureToolcraftModelCacheReuse,
  measureToolcraftModelImport,
  measureToolcraftModelOrbit,
  measureToolcraftModelRejectedImport,
  measureToolcraftModelRemoval,
  measureToolcraftModelRepair,
  prepareToolcraftModelPerformancePage,
} from "./performance-model-import-helpers";
import {
  expectToolcraftModelAppearancePixels,
  expectToolcraftModelPixelParity,
  expectToolcraftModelRenderedPixels,
} from "./performance-model-pixel-helpers";

const modelPaths = deriveToolcraftModelPerformancePaths(appSchema);
const importPaths = modelPaths.filter((path) => path.kind === "import");
const appearanceFixtures = createToolcraftModelAppearanceFixtures();

test.setTimeout(180_000);

for (const path of importPaths) {
  for (const { encoding, format } of createToolcraftModelCompatibilityFixtures(path.formats)) {
    test(`browser perf: model ${path.target} imports ${format} ${encoding}`, async ({ page }) => {
      await prepareToolcraftModelPerformancePage(page, path.target);
      const fixture = createToolcraftModelCompatibilityFixtures(path.formats).find(
        (candidate) => candidate.format === format && candidate.encoding === encoding,
      );
      if (!fixture) throw new Error(`Missing ${format} ${encoding} fixture.`);
      await measureToolcraftModelImport(page, path, fixture);
    });
  }

  for (const appearanceCase of appearanceFixtures.filter(({ fixture }) =>
    path.formats.includes(fixture.format),
  )) {
    test(`browser perf: model ${path.target} appearance ${appearanceCase.id}`, async ({
      page,
    }, testInfo) => {
      await prepareToolcraftModelPerformancePage(page, path.target);
      if (appearanceCase.expected.outcome === "rejected") {
        await measureToolcraftModelRejectedImport(page, path, appearanceCase.fixture);
        await expect(page.locator('[data-slot="file-drop-feedback"]')).toHaveAttribute(
          "data-file-drop-feedback-code",
          appearanceCase.expected.rejectionCode!,
        );
        return;
      }
      await measureToolcraftModelImport(page, path, appearanceCase.fixture);
      const pixels = await expectToolcraftModelRenderedPixels(page, path.target);
      expectToolcraftModelAppearancePixels(
        pixels,
        appearanceCase.expected.appearance,
        appearanceCase.expected.materialSignature,
      );
      await testInfo.attach("model-pixels", {
        body: JSON.stringify({ expected: appearanceCase.expected, pixels }),
        contentType: "application/json",
      });
      if (appearanceCase.expected.warningCode) {
        await expect(page.locator('[data-slot="file-drop-feedback"]')).toHaveAttribute(
          "data-file-drop-feedback-code",
          appearanceCase.expected.warningCode,
        );
        await expect(page.getByRole("button", { name: "Repair model geometry" })).toHaveCount(0);
      }
    });
  }

  const objFolder = appearanceFixtures.find(({ id }) => id === "obj-material-folder");
  const objZip = appearanceFixtures.find(({ id }) => id === "obj-material-zip");
  if (objFolder && objZip && path.formats.includes("obj")) {
    test(`browser: model ${path.target} folder and ZIP preserve equivalent pixels`, async ({
      page,
    }) => {
      await prepareToolcraftModelPerformancePage(page, path.target);
      await measureToolcraftModelImport(page, path, objFolder.fixture);
      const folderPixels = await expectToolcraftModelRenderedPixels(page, path.target);
      await prepareToolcraftModelPerformancePage(page, path.target);
      await measureToolcraftModelImport(page, path, objZip.fixture);
      const zipPixels = await expectToolcraftModelRenderedPixels(page, path.target);
      expectToolcraftModelPixelParity(folderPixels, zipPixels);
    });
  }

  const cacheFixture = appearanceFixtures.find(
    ({ id, fixture }) => id === "textured-glb" && path.formats.includes(fixture.format),
  );
  if (cacheFixture) {
    test(`browser perf: model ${path.target} presentation cache reuse`, async ({ page }) => {
      await prepareToolcraftModelPerformancePage(page, path.target);
      await measureToolcraftModelCacheReuse(page, path, cacheFixture.fixture);
    });
  }

  const removalFixture = appearanceFixtures.find(
    ({ id, fixture }) => id === "standalone-fallback-glb" && path.formats.includes(fixture.format),
  );
  if (removalFixture) {
    test(`browser perf: model ${path.target} resource cleanup after removal`, async ({ page }) => {
      await prepareToolcraftModelPerformancePage(page, path.target);
      await measureToolcraftModelRemoval(page, path, removalFixture.fixture);
    });
  }
}

for (const path of modelPaths) {
  for (const dimension of path.dimensions) {
    test(`browser perf: model ${path.target} ${path.kind} ${dimension.id} at development pressure`, async ({
      page,
    }) => {
      await prepareToolcraftModelPerformancePage(page, path.target);
      const fixture = createToolcraftModelPressureFixture(path, dimension.id);

      if (path.kind === "import") {
        await measureToolcraftModelImport(page, path, fixture);
        return;
      }

      await importToolcraftModelFixture(page, path, fixture);
      if (path.kind === "analysis-repair") {
        await measureToolcraftModelRepair(page, path);
        return;
      }

      await measureToolcraftModelOrbit(page, path);
    });
  }
}


=== PATH: toolcraft-main\examples\neon-globe\src\toolcraft\runtime\source-assets\source-asset-presentation-resources.ts ===
export type ToolcraftPresentationResourceHandle = {
  release: () => void;
  url: string;
};

export type ToolcraftSourceAssetPresentationResources = {
  dispose: () => void;
  retain: (
    resourceRef: string,
    contentType: string,
  ) => Promise<ToolcraftPresentationResourceHandle>;
};

type PresentationResourceEntry = {
  abortController: AbortController;
  count: number;
  releaseResourceRef: () => void;
  url?: string;
  urlPromise: Promise<string>;
};

export function createToolcraftSourceAssetPresentationResources({
  createObjectUrl,
  resolveResource,
  retainResourceRef,
  revokeObjectUrl = (url: string) => URL.revokeObjectURL(url),
}: {
  createObjectUrl?: (blob: Blob) => string;
  resolveResource: (
    ref: string,
    options: Readonly<{ signal: AbortSignal }>,
  ) => Promise<Uint8Array | null>;
  retainResourceRef: (ref: string) => () => void;
  revokeObjectUrl?: (url: string) => void;
}): ToolcraftSourceAssetPresentationResources {
  const entries = new Map<string, PresentationResourceEntry>();
  let disposed = false;

  const releaseEntry = (
    resourceRef: string,
    entry: PresentationResourceEntry,
  ): void => {
    entry.count -= 1;

    if (entry.count > 0 || entries.get(resourceRef) !== entry) {
      return;
    }

    entries.delete(resourceRef);
    entry.abortController.abort();
    entry.releaseResourceRef();

    if (entry.url?.startsWith("blob:")) {
      revokeObjectUrl(entry.url);
    }
  };

  return {
    dispose() {
      if (disposed) {
        return;
      }

      disposed = true;

      for (const [resourceRef, entry] of entries) {
        entry.count = 1;
        releaseEntry(resourceRef, entry);
      }
    },
    async retain(resourceRef, contentType) {
      if (disposed) {
        throw new Error("Source asset presentation resources are disposed.");
      }

      let entry = entries.get(resourceRef);

      if (entry) {
        entry.count += 1;
      } else {
        const abortController = new AbortController();
        const releaseResourceRef = retainResourceRef(resourceRef);
        const nextEntry: PresentationResourceEntry = {
          abortController,
          count: 1,
          releaseResourceRef,
          urlPromise: Promise.resolve(""),
        };
        nextEntry.urlPromise = resolveResource(resourceRef, {
          signal: abortController.signal,
        }).then((bytes) => {
          if (!bytes) {
            throw new Error(`Binary media resource "${resourceRef}" is unavailable.`);
          }

          const blobBytes = new Uint8Array(bytes);
          const url = createObjectUrl
            ? createObjectUrl(
                new Blob([blobBytes.buffer], { type: contentType }),
              )
            : typeof URL.createObjectURL === "function"
              ? URL.createObjectURL(
                  new Blob([blobBytes.buffer], { type: contentType }),
                )
              : `data:${contentType};base64,${btoa(
                  String.fromCharCode(...blobBytes),
                )}`;

          if (disposed || abortController.signal.aborted) {
            if (url.startsWith("blob:")) {
              revokeObjectUrl(url);
            }
            throw new Error("Source asset presentation resource was released.");
          }

          nextEntry.url = url;
          return url;
        });
        entries.set(resourceRef, nextEntry);
        entry = nextEntry;
      }

      try {
        const url = await entry.urlPromise;
        let released = false;

        return {
          release: () => {
            if (released) {
              return;
            }

            released = true;
            releaseEntry(resourceRef, entry);
          },
          url,
        };
      } catch (error) {
        releaseEntry(resourceRef, entry);
        throw error;
      }
    },
  };
}


=== PATH: toolcraft-main\starter\e2e\browser-vgpu-surface-fixture.ts ===
import { effect, frame } from "vgpu";
import { createToolcraftVgpuProvider, synchronizeToolcraftVgpuSurface, createToolcraftVgpuTargetPresentation, renderToolcraftVgpuExportFrame, ToolcraftVgpuExportError } from "../src/toolcraft/integrations/vgpu";

const canvas = document.querySelector("canvas")!;
const provider = createToolcraftVgpuProvider();
const state = await provider.whenInitialized();
if (state.status !== "ready") throw new Error(`VGPU unavailable: ${state.status}`);
const gpu = state.gpu;
let size = { cssWidth: 64, cssHeight: 48, devicePixelRatio: 1, renderScale: 2 };
let configured = synchronizeToolcraftVgpuSurface({ canvas, current: null, frame: size, provider })!;
const originalSurface = configured.surface;
const red = effect(gpu, "@fragment fn main() -> @location(0) vec4f { return vec4f(0.5, 0.0, 0.0, 0.5); }");
const green = effect(gpu, "@fragment fn main() -> @location(0) vec4f { return vec4f(0.0, 0.5, 0.0, 0.5); }");
let count = 0;

async function draw() {
  const submitted = frame(gpu, (current) => current.pass(configured.surface, count === 0 ? red : green));
  await submitted.done;
  await gpu.settled();
  if (provider.getState().status !== "ready") throw new Error("VGPU failed after submission");
  canvas.dataset.frames = String(++count);
}

document.getElementById("next")!.onclick = () => { void draw(); };
document.getElementById("resize")!.onclick = async () => {
  size = { ...size, cssWidth: 80, cssHeight: 40 };
  configured = synchronizeToolcraftVgpuSurface({ canvas, current: configured, frame: size, provider })!;
  if (configured.surface !== originalSurface) throw new Error("Resize replaced the surface");
  await draw();
};
document.getElementById("dispose")!.onclick = () => {
  provider.dispose();
  canvas.dataset.disposed = String(originalSurface.disposed);
};
await draw();

const targetPresentation = createToolcraftVgpuTargetPresentation({ provider });
const straightRed = effect(gpu, "@fragment fn main() -> @location(0) vec4f { return vec4f(1.0, 0.0, 0.0, 0.5); }");
document.getElementById("offscreen")!.onclick = async () => {
  const readback = document.getElementById("readback") as HTMLCanvasElement;
  await targetPresentation.commit({ canvas: readback,
    frame: { cssWidth: 8, cssHeight: 8, devicePixelRatio: 2, renderScale: 2 },
    render: async (_gpu, target) => {
      await frame(gpu, (current) => current.pass(target, straightRed)).done;
      await gpu.settled();
    },
  });
  const exported = document.getElementById("export") as HTMLCanvasElement;
  exported.width = 8; exported.height = 8;
  const context = exported.getContext("2d")!;
  context.fillStyle = "blue"; context.fillRect(0, 0, 8, 8);
  await renderToolcraftVgpuExportFrame({ provider, context, width: 8, height: 8,
    render: (current, target) => current.pass(target, straightRed) });
  document.getElementById("offscreen-status")!.textContent = "committed";
};
document.getElementById("unsupported")!.onclick = async () => {
  const unavailable = createToolcraftVgpuProvider({ navigator: null });
  await unavailable.whenInitialized();
  try {
    await renderToolcraftVgpuExportFrame({ provider: unavailable,
      context: (document.getElementById("export") as HTMLCanvasElement).getContext("2d")!,
      width: 1, height: 1, render: () => {} });
    throw new Error("Unavailable provider unexpectedly exported");
  } catch (error) {
    if (!(error instanceof ToolcraftVgpuExportError)) throw error;
    document.getElementById("unsupported-status")!.textContent = error.code;
  } finally { unavailable.dispose(); }
};


=== PATH: toolcraft-main\examples\neon-globe\.agents\skills\figma-implement-design\SKILL.md ===
---
name: figma-implement-design
description: Use to translate inspected Figma structure into a production-ready Toolcraft generated app.
---

# Toolcraft Figma Implementation

Use this skill after Figma context has been inspected and the task is to build or
update a Toolcraft generated app from that design.

## Process

1. Map Figma sections, components, and visual entities to product output and
   schema controls.
2. Use built-in Toolcraft controls before custom controls.
3. Keep app UI out of `canvasContent`; render product output there only.
4. Preserve the Toolcraft runtime canvas backing.
5. Add acceptance, browser, and performance coverage for every visible product
   entity.

## Toolcraft Rule

Build through `defineToolcraft` and `ToolcraftApp`. Do not recreate Toolcraft
panels, toolbar, controls, canvas, layers, or timeline by hand.


=== PATH: toolcraft-main\examples\frozen-matter\src\toolcraft\ui\components\composites\badge.tsx ===
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "../../lib/utils";

const badgeVariants = cva(
  "group/badge inline-flex h-[18px] w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-[0.6875rem] font-medium whitespace-nowrap transition-all focus-visible:border-[color:var(--ring)] focus-visible:ring-[3px] focus-visible:ring-[color:color-mix(in_oklab,var(--ring)_50%,transparent)] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-[color:var(--destructive)] aria-invalid:ring-[color:color-mix(in_oklab,var(--destructive)_20%,transparent)] dark:aria-invalid:ring-[color:color-mix(in_oklab,var(--destructive)_40%,transparent)] [&>svg]:pointer-events-none [&>svg]:size-2.5!",
  {
    variants: {
      variant: {
        default:
          "bg-[color:var(--primary)] text-[color:var(--primary-foreground)] [a]:hover:bg-[color:color-mix(in_oklab,var(--primary)_80%,transparent)]",
        secondary:
          "border-[color:color-mix(in_oklab,var(--border)_10%,transparent)] bg-[color:color-mix(in_oklab,var(--secondary)_12%,transparent)] text-[color:var(--secondary-foreground)] [a]:hover:bg-[color:color-mix(in_oklab,var(--secondary)_20%,transparent)]",
        warning:
          "border-[color:color-mix(in_oklab,var(--attention)_30%,transparent)] bg-[color:color-mix(in_oklab,var(--attention)_15%,transparent)] text-[color:var(--attention)] [a]:hover:border-[color:color-mix(in_oklab,var(--attention)_60%,transparent)] [a]:hover:bg-[color:color-mix(in_oklab,var(--attention)_25%,transparent)] [a]:hover:text-[color:var(--attention)]",
        destructive:
          "border-[color:color-mix(in_oklab,var(--destructive)_30%,transparent)] bg-[color:color-mix(in_oklab,var(--destructive)_15%,transparent)] text-[color:var(--destructive)] focus-visible:border-[color:var(--destructive)] focus-visible:ring-[color:color-mix(in_oklab,var(--destructive)_20%,transparent)] dark:focus-visible:ring-[color:color-mix(in_oklab,var(--destructive)_40%,transparent)] [a]:hover:border-[color:color-mix(in_oklab,var(--destructive)_60%,transparent)] [a]:hover:bg-[color:color-mix(in_oklab,var(--destructive)_25%,transparent)] [a]:hover:text-[color:var(--destructive)]",
        outline:
          "border-[color:color-mix(in_oklab,var(--border)_12%,transparent)] bg-[color:color-mix(in_oklab,var(--input)_10%,transparent)] text-[color:var(--foreground)] [a]:hover:!border-[color:color-mix(in_oklab,var(--border)_20%,transparent)] [a]:hover:bg-[color:color-mix(in_oklab,var(--input)_15%,transparent)] [a]:hover:text-[color:var(--foreground)]",
        emphasisOutline:
          "border-[color:color-mix(in_oklab,var(--border)_10%,transparent)] bg-[color:color-mix(in_oklab,var(--input)_10%,transparent)] text-[color:color-mix(in_oklab,var(--foreground)_80%,transparent)] [a]:hover:!border-[color:color-mix(in_oklab,var(--border)_20%,transparent)] [a]:hover:bg-[color:color-mix(in_oklab,var(--input)_15%,transparent)] [a]:hover:text-[color:color-mix(in_oklab,var(--foreground)_80%,transparent)]",
        mutedOutline:
          "border-[color:color-mix(in_oklab,var(--border)_10%,transparent)] bg-[color:color-mix(in_oklab,var(--input)_10%,transparent)] text-[color:color-mix(in_oklab,var(--foreground)_40%,transparent)] [a]:hover:!border-[color:color-mix(in_oklab,var(--border)_20%,transparent)] [a]:hover:bg-[color:color-mix(in_oklab,var(--input)_15%,transparent)] [a]:hover:text-[color:color-mix(in_oklab,var(--foreground)_40%,transparent)]",
        ghost:
          "hover:bg-[color:var(--muted)] hover:text-[color:var(--muted-foreground)] dark:hover:bg-[color:color-mix(in_oklab,var(--muted)_50%,transparent)]",
        link: "text-[color:var(--primary)] underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({
  children,
  className,
  shimmer = false,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & {
    shimmer?: boolean;
  }) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
        children: shimmer ? (
          <span className="chat-thinking-shimmer-text">{children}</span>
        ) : (
          children
        ),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  });
}

export { Badge, badgeVariants };


=== PATH: toolcraft-main\examples\frozen-matter\scripts\toolcraft-product-dependency-graph.mjs ===
import fs from "node:fs";
import path from "node:path";

import {
  collectToolcraftStaticModuleSpecifiers,
  loadToolcraftLocalModuleAliases,
  resolveToolcraftLocalDependency,
  toolcraftModuleExtensions,
} from "./toolcraft-product-dependency-resolution.mjs";

export { loadToolcraftLocalModuleAliases };

function compareCodeUnits(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function toPosixPath(value) {
  return value.split(path.sep).join("/");
}

function canonicalizeCycle(cycle) {
  const nodes = cycle.slice(0, -1);
  const rotations = nodes.map((_, index) => {
    const rotated = [...nodes.slice(index), ...nodes.slice(0, index)];
    return [...rotated, rotated[0]];
  });
  return rotations.sort((left, right) =>
    compareCodeUnits(left.join("\0"), right.join("\0")),
  )[0];
}

function findStronglyConnectedComponents(adjacency) {
  const components = [];
  const indexByNode = new Map();
  const lowLinkByNode = new Map();
  const stack = [];
  const stacked = new Set();
  let nextIndex = 0;

  function visit(node) {
    indexByNode.set(node, nextIndex);
    lowLinkByNode.set(node, nextIndex);
    nextIndex += 1;
    stack.push(node);
    stacked.add(node);

    for (const dependency of adjacency.get(node) ?? []) {
      if (!indexByNode.has(dependency)) {
        visit(dependency);
        lowLinkByNode.set(
          node,
          Math.min(lowLinkByNode.get(node), lowLinkByNode.get(dependency)),
        );
      } else if (stacked.has(dependency)) {
        lowLinkByNode.set(
          node,
          Math.min(lowLinkByNode.get(node), indexByNode.get(dependency)),
        );
      }
    }

    if (lowLinkByNode.get(node) !== indexByNode.get(node)) return;
    const component = [];
    let member;
    do {
      member = stack.pop();
      stacked.delete(member);
      component.push(member);
    } while (member !== node);
    components.push(component.sort(compareCodeUnits));
  }

  for (const node of [...adjacency.keys()].sort(compareCodeUnits)) {
    if (!indexByNode.has(node)) visit(node);
  }
  return components;
}

function reconstructCycle(predecessor, current, start) {
  const reversed = [current];
  while (reversed.at(-1) !== start) {
    reversed.push(predecessor.get(reversed.at(-1)));
  }
  return canonicalizeCycle([...reversed.reverse(), start]);
}

function findShortestCycleInComponent(adjacency, component) {
  const members = new Set(component);
  let shortest;
  for (const start of component) {
    const queue = [start];
    const predecessor = new Map([[start, null]]);
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor];
      for (const dependency of adjacency.get(current) ?? []) {
        if (!members.has(dependency)) continue;
        if (dependency === start) {
          const candidate = reconstructCycle(predecessor, current, start);
          if (
            !shortest ||
            candidate.length < shortest.length ||
            (candidate.length === shortest.length &&
              compareCodeUnits(candidate.join("\0"), shortest.join("\0")) < 0)
          ) {
            shortest = candidate;
          }
          continue;
        }
        if (!predecessor.has(dependency)) {
          predecessor.set(dependency, current);
          queue.push(dependency);
        }
      }
    }
  }
  return shortest;
}

function findShortestCycles(adjacency) {
  return findStronglyConnectedComponents(adjacency)
    .filter(
      (component) =>
        component.length > 1 ||
        (adjacency.get(component[0]) ?? []).includes(component[0]),
    )
    .map((component) => findShortestCycleInComponent(adjacency, component))
    .filter(Boolean)
    .sort((left, right) => compareCodeUnits(left.join("\0"), right.join("\0")));
}

export function getToolcraftProductDependencyCycleViolations({
  aliases = [],
  entries,
  ignoredFilePatterns = [],
  includedFilePatterns = [],
  rootDir,
}) {
  const productionEntries = entries.filter(
    (entry) =>
      entry.owner === "product" &&
      entry.role === "production" &&
      toolcraftModuleExtensions.includes(path.extname(entry.repoPath)) &&
      (includedFilePatterns.length === 0 ||
        includedFilePatterns.some((pattern) => pattern.test(entry.repoPath))) &&
      !ignoredFilePatterns.some((pattern) => pattern.test(entry.repoPath)),
  );
  const entryByAbsolutePath = new Map(
    productionEntries.map((entry) => [path.resolve(entry.absolutePath), entry]),
  );
  const adjacency = new Map();

  for (const entry of productionEntries) {
    const dependencies = new Set();
    const source = fs.readFileSync(entry.absolutePath, "utf8");
    for (const specifier of collectToolcraftStaticModuleSpecifiers(
      entry.absolutePath,
      source,
    )) {
      const resolved = resolveToolcraftLocalDependency({
        aliases,
        entryByAbsolutePath,
        importer: entry,
        rootDir,
        specifier,
      });
      if (resolved) dependencies.add(entryByAbsolutePath.get(resolved).repoPath);
    }
    adjacency.set(entry.repoPath, [...dependencies].sort(compareCodeUnits));
  }

  return findShortestCycles(adjacency).map((cycle) => ({
    cycle: cycle.map(toPosixPath),
    reason: "Product production modules must form an acyclic dependency graph.",
    repoPath: cycle[0],
  }));
}


=== PATH: toolcraft-main\starter\scripts\playwright-containing-file.mjs ===
import path from "node:path";

function isTrimmedString(value) {
  return typeof value === "string" && value.length > 0 && value.trim() === value;
}

export function getToolcraftPlaywrightProjectRoot(config) {
  const configFile = config?.configFile;
  if (!isTrimmedString(configFile) || !path.isAbsolute(configFile)) {
    throw new Error(
      "Toolcraft Playwright project root requires an absolute configFile.",
    );
  }
  return path.dirname(configFile);
}

function normalizeContainingFile(file, rootDir) {
  if (!isTrimmedString(file) || !isTrimmedString(rootDir)) {
    throw new Error("Playwright containing file metadata is malformed.");
  }
  const relativeFile = path.isAbsolute(file)
    ? path.relative(rootDir, file).split(path.sep).join("/")
    : file;
  if (
    path.posix.isAbsolute(relativeFile) ||
    path.win32.isAbsolute(relativeFile) ||
    relativeFile.includes("\\") ||
    relativeFile !== path.posix.normalize(relativeFile) ||
    relativeFile.split("/").some(
      (segment) => segment === "" || segment === "." || segment === "..",
    )
  ) {
    throw new Error(
      "Playwright containing file must be a canonical path under its configured root.",
    );
  }
  return relativeFile;
}

export function getToolcraftPlaywrightContainingFile(testCase, rootDir) {
  const files = new Set();
  for (let suite = testCase?.parent; suite; suite = suite.parent) {
    if (suite.type === "file" && suite.location?.file) {
      files.add(normalizeContainingFile(suite.location.file, rootDir));
    }
  }
  if (files.size === 0) {
    throw new Error(
      `Test "${testCase?.title ?? "<unknown>"}" has no containing Playwright file suite.`,
    );
  }
  if (files.size > 1) {
    throw new Error(
      `Test "${testCase?.title ?? "<unknown>"}" has ambiguous containing Playwright file suites.`,
    );
  }
  return [...files][0];
}


=== PATH: toolcraft-main\examples\neon-globe\src\app\globe-renderer.module.css ===
.globeSurface {
  display: block;
  height: 100%;
  position: relative;
  width: 100%;
}

.previewCanvas {
  display: block;
  height: 100%;
  pointer-events: none;
  width: 100%;
}

.orbitSurface {
  border-radius: 50%;
  left: 50%;
  position: absolute;
  top: 50%;
  touch-action: none;
  transform: translate(-50%, -50%);
}


=== PATH: toolcraft-main\starter\src\toolcraft\runtime\source-assets\source-asset-feedback.ts ===
import type { ToolcraftSourceAssetFeedback } from "./source-asset-types";

export function createToolcraftSourceAssetFeedback(
  code: string,
  message: string,
  category: ToolcraftSourceAssetFeedback["category"] = "resource-unavailable",
): ToolcraftSourceAssetFeedback {
  return Object.freeze({ category, code, message });
}

export function getToolcraftSourceAssetErrorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : "The source asset import could not be completed.";
}

export function getToolcraftSourceAssetFeedback(
  error: unknown,
  fallbackCode: string,
): ToolcraftSourceAssetFeedback {
  if (typeof error === "object" && error !== null) {
    const candidate = error as Partial<ToolcraftSourceAssetFeedback>;
    if (
      typeof candidate.category === "string" &&
      typeof candidate.code === "string" &&
      typeof candidate.message === "string"
    ) {
      return Object.freeze({
        category: candidate.category as ToolcraftSourceAssetFeedback["category"],
        code: candidate.code,
        message: candidate.message,
      });
    }
  }

  return createToolcraftSourceAssetFeedback(
    fallbackCode,
    getToolcraftSourceAssetErrorMessage(error),
  );
}


=== PATH: toolcraft-main\examples\work-with-masks\src\toolcraft\runtime\contracts\decision-contracts.ts ===
import { TOOLCRAFT_PERFORMANCE_VERIFICATION_POLICY_TEXT } from "./performance-verification-policy";

export type ToolcraftDecisionArea =
  | "acceptance"
  | "canvas"
  | "controls"
  | "layers"
  | "panels"
  | "performance"
  | "persistence"
  | "reference-analysis"
  | "reference-clone"
  | "renderer"
  | "runtime-shell"
  | "timeline"
  | "workflow";

export type ToolcraftDecisionRuleLevel =
  | "default"
  | "escape-hatch"
  | "heuristic"
  | "invariant"
  | "recommendation";

export type ToolcraftDecisionVerdict =
  | "keep-hard"
  | "keep-but-clarify"
  | "move-to-validator"
  | "relax-to-heuristic"
  | "remove-duplicate";

export type ToolcraftDecisionDiagnosticSeverity = "error" | "warning";

export type ToolcraftDecisionEnforcement =
  | "acceptance-validator"
  | "browser-helper"
  | "cli-integrity-check"
  | "docs"
  | "performance-validator"
  | "runtime"
  | "schema-normalization"
  | "spec-checklist"
  | "starter-agents";

export type ToolcraftDecisionRule = {
  area: ToolcraftDecisionArea;
  currentConstraint: string;
  desiredBehavior: string;
  enforcement: readonly ToolcraftDecisionEnforcement[];
  id: string;
  level: ToolcraftDecisionRuleLevel;
  title: string;
  verdict: ToolcraftDecisionVerdict;
};

export const TOOLCRAFT_INFINITY_CANVAS_DECISION_RULE_ID =
  "infinity-canvas-scene-bounds" as const;

export const TOOLCRAFT_INFINITY_CANVAS_CANONICAL_BEHAVIOR =
  "Editable-output apps expose one runtime-owned Infinity canvas mode. Enabling it removes only the finite artboard boundary, clipping, and size controls; disabling it restores the dormant finite size and clipping at the current view without centering. Both transitions preserve canvas offset and zoom, product/image/model world frames, mounted component and renderer identity, and live custom-renderer backing. ToolcraftAppComposition.sceneBoundsProvider declares the product world frame for every exact state in both modes, and runtime gives live custom output and product export the same provider rect. Finite mode presents a centered artboard as the clip and output boundary without changing the canonical product frame; when no provider exists, only finite mode may fall back to that artboard rect. Source pixel dimensions never substitute for explicit image scene geometry. Infinity export outward-rounds and crops to the union of visible product, image, and model contributors; video unions every scheduled state. Hidden layers, suppressed default consumers, preview-only infiniteCanvasContent, and editor-only UI do not contribute. Empty, unavailable, and unsafe oversized Infinity exports return typed visible failures. The standard Background pair still owns the complete infinite viewport color, and Background off atomically restores finite mode and disables Infinity.";

export const TOOLCRAFT_DECISION_CONTRACT = [
  {
    area: "runtime-shell",
    currentConstraint: "Apps must assemble through defineToolcraft and ToolcraftApp.",
    desiredBehavior:
      "Generated apps use the Toolcraft runtime shell and keep product-specific rendering inside supported extension points: schema controls, bounded canvasContent product output, editor-only full-viewport infiniteCanvasContent product output, controlRenderers for true custom controls, ToolcraftAppComposition.exportRenderer for typed image/video actions, svgExportRenderer for typed SVG, ToolcraftApp onPanelAction for non-export product actions, and runtime commands. App-specific code must not import or render low-level runtime surfaces or built-in control components directly, serialize artifacts, instantiate encoders, or own artifact download mechanics.",
    enforcement: [
      "cli-integrity-check",
      "acceptance-validator",
      "starter-agents",
      "spec-checklist",
    ],
    id: "runtime-shell-required",
    level: "invariant",
    title: "Toolcraft runtime shell is required",
    verdict: "keep-hard",
  },
  {
    area: "canvas",
    currentConstraint:
      "canvasContent must not contain buttons, forms, CTAs, helper text, upload prompts, menus, settings UI, or invented placeholder/demo artwork for apps with uploaded/imported source-material flows.",
    desiredBehavior:
      "Canvas renders only real product result, source material, renderer output derived from current state, and valid product editing handles. If uploaded or imported content is part of the product source flow, the pre-content canvas stays neutral and runtime-backed until real content exists. Do not add agent-invented preset modes, demo backgrounds, CTA copy, fake sample output, or decorative placeholders to fill the canvas; a default procedural/reference source is allowed only when the prompt or reference explicitly defines it and the worklog records that evidence.",
    enforcement: ["browser-helper", "starter-agents", "spec-checklist"],
    id: "canvas-no-app-ui",
    level: "invariant",
    title: "Canvas contains product output, not app UI",
    verdict: "move-to-validator",
  },
  {
    area: "canvas",
    currentConstraint:
      "The Toolcraft canvas shell owns the visible workspace backing behind product output.",
    desiredBehavior:
      "Generated apps preserve the runtime canvas surface and do not replace or hide it when product renderers customize their own background. In infinite mode the shell fills the complete viewport with the selected standard Background color, while bounded product background pixels remain suppressed. Preview-only product environments may layer through infiniteCanvasContent across the complete viewport under the transformed world; that layer is pointer-transparent and excluded from scene bounds and export.",
    enforcement: ["browser-helper", "starter-agents", "spec-checklist"],
    id: "canvas-surface-preserved",
    level: "invariant",
    title: "Canvas backing stays runtime-owned",
    verdict: "move-to-validator",
  },
  {
    area: "canvas",
    currentConstraint:
      "Editable output has one canonical world-space product scene whose finite and infinite modes differ only in boundary presentation and output framing.",
    desiredBehavior: TOOLCRAFT_INFINITY_CANVAS_CANONICAL_BEHAVIOR,
    enforcement: [
      "acceptance-validator",
      "browser-helper",
      "docs",
      "runtime",
      "starter-agents",
    ],
    id: TOOLCRAFT_INFINITY_CANVAS_DECISION_RULE_ID,
    level: "invariant",
    title: "Infinity canvas preserves one canonical scene",
    verdict: "keep-hard",
  },
  {
    area: "canvas",
    currentConstraint:
      "Product editing handles may live on the canvas when they manipulate visible product geometry.",
    desiredBehavior:
      "AI chooses canvas handles only for direct geometry or parameter manipulation and keeps handles tokenized, textless, export-excluded, and runtime-bound.",
    enforcement: ["browser-helper", "acceptance-validator", "spec-checklist"],
    id: "canvas-handle-placement",
    level: "heuristic",
    title: "Canvas handle placement is product-dependent",
    verdict: "keep-but-clarify",
  },
  {
    area: "controls",
    currentConstraint:
      "Panel controls and canvas editing handles are validated independently, so the same user operation can be recreated on both surfaces.",
    desiredBehavior:
      "Every operation that can plausibly live on canvas or in the panel declares typed interactionOwnership before implementation. User request, inspected reference, or product usability selects one primary surface. Related state may expose complementary operations on the other surface, but the same target and operation capability cannot be mirrored across canvas and panel.",
    enforcement: [
      "acceptance-validator",
      "docs",
      "starter-agents",
      "spec-checklist",
    ],
    id: "interaction-surface-ownership",
    level: "invariant",
    title: "Each user operation has one primary interaction surface",
    verdict: "move-to-validator",
  },
  {
    area: "panels",
    currentConstraint: "PanelHost owns drag, snap, and double-click reset behavior.",
    desiredBehavior:
      "Any rendered application panel preserves runtime panel mechanics and does not recreate panel dragging locally.",
    enforcement: ["runtime", "browser-helper", "starter-agents"],
    id: "panel-host-behavior",
    level: "invariant",
    title: "Panel mechanics stay runtime-owned",
    verdict: "keep-hard",
  },
  {
    area: "layers",
    currentConstraint:
      "Layers are optional and should appear only for multiple editable entities, grouping, visibility, selection, or reorder workflows.",
    desiredBehavior:
      "AI decides whether the product needs layers; single-layer apps do not render a layers panel.",
    enforcement: ["starter-agents", "spec-checklist"],
    id: "layers-enable-only-when-needed",
    level: "heuristic",
    title: "Layer enablement is product-dependent",
    verdict: "keep-but-clarify",
  },
  {
    area: "layers",
    currentConstraint:
      "Once layers are enabled, selection, visibility, reorder, grouping, media lifecycle, and selected-layer controls must work through the real LayersPanel UI.",
    desiredBehavior:
      "Layer-enabled apps prove real layer interactions and product output changes instead of dispatching layer commands directly in browser tests. Every selectedLayer.* property uses the same protected two-entity isolation recipe as app-owned selected-entity properties: editing either selected entity changes only that entity while preserving the comparison entity.",
    enforcement: ["acceptance-validator", "browser-helper", "performance-validator"],
    id: "layers-enabled-behavior",
    level: "invariant",
    title: "Enabled layers must fully work",
    verdict: "keep-hard",
  },
  {
    area: "timeline",
    currentConstraint:
      "Timeline is optional only for animated products that have no video export and are explicitly classified as autonomous decorative output.",
    desiredBehavior:
      "AI writes an Animation Intent Inventory before choosing no timeline, playback, keyframes, or custom reference timeline; user-requested product animation defaults to playback unless explicitly justified as autonomous output without video export. Export Video always requires a top Toolcraft timeline.",
    enforcement: ["starter-agents", "spec-checklist", "acceptance-validator"],
    id: "timeline-mode-choice",
    level: "heuristic",
    title: "Timeline mode is chosen from behavior",
    verdict: "keep-but-clarify",
  },
  {
    area: "timeline",
    currentConstraint:
      "Enabled timeline modes must control renderer time, pause, scrub, duration, loop, and keyframe evaluation where relevant.",
    desiredBehavior:
      "Playback and keyframe apps prove runtime timeline state controls visible and exported output, and renderer cycle duration follows state.timeline.durationSeconds.",
    enforcement: ["acceptance-validator", "browser-helper", "performance-validator"],
    id: "timeline-enabled-behavior",
    level: "invariant",
    title: "Enabled timelines must drive output",
    verdict: "keep-hard",
  },
  {
    area: "controls",
    currentConstraint:
      "Every product control explicitly declares always or conditional applicability, and every bounded finite product selector is classified exactly once in the required finiteSelectors array as branch or parameter.",
    desiredBehavior:
      "Non-applicable controls are absent with values preserved. A branch names only exact always-visible same-entity peers in affectedTargets, while explicit applicability predicates add their dependents automatically and require their selector owners to be branches. A parameter proves its own accepted outcome and exhaustive option coverage without expanding peer cases. Applicability proof and focused feature closure never use section-wide finite-selector fanout.",
    enforcement: ["acceptance-validator", "browser-helper"],
    id: "controls-product-coverage",
    level: "invariant",
    title: "Visible controls must affect the product",
    verdict: "keep-hard",
  },
  {
    area: "controls",
    currentConstraint:
      "Product artifact delivery must match the required productReadiness.exportIntent declaration.",
    desiredBehavior:
      'Every product declares productReadiness.exportIntent. Image export starts as the Toolcraft default and is removed only with explicit user-removal evidence; SVG and video require explicit user request evidence. Animation, playback, keyframes, or timeline presence never changes artifact delivery intent. Resolved intent capabilities correspond exactly to typed schema actions, applicable settings sections, and artifact-specific acceptance coverage. SVG means self-contained editable vector geometry/text and never permits raster bytes wrapped in SVG. Product apps declare the standard background pair and runtime places it in Setup: Background beside Infinity canvas, Color below, and Timeline last. Product code uses exportRenderer for deterministic image/video pixels and svgExportRenderer for namespace-aware vector nodes; runtime owns settings, scene crop/frame, background, visible runtime media/model composition, validation, encoding/serialization, download, progress, and typed failures.',
    enforcement: ["acceptance-validator", "performance-validator", "browser-helper", "starter-agents"],
    id: "output-export-required",
    level: "invariant",
    title: "Product output follows artifact export intent",
    verdict: "move-to-validator",
  },
  {
    area: "controls",
    currentConstraint:
      "Every product controls section must be represented in the exported Control Section Inventory before schema authoring.",
    desiredBehavior:
      "Generated product apps publish a typed Control Section Inventory with stable entityId, human-readable entity, exact targets, and a concrete grouping reason. One entity stays in one section through ten controls; larger entities use balanced two-to-ten-control workflow stages with explicit split evidence, so section ownership and reset boundaries are machine-checkable without runtime rewriting.",
    enforcement: ["acceptance-validator", "docs", "starter-agents", "spec-checklist"],
    id: "controls-section-inventory-required",
    level: "invariant",
    title: "Product control sections require typed inventory",
    verdict: "move-to-validator",
  },
  {
    area: "controls",
    currentConstraint:
      "Built-in control owners have structural layout constraints that prevent clipping, ambiguous value ownership, and unsupported inline composition.",
    desiredBehavior:
      "Exact component constraints such as full-width range sliders, compound-control ownership, and supported inline group membership remain hard runtime and acceptance invariants, while product grouping and ordering preferences remain heuristics.",
    enforcement: ["acceptance-validator", "schema-normalization", "docs"],
    id: "controls-component-layout-invariants",
    level: "invariant",
    title: "Built-in component layout constraints stay hard",
    verdict: "move-to-validator",
  },
  {
    area: "controls",
    currentConstraint:
      "Labels, color placement, section grouping, selector order, and inline density need product-aware decisions.",
    desiredBehavior:
      "Given a valid Control Section Inventory, ordering, labels, color placement, and compact density remain product-aware recommendations. The ten-control maximum and entity cohesion are inventory invariants; heuristics may report questionable presentation without rejecting a coherent product-specific choice solely because it differs from a preferred layout.",
    enforcement: ["acceptance-validator", "schema-normalization", "docs", "starter-agents"],
    id: "controls-layout-heuristics",
    level: "heuristic",
    title: "Control layout remains product-aware",
    verdict: "keep-but-clarify",
  },
  {
    area: "renderer",
    currentConstraint:
      "Custom renderers must declare rendererTechnique and rendererTechnique.layers when product output uses semantic layers or mixed rendering.",
    desiredBehavior:
      "AI chooses rendering technology from product output semantics, fidelity, reference behavior, and performance, then proves that choice in typed config and browser tests.",
    enforcement: ["performance-validator", "browser-helper", "spec-checklist"],
    id: "renderer-technique-inventory",
    level: "default",
    title: "Renderer technique is a typed decision",
    verdict: "keep-but-clarify",
  },
  {
    area: "renderer",
    currentConstraint:
      "Custom GPU renderers can select WebGL/WebGPU without declaring compute, feedback, storage pressure, or the implementation provider per preview/export surface.",
    desiredBehavior:
      "GPU pass stage/resources/state/surfaces create typed backend pressure; backend/provider is selected separately for each preview/export surface. New custom WebGPU renderers use the approved pinned VGPU capability, while WebGL/native/reference/runtime exceptions carry closed evidence.",
    enforcement: [
      "performance-validator",
      "browser-helper",
      "docs",
      "starter-agents",
    ],
    id: "renderer-gpu-provider",
    level: "invariant",
    title: "GPU backend and provider are explicit",
    verdict: "move-to-validator",
  },
  {
    area: "renderer",
    currentConstraint:
      "A spatial scene can omit orientationGizmo by silently choosing a fixed camera before the existing rotatable-model rule applies.",
    desiredBehavior:
      "Every generated product declares typed viewInteraction intent before controls or renderer code. A visible editable three-dimensional scene defaults to orbit and requires matching orientationGizmo targets. Fixed or timeline-owned cameras are evidence-backed escape hatches allowed only when an explicit user request or inspected reference owns that behavior.",
    enforcement: [
      "acceptance-validator",
      "docs",
      "starter-agents",
      "spec-checklist",
    ],
    id: "renderer-view-interaction",
    level: "invariant",
    title: "Spatial view interaction is an explicit typed decision",
    verdict: "move-to-validator",
  },
  {
    area: "renderer",
    currentConstraint:
      "Model upload and presentation can be described as geometry-only, hidden through renderDefaultCanvasMedia, or reimplemented by a custom renderer without a checked presentation consumer.",
    desiredBehavior:
      "Runtime model import preserves the supported authored appearance subset from standalone files, folders, and bounded ZIP packages, chooses the first normalized root deterministically, and uses the Blender-compatible fallback material only when authored appearance is absent. The original source package remains durable and immutable; canonicalization is derived data, and geometry repair never becomes appearance repair. ToolcraftAppComposition declares modelPresentation: runtime owns standard preview/export by default, while custom mode suppresses only its declared model targets and requires one mounted checked consumer per target. renderDefaultCanvasMedia controls generic image/file preview only and never disables runtime model presentation. Preview, export, orientationGizmo, and direct model drag share one presentation document, appearance lease, and camera pose.",
    enforcement: [
      "acceptance-validator",
      "browser-helper",
      "cli-integrity-check",
      "docs",
      "performance-validator",
      "runtime",
      "starter-agents",
    ],
    id: "model-appearance-presentation",
    level: "invariant",
    title: "Model appearance and presentation stay runtime-owned",
    verdict: "keep-hard",
  },
  {
    area: "reference-clone",
    currentConstraint:
      "Reference-runtime-clone mode preserves the reference runtime as source of truth unless a redesign is explicit; functionality must be inventoried from inspected reference behavior before implementation.",
    desiredBehavior:
      "Ported apps keep reference loops, mutable state, transport semantics, media lifecycle, and export behavior before Toolcraft refinements. The agent records referenceStudy evidence from source inspection plus running the original or restoring it locally when runnable/reconstructable, builds a reference feature inventory from inspected source/runtime/UI behavior, gives each inventory item feature-level behavior evidence from that study, maps every user-visible and output-affecting feature to Toolcraft implementation and acceptance coverage, and marks intentional behavior changes only with explicit user approval evidence.",
    enforcement: ["acceptance-validator", "browser-helper", "starter-agents"],
    id: "reference-clone-source-of-truth",
    level: "invariant",
    title: "Reference clone preserves behavior",
    verdict: "keep-hard",
  },
  {
    area: "reference-analysis",
    currentConstraint:
      "Video, GIF, and screen-recording references are often treated as static visual inspiration or summarized from a few frames.",
    desiredBehavior:
      "Whenever a supplied reference is a video, GIF, screen recording, contact sheet, or extracted frame sequence, the agent registers a typed referenceInputs item before implementation. Protected preprocessing performs one full source scan, produces a dense 12 FPS review with bounded partitions, and stores content-addressed evidence. The agent covers complete contiguous phases, classifies every detected event, decomposes product behaviors, and maps each behavior bidirectionally to observable acceptance rows plus browser reference-parity coverage. A no-reference product declares referenceInputs: [] and runs no preprocessing.",
    enforcement: ["acceptance-validator", "browser-helper", "docs", "starter-agents"],
    id: "video-reference-analysis",
    level: "invariant",
    title: "Video references require storyboard behavior study",
    verdict: "move-to-validator",
  },
  {
    area: "acceptance",
    currentConstraint:
      "Acceptance coverage must prove product responsibility, not only typecheck, component existence, runtime mutation, or shader uniform presence.",
    desiredBehavior:
      "Generated apps fail when a visible entity is disconnected from runtime state, product output, export output, or command side effects.",
    enforcement: ["acceptance-validator", "browser-helper"],
    id: "acceptance-product-observable",
    level: "invariant",
    title: "Acceptance needs product observables",
    verdict: "keep-hard",
  },
  {
    area: "performance",
    currentConstraint:
      "Performance coverage currently asks every visible non-action control for a performance scenario.",
    desiredBehavior: [
      "Heavy workload controls get min/default/max workload coverage; ordinary controls get lightweight responsiveness coverage so they cannot hang or break input. Animated previews suspend or coalesce non-essential animation work during canvas drag, pan, pinch, zoom, and radar/center interactions without changing user playback state.",
      TOOLCRAFT_PERFORMANCE_VERIFICATION_POLICY_TEXT,
      "Request-authorized browser performance checks read budgets from typed performance config and run sequentially for stable measurements.",
    ].join(" "),
    enforcement: ["performance-validator", "browser-helper", "starter-agents"],
    id: "performance-coverage-levels",
    level: "invariant",
    title: "Performance coverage has workload and responsiveness levels",
    verdict: "keep-but-clarify",
  },
  {
    area: "persistence",
    currentConstraint:
      "Generated apps persist runtime workspace state by default; product code must not write localStorage or IndexedDB directly.",
    desiredBehavior:
      "Local persistence is enabled by default for values, canvas, and panels; enabled timeline, layers, and media join the resolved plan. The only opt-out is persistence.storage none with a recorded reason. localStorage stores small versioned JSON metadata while the Toolcraft binary repository stores media bytes in IndexedDB. Reload acceptance declares every resolved slice, uses persistence-state evidence, changes real user state, reloads the page, and observes the restored workspace or product output; settings import/export is not a substitute for persistence.",
    enforcement: ["starter-agents", "spec-checklist", "acceptance-validator", "browser-helper"],
    id: "persistence-policy-explicit",
    level: "default",
    title: "Persistence is explicit app policy",
    verdict: "keep-but-clarify",
  },
  {
    area: "workflow",
    currentConstraint:
      "Template app work must use brainstorming, writing-plans, systematic-debugging, and browser verification when the environment supports those skills.",
    desiredBehavior:
      "Workflow skills guide the generation process, while product implementation plans stay focused on app files, tests, build, and browser verification.",
    enforcement: ["starter-agents", "docs"],
    id: "workflow-required",
    level: "invariant",
    title: "Required workflow stays part of the contract",
    verdict: "remove-duplicate",
  },
] as const satisfies readonly ToolcraftDecisionRule[];

export function getToolcraftDecisionRule(
  id: string,
): ToolcraftDecisionRule | undefined {
  return TOOLCRAFT_DECISION_CONTRACT.find((rule) => rule.id === id);
}

export function getToolcraftDecisionRulesByArea(
  area: ToolcraftDecisionArea,
): ToolcraftDecisionRule[] {
  return TOOLCRAFT_DECISION_CONTRACT.filter((rule) => rule.area === area);
}

export type ToolcraftDecisionRuleId =
  (typeof TOOLCRAFT_DECISION_CONTRACT)[number]["id"];

export function getToolcraftDecisionDiagnosticSeverity(
  id: ToolcraftDecisionRuleId,
): ToolcraftDecisionDiagnosticSeverity {
  const level = getToolcraftDecisionRule(id)?.level;

  return level === "heuristic" || level === "recommendation" ? "warning" : "error";
}


=== PATH: toolcraft-main\examples\neon-iceberg\src\app\acceptance\actions.ts ===
import type {
  ToolcraftActionSchema,
  ToolcraftControlSchema,
} from "@/toolcraft/runtime";

export function getActionValue(action: ToolcraftActionSchema | string): string {
  return typeof action === "string" ? action : action.value;
}

export function getActionLabelText(action: ToolcraftActionSchema | string): string {
  return typeof action === "string" ? action : (action.label ?? action.value);
}

export function getActionSearchText(action: ToolcraftActionSchema | string): string {
  return typeof action === "string" ? action : `${action.label} ${action.value} ${action.command ?? ""}`;
}

export function isResetPanelAction(action: ToolcraftActionSchema | string): boolean {
  return /\breset\b/i.test(getActionSearchText(action));
}

export function getControlActions(
  control: ToolcraftControlSchema,
): readonly (ToolcraftActionSchema | string)[] {
  if (control.type === "actions" || control.type === "panelActions") {
    return control.actions ?? [];
  }

  return [];
}


=== PATH: hallmark-main\site\made\hum-coding-camp\styles.css ===
/* Hallmark · shape: Letter · genre: playful · theme: Hum (deal 1/3, seed kids-coding-camp-99d3·9816d9fe·2026-10-20·r0) · draw: 79a3e2
 * hero: Stage · nav: slab · footer: statement · imagery: the product built in the hero (a camper's Monday program), library 1, natural · signature: the first program a camper writes, running in the hero, the visitor picks the name
 * axes: light/rounded-sans/chromatic-yellow · posture: full-palette · contrast: pass · fold: pass · v2.8.0 */
/* Hallmark · pre-emit critique: P4 H4 E4 S4 R4 V4 · weakest: P and S, a camp page usually sells fun; this one argues finished, running work by Friday, and shows the program itself instead of stock kids at laptops */
/* Hallmark · dismissed F7 · every pill here is a control: the nav links, the nav action, the name picker and the skip link */
@import url("./tokens.css");
@import url("./base.css");

/* skip */
.skip { position: absolute; left: var(--space-md); top: calc(-1 * var(--space-3xl)); z-index: var(--z-toast); padding: var(--space-xs) var(--space-md); background: var(--color-ink); color: var(--color-paper); border-radius: var(--radius-pill); }
.skip:focus-visible { top: var(--space-md); }

/* slab nav */
.slab { position: sticky; top: 0; z-index: var(--z-sticky-nav); background: var(--color-ink); color: var(--color-paper); }
.slab__row { display: flex; align-items: center; gap: var(--space-xl); min-height: 72px; }
.wordmark { font: 600 var(--text-2xl)/1 var(--font-display); letter-spacing: var(--tracking-display); color: var(--color-paper); text-decoration: none; border-radius: var(--space-xs); }
.slab__links { display: flex; gap: var(--space-lg); margin-left: auto; }
.slab__links a { color: var(--color-paper); text-decoration: none; font-weight: 500; padding: var(--space-xs) var(--space-sm); border-radius: var(--radius-pill); white-space: nowrap; transition: background-color var(--dur-short) var(--ease-snap); }
.slab__links a:hover { background: var(--color-ink-2); }
.slab__action { display: inline-flex; align-items: center; min-height: 44px; padding: 0 var(--space-lg); border-radius: var(--radius-pill); color: var(--color-paper); font-weight: 600; text-decoration: none; white-space: nowrap; box-shadow: inset 0 0 0 var(--rule-hair) var(--color-muted); transition: background-color var(--dur-short) var(--ease-snap); }
.slab__action:hover { background: var(--color-ink-2); }
.slab a:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }

/* buttons */
.btn { display: inline-flex; align-items: center; border: 0; border-radius: var(--radius-pill); min-height: 52px; padding: 0 var(--space-lg); font: 600 var(--text-md)/1 var(--font-body); text-decoration: none; white-space: nowrap; cursor: pointer; }
.btn--primary { background: var(--color-accent); color: var(--color-accent-ink);
  box-shadow: 0 4px 0 0 var(--color-accent-deep), 0 6px 12px -3px color-mix(in oklab, var(--color-glow) 45%, transparent);
  transition: transform var(--dur-micro) var(--ease-spring), box-shadow var(--dur-micro) var(--ease-spring); }
.btn--primary:hover { transform: translateY(-2px); box-shadow: 0 6px 0 0 var(--color-accent-deep), 0 12px 22px -4px color-mix(in oklab, var(--color-glow) 45%, transparent); }
.btn--primary:active { transform: translateY(3px); box-shadow: 0 1px 0 0 var(--color-accent-deep); transition-duration: calc(var(--dur-micro) / 2); }
.btn--secondary { background: var(--color-paper); color: var(--color-ink); box-shadow: inset 0 0 0 var(--rule-hair) var(--color-rule); transition: background-color var(--dur-short) var(--ease-snap); }
.btn--secondary:hover { background: var(--color-paper-2); }
.btn--secondary:active { background: var(--color-paper-3); }
.btn:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 3px; }
.btn:disabled, .btn[aria-disabled="true"] { opacity: 0.55; cursor: not-allowed; transform: none; }
.btn[aria-busy="true"] { cursor: progress; }

mark { background: color-mix(in oklab, var(--color-accent) 60%, transparent); color: inherit; border-radius: var(--space-2xs); padding: 0 var(--space-3xs); box-decoration-break: clone; -webkit-box-decoration-break: clone; }

/* hero: Stage, text on five, the product on seven */
.hero { min-height: calc(100dvh - 72px); display: grid; align-items: center; padding-block: var(--space-xl) var(--space-2xl); }
.hero__grid { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: var(--space-3xl); align-items: center; }
.hero__text { display: grid; gap: var(--space-lg); }
.hero h1 { max-width: 13ch; line-height: 1.02; }
.hero__actions { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin-top: var(--space-xs); }

.editor { margin: 0; min-height: min(580px, 68dvh); display: grid; grid-template-rows: auto 1fr auto; border-radius: var(--radius-card); background: var(--color-ink); color: var(--color-paper); box-shadow: var(--shadow-card); }
.editor__bar { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); padding: var(--space-md) var(--space-lg); border-bottom: var(--rule-hair) solid var(--color-ink-2); }
.editor__file { font: 500 var(--text-sm)/1 var(--font-outlier); color: var(--color-paper-3); }
.names { display: flex; gap: var(--space-2xs); margin: 0; padding: var(--space-2xs); border: 0; border-radius: var(--radius-pill); background: var(--color-ink-2); }
.names input, .seg input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.names label { display: inline-flex; align-items: center; min-height: 36px; padding: 0 var(--space-md); border-radius: var(--radius-pill); font-weight: 600; font-size: var(--text-sm); cursor: pointer; color: var(--color-paper-2); transition: background-color var(--dur-short) var(--ease-snap); }
.names label:hover { background: var(--color-ink); }
.names input:checked + label { background: var(--color-paper); color: var(--color-ink); }
.names input:focus-visible + label { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.editor__code { margin: 0; padding: var(--space-xl) var(--space-lg); font: 500 var(--text-lg)/1.75 var(--font-outlier); color: var(--color-paper); white-space: pre; overflow-x: auto; }
.editor__code .ln { display: inline-block; width: 2ch; margin-right: var(--space-lg); color: var(--color-muted); text-align: right; user-select: none; }
.editor__code .k { color: var(--color-paper); }
.editor__code .kw { color: var(--color-accent-3); }
.editor__code .fn { color: var(--color-accent); }
.editor__code .str { color: var(--color-mint); }
.editor__code mark.str { background: var(--color-accent); color: var(--color-accent-ink); }
.editor__out { position: relative; margin: 0 var(--space-sm) var(--space-sm); padding: var(--space-lg); border-radius: calc(var(--radius-card) - var(--space-sm)); background: var(--color-paper); color: var(--color-ink); }
.editor__label { display: block; font-size: var(--text-sm); color: var(--color-muted); margin-bottom: var(--space-xs); }
.editor__lines { margin: 0; padding: 0; list-style: none; display: grid; gap: var(--space-2xs); font: 500 var(--text-md)/1.5 var(--font-outlier); }
.editor__done { position: absolute; top: var(--space-lg); right: var(--space-lg); padding: var(--space-2xs) var(--space-sm); border-radius: var(--radius-pill); background: var(--color-mint); color: var(--color-ink); font-size: var(--text-sm); font-weight: 600; }

/* shared head block */
.head-split { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: var(--gap-columns); align-items: end; margin-bottom: var(--space-2xl); }
.head-split .lead { color: var(--color-ink-2); }

/* week: the table */
.week { padding-block: var(--section-gap-s) var(--section-gap); }
.days { width: 100%; border-collapse: collapse; font-size: var(--text-lead); }
.days thead th { text-align: left; font-size: var(--text-sm); font-weight: 500; color: var(--color-muted); padding: 0 0 var(--space-sm); border-bottom: var(--rule-hair) solid var(--color-ink); white-space: nowrap; }
.days td, .days tbody th { padding: var(--space-lg) 0; border-bottom: var(--rule-hair) solid var(--color-rule); text-align: left; vertical-align: baseline; }
.days tbody th { width: 25%; font-weight: 600; }
.days td:nth-child(2) { width: 42%; }
.days td:last-child { color: var(--color-ink-2); font-size: var(--text-md); }

/* letter: a split on the paper step */
.letter { background: var(--color-paper-2); padding-block: var(--section-gap-s); }
.letter__grid { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 6fr); gap: var(--space-3xl); align-items: center; }
.letter__text { display: grid; gap: var(--space-lg); }
.letter__text h2 { margin-bottom: var(--space-xs); }
.letter__text p { font-size: var(--text-lead); line-height: 1.5; max-width: 34ch; }
.letter__sign { font-weight: 600; }
.letter__fig { margin: 0; }
.photo { aspect-ratio: 4 / 5; min-height: 440px; border-radius: var(--radius-card); }
.photo > img { outline: 1px solid color-mix(in oklab, var(--color-ink) 6%, transparent); outline-offset: -1px; border-radius: var(--radius-card); }
.caption { margin-top: var(--space-sm); font-size: var(--text-sm); color: var(--color-ink-2); }

/* steps as wells */
.day { padding-block: var(--section-gap) var(--section-gap-s); }
.steps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--gap-columns); counter-reset: step; }
.well { background: var(--color-paper-2); border-radius: var(--radius-card); }
.step { counter-increment: step; display: grid; grid-template-rows: auto auto 1fr auto; gap: var(--space-sm); min-height: 360px; padding: var(--space-xl); }
.step::before { content: counter(step); font: 600 var(--text-display-s)/1 var(--font-display); letter-spacing: -0.04em; color: var(--color-mint-deep); margin-bottom: var(--space-md); }
.step p { color: var(--color-ink-2); max-width: 30ch; }
.frag { align-self: end; justify-self: start; margin-top: var(--space-lg); }
code.frag { padding: var(--space-xs) var(--space-md); border-radius: var(--radius-input); background: var(--color-paper); font: 500 var(--text-md)/1.4 var(--font-outlier); }
.frag--bar { justify-self: stretch; height: 14px; border-radius: var(--radius-pill); background: var(--color-paper-3); overflow: hidden; }
.bar { display: block; height: 100%; width: 100%; border-radius: var(--radius-pill); background: var(--color-mint-deep); transform: scaleX(0.72); transform-origin: left; }
.js .step[data-reveal] .bar { transform: scaleX(0.08); transition: transform 900ms var(--ease-snap) 200ms; }
.js .step[data-reveal].is-in .bar { transform: scaleX(0.72); }
.chip { display: inline-flex; align-items: center; min-height: 36px; padding: 0 var(--space-md); border-radius: var(--radius-pill); background: var(--color-mint); color: var(--color-ink); font-weight: 600; }

.js [data-reveal] { opacity: 0; transform: translateY(8px); transition: opacity var(--dur-long) var(--ease-snap), transform var(--dur-long) var(--ease-snap); transition-delay: calc(var(--i, 0) * 60ms); }
.js [data-reveal].is-in { opacity: 1; transform: none; }

/* tracks: the one coral moment */
.tracks { padding-block: var(--section-gap-s); }
.tracks__field { display: grid; gap: var(--space-xl); padding: var(--space-3xl) var(--space-2xl); border-radius: var(--radius-card); background: var(--color-accent-3); color: var(--color-ink); }
.seg { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin: 0; padding: 0; border: 0; }
.seg label { display: inline-flex; align-items: center; min-height: 52px; padding: 0 var(--space-xl); border-radius: var(--radius-pill); background: var(--color-paper); color: var(--color-ink); font-weight: 600; font-size: var(--text-lg); cursor: pointer; transition: transform var(--dur-micro) var(--ease-snap), background-color var(--dur-short) var(--ease-snap); }
.seg label:hover { background: var(--color-paper-2); }
.seg input:active + label { transform: translateY(2px); }
.seg input:checked + label { background: var(--color-ink); color: var(--color-paper); }
.seg input:focus-visible + label { outline: 2px solid var(--color-ink); outline-offset: 3px; }
.tracks__result { font: 600 var(--text-section)/1.1 var(--font-display); letter-spacing: var(--tracking-display); max-width: 24ch; text-wrap: balance; }
.tracks__result mark { background: var(--color-accent); }

/* signup: the form beside its facts */
.signup { padding-block: var(--section-gap) var(--section-gap-l); }
.signup__grid { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 6fr); gap: var(--space-3xl); align-items: start; }
.signup__head { display: grid; gap: var(--space-2xl); }
.facts { margin: 0; display: grid; gap: 0; }
.facts > div { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 3fr); gap: var(--space-md); padding: var(--space-md) 0; border-top: var(--rule-hair) solid var(--color-rule); }
.facts dt { font-weight: 600; }
.facts dd { margin: 0; }
.fill { padding: 0 var(--space-2xs); border-radius: var(--space-2xs); color: var(--color-muted); background: color-mix(in oklch, var(--color-muted) 14%, transparent); }
.form { display: grid; gap: var(--space-lg); padding: var(--space-xl); border-radius: var(--radius-card); background: var(--color-paper-2); }
.field { display: grid; gap: var(--space-xs); }
.field label { font-weight: 500; font-size: var(--text-sm); color: var(--color-ink-2); }
.field input { min-height: 52px; padding: 0 var(--space-md); border: 1px solid var(--color-muted); border-radius: var(--radius-input); background: var(--color-paper); color: var(--color-ink); font-size: var(--text-md); outline: 2px solid transparent; outline-offset: -3px; }
.field input:hover { border-color: var(--color-ink-2); }
.field input:focus-visible { outline-color: var(--color-focus); }
.field input[aria-invalid] { border-color: var(--color-error); }
.field input:disabled { opacity: 0.55; cursor: not-allowed; }
.form .btn { justify-self: start; }
.form__help { min-height: 1lh; font-size: var(--text-sm); color: var(--color-ink-2); }

/* footer: a statement */
.foot { background: var(--color-ink); color: var(--color-paper); padding-block: var(--space-3xl) var(--space-xl); }
.foot .container { display: grid; gap: var(--space-xl); }
.foot__line { font: 600 var(--text-display)/1 var(--font-display); letter-spacing: var(--tracking-display); }
.foot__links { display: flex; flex-wrap: wrap; gap: var(--space-xl); }
.foot__links a, .foot__small a { color: var(--color-paper); }
.foot__links a { text-decoration: none; font-weight: 500; white-space: nowrap; }
.foot__links a:hover { text-decoration: underline; }
.foot a:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.foot__small { font-size: var(--text-sm); color: var(--color-paper-3); }

a:not([class]):focus-visible, .wordmark:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }

@media (max-width: 60rem) {
  .hero { min-height: 0; padding-block: var(--space-2xl); }
  .hero__grid, .letter__grid, .signup__grid, .head-split { grid-template-columns: minmax(0, 1fr); }
  .hero__grid { gap: var(--space-xl); }
  .editor { min-height: 0; }
  .editor__code { font-size: var(--text-md); padding: var(--space-lg) var(--space-md); }
  .steps { grid-template-columns: minmax(0, 1fr); }
  .step { min-height: 0; }
  .tracks__field { padding: var(--space-2xl) var(--space-lg); }
  .days thead { display: none; }
  .days tr { display: grid; grid-template-columns: minmax(0, 1fr); padding: var(--space-md) 0; border-bottom: var(--rule-hair) solid var(--color-rule); }
  .days td, .days tbody th { width: auto; padding: 0; border: 0; }
}
@media (max-width: 40rem) {
  .slab__links { display: none; }
  .slab__action { margin-left: auto; }
  .editor__bar { flex-wrap: wrap; }
}
@media (prefers-reduced-motion: reduce) {
  .js [data-reveal] { opacity: 1; transform: none; transition: none; }
  .js .step[data-reveal] .bar { transform: scaleX(0.72); transition: none; }
  .btn--primary, .btn--secondary, .seg label, .names label { transition: none; }
}


=== PATH: toolcraft-main\examples\neon-iceberg\scripts\toolcraft-flow-external-properties.mjs ===
import {
  UNKNOWN, exact, toolcraftEmptyPropertyRemainder,
  toolcraftUnboundedPropertyRemainder, withOpaqueObject,
} from "./toolcraft-flow-facts.mjs";
import { toolcraftDataDescriptor, toolcraftUnknownDescriptor } from
  "./toolcraft-flow-property-descriptors.mjs";

const MAX_EXTERNAL_PROPERTIES = 32;

export function createToolcraftExternalPropertyFacts({
  checker, index, propertyKeys, ts,
}) {
  function descriptorsFor(value) {
    const identity = index.unwrap(value);
    const type = checker.getTypeAtLocation(identity);
    const properties = checker.getPropertiesOfType(type);
    const descriptor = toolcraftDataDescriptor(UNKNOWN, {
      enumerable: "unknown", presence: "unknown",
    });
    const descriptors = new Map(properties.slice(0, MAX_EXTERNAL_PROPERTIES)
      .map((property) => [property.getName(), descriptor]));
    const broad = (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0 ||
      properties.length > MAX_EXTERNAL_PROPERTIES ||
      Boolean(checker.getIndexTypeOfType(type, ts.IndexKind.String));
    return Object.freeze({ descriptors, identity,
      ownerFact: exact([identity]), propertyRemainder: broad
        ? toolcraftUnboundedPropertyRemainder(descriptor)
        : toolcraftEmptyPropertyRemainder() });
  }

  function markOpaque(value, state) {
    const descriptor = toolcraftUnknownDescriptor({ valueFact: UNKNOWN });
    const coverage = propertyKeys.coverageForSource(value);
    return withOpaqueObject(state, index.unwrap(value), Object.freeze({
      coverage, string: descriptor, symbol: descriptor,
    }));
  }

  return Object.freeze({ descriptorsFor, markOpaque });
}


=== PATH: toolcraft-main\examples\studio-room\scripts\toolcraft-delivery-plan-validation.test.mjs ===
import assert from "node:assert/strict";
import test from "node:test";

import {
  createToolcraftDeliveryPlan,
  getToolcraftDeliveryPlanError,
} from "./toolcraft-delivery-plan.mjs";
import {
  planningInputs,
} from "./toolcraft-delivery-plan-test-helpers.mjs";

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

test("plan validation rejects mutable, incomplete, and expanded proof", () => {
  const initial = createToolcraftDeliveryPlan(planningInputs({ initial: true }));
  assert.match(getToolcraftDeliveryPlanError({ ...initial }), /immutable/iu);
  assert.match(
    getToolcraftDeliveryPlanError(deepFreeze({
      ...initial,
      steps: initial.steps.filter(({ kind }) => kind !== "build"),
    })),
    /preceding build/iu,
  );

  const performance = createToolcraftDeliveryPlan(planningInputs());
  assert.match(
    getToolcraftDeliveryPlanError(deepFreeze({
      ...performance,
      steps: [
        { kind: "code-health" },
        ...performance.steps,
      ],
    })),
    /expands beyond exact performance work/iu,
  );
});

test("planning input validation is exact and phase-aware", () => {
  const extra = planningInputs({ initial: true });
  extra.changeSet = {};
  assert.throws(
    () => createToolcraftDeliveryPlan(extra),
    /planning inputs are malformed/iu,
  );

  const malformedProof = planningInputs();
  malformedProof.initialProof = { sourceHash: "bad" };
  assert.throws(
    () => createToolcraftDeliveryPlan(malformedProof),
    /initial product proof identity/iu,
  );
});


=== PATH: toolcraft-main\examples\polar-signals\scripts\toolcraft-worklog-recovery.test.mjs ===
import assert from "node:assert/strict";
import test from "node:test";
import { createToolcraftPerformanceRequestAuthority } from "./toolcraft-performance-request-authority.mjs";
import { parseToolcraftDecisionTrail } from "./toolcraft-worklog-decision-trail.mjs";
import { executeToolcraftDeliveryLifecycleCore } from "./toolcraft-delivery-lifecycle.mjs";

const ordinary = (heading, extra = "") =>
  `### ${heading}\n- Request: Rename the visible label.\n${extra}\n- Verification: Focused label test passed.\n`;
const performance = `### Delivery 1 — Previous complaint
- Request: The canvas lags while dragging.
- Performance intent: performance-iteration
- Performance request evidence: "The canvas lags while dragging."
- Performance paths: ["performance-path:%5B%22interactive-discrete%22%2C%22control-change%22%2C%5B%22composite%22%5D%2C%5B%5D%2C%5B%5D%2C%5B%22main%22%5D%2C%5B%5D%5D"]
- Verification: Targeted checks passed.
`;

test("newest-first history does not revive an older complaint", () => {
  const source = `## Decision Trail\n${ordinary("Delivery 2 — Copy")}\n${performance}`;
  assert.equal(createToolcraftPerformanceRequestAuthority(source), null);
});

test("misplaced newer entries are diagnosed instead of silently ignored", () => {
  const source = `${ordinary("Delivery 3 — New")}\n## Decision Trail\n${performance}`;
  assert.match(
    parseToolcraftDecisionTrail(source).errors.join("\n"),
    /outside.*Decision Trail/iu,
  );
  assert.throws(
    () => createToolcraftPerformanceRequestAuthority(source),
    /outside.*Decision Trail/iu,
  );
});

test("ambiguous repeated numbering requires explicit change identity", () => {
  const source = `## Decision Trail\n${ordinary("Delivery 2 — Copy")}\n${ordinary("Delivery 2 — Camera")}`;
  assert.throws(
    () => createToolcraftPerformanceRequestAuthority(source),
    /ambiguous|duplicate.*number/iu,
  );
});

test("active change identity selects independent of display order", () => {
  const source = `Active change: copy-change\n## Decision Trail\n${ordinary("Copy", "- Change ID: copy-change")}\n${performance.replace("Previous complaint", "Previous complaint\n- Change ID: old-change")}`;
  assert.equal(createToolcraftPerformanceRequestAuthority(source), null);
  assert.throws(
    () =>
      createToolcraftPerformanceRequestAuthority(
        source.replace(
          "Active change: copy-change",
          "Active change: missing-change",
        ),
      ),
    /Active change/iu,
  );
});

test("proven product accepts truthful focused narrative without collecting inventory", async () => {
  let collected = false;
  const result = await executeToolcraftDeliveryLifecycleCore({
    projectDir: "/unused",
    dependencies: {
      readDeliveryAnchor: async () => ({
        missing: false,
        anchor: {
          lifecycle: { consumedPerformanceRequestAuthorityHashes: [] },
        },
      }),
      readPerformanceAuthority: async () =>
        createToolcraftPerformanceRequestAuthority(
          `## Decision Trail\n${ordinary("Delivery 1 — Copy")}`,
        ),
      collectInventory: async () => {
        collected = true;
        throw new Error("unexpected inventory");
      },
    },
  });
  assert.equal(collected, false);
  assert.equal(result.status, "focused-development-only");
});

test("recorded commands do not grant performance authority", () => {
  const source = `## Decision Trail\n${ordinary("Delivery 1 — Copy").replace("Focused label test passed.", "pnpm verify:perf was not run; pnpm test:feature -- label passed.")}`;
  assert.equal(createToolcraftPerformanceRequestAuthority(source), null);
  assert.throws(
    () =>
      createToolcraftPerformanceRequestAuthority(
        source.replace(
          "- Verification:",
          "- Performance paths: []\n- Verification:",
        ),
      ),
    /performance.*authority/iu,
  );
});


=== PATH: toolcraft-main\examples\studio-room\src\toolcraft\ui\components\controls\color\palette-control.tsx ===
"use client";

import {
  PALETTE_SHADE_STEPS,
  STYLE_GUIDE_PRIMARY_FAMILY_OPTIONS,
  TAILWIND_COLOR_PALETTE,
  getPaletteHex,
  type PaletteColorFamily,
  type PaletteControlValue,
  type PaletteShadeStep,
} from "./palette-control-data";
import { usePaletteControlController } from "./palette-control-controller";
import { PaletteControlView } from "./palette-control-view";
import type { PaletteControlProps } from "./palette-control-types";

export {
  PALETTE_SHADE_STEPS,
  STYLE_GUIDE_PRIMARY_FAMILY_OPTIONS,
  TAILWIND_COLOR_PALETTE,
  getPaletteHex,
};
export type { PaletteColorFamily, PaletteControlValue, PaletteShadeStep };
export type { PaletteControlChangeMeta, PaletteControlProps } from "./palette-control-types";

export function PaletteControl(props: PaletteControlProps) {
  return <PaletteControlView {...usePaletteControlController(props)} />;
}


=== PATH: toolcraft-main\examples\polar-signals\src\app\app-acceptance.segmented-fit.test.ts ===
import { describe, expect, it } from "vitest";
import { getToolcraftSegmentedStaticFitError } from "@/toolcraft/runtime";
import {
  contractSchemaFixture,
  validateContractAcceptance,
} from "./app-acceptance.contract-fixtures";
import type { ToolcraftComponentAcceptance } from "./acceptance/types";

const SCREENSHOT_LABELS = ["Default", "Ink Drops", "Solar", "Background"];
const BOUNDARY_LABELS = ["Ink Drops", "Default", "Solar", "RGB"];

function createRawCollectionModesSchema(
  itemControlType: "segmented" | "select",
  labels: readonly string[],
) {
  return {
    ...contractSchemaFixture,
    panels: {
      ...contractSchemaFixture.panels,
      controls: {
        sections: [
          {
            controls: {
              modes: {
                applicability: {
                  mode: "always" as const,
                  origin: "explicit" as const,
                },
                defaultValue: ["default"],
                itemControl: {
                  defaultValue: "default",
                  label: "Mode",
                  options: labels.map((label) => ({
                    label,
                    value: label.toLowerCase().replaceAll(" ", "-"),
                  })),
                  ...(itemControlType === "segmented"
                    ? { type: itemControlType }
                    : { type: itemControlType }),
                },
                itemLabel: "Mode",
                label: "Modes",
                minItems: 1,
                target: "appearance.modes",
                type: "collectionActions" as const,
              },
            },
            id: "style",
            title: "Style",
          },
        ],
        title: "Appearance",
      },
    },
  };
}

const collectionModesAcceptance: readonly ToolcraftComponentAcceptance[] = [
  {
    automated: true,
    automatedTestName: "collection modes update rendered output",
    browser: {
      budget: "standard",
      file: "e2e/app-controls.spec.ts",
      testName: "browser: collection modes update rendered output",
    },
    componentType: "collectionActions",
    controlPartCoverage: [
      "collectionActions.add",
      "collectionActions.remove",
      "collectionActions.items",
    ] as const,
    evidence: "rendered-pixels" as const,
    expectedObservable: "Adding and editing modes changes rendered output.",
    fixture: "collection modes fixture",
    id: "appearance.modes",
    kind: "control" as const,
    target: "appearance.modes",
    userAction: "Add, remove, and edit collection modes.",
  },
];

describe("starter acceptance segmented fit contract", () => {
  it("requires overwide segmented controls to shorten labels or use select", () => {
    const schemaWithOverwideSegmentedControl = {
      ...contractSchemaFixture,
      panels: {
        ...contractSchemaFixture.panels,
        controls: {
          sections: [
            {
              controls: {
                preset: {
                  applicability: {
                    mode: "always" as const,
                    origin: "explicit" as const,
                  },
                  defaultValue: "full-stack",
                  label: "FX Preset",
                  options: [
                    { label: "Full Stack", value: "full-stack" },
                    { label: "RGB Split", value: "rgb-split" },
                    { label: "Shade", value: "shade" },
                    { label: "Lines", value: "lines" },
                    { label: "Off", value: "off" },
                  ],
                  orderRole: "mode" as const,
                  target: "shader.fxPreset",
                  type: "segmented" as const,
                },
              },
              id: "style",
              title: "Style",
            },
          ],
          title: "Shader",
        },
      },
    };

    expect(
      validateContractAcceptance({
        schema: schemaWithOverwideSegmentedControl,
        acceptance: [
          {
            automated: true,
            automatedTestName: "fx preset changes rendered output",
            browser: {
              budget: "standard",
              file: "e2e/app-controls.spec.ts",
              testName: "browser: fx preset selector changes rendered output",
            },
            componentType: "segmented",
            evidence: "rendered-pixels",
            expectedObservable:
              "Changing FX Preset switches the shader preset.",
            fixture: "fx preset fixture",
            id: "shader.fxPreset",
            kind: "control",
            optionCoverage: "each-visible-item",
            target: "shader.fxPreset",
            userAction: "Select each FX Preset option.",
          },
        ],
      }),
    ).toEqual(
      expect.arrayContaining([
        "Style / preset (shader.fxPreset) segmented controls must preserve cell padding: use at most 4 short options (max 9 characters per label and 24 total) or shorten labels first; if the compact names still exceed the budget, use a select dropdown instead.",
      ]),
    );
  });

  it("reports canonical fit guidance for an overwide collectionActions itemControl", () => {
    const itemControl = {
      options: SCREENSHOT_LABELS.map((label) => ({ label })),
      type: "segmented" as const,
    };
    const fitGuidance = getToolcraftSegmentedStaticFitError(itemControl);

    expect(fitGuidance).not.toBeNull();
    expect(
      validateContractAcceptance({
        schema: createRawCollectionModesSchema(
          itemControl.type,
          SCREENSHOT_LABELS,
        ),
        acceptance: collectionModesAcceptance,
      }),
    ).toEqual(
      expect.arrayContaining([
        `Style / modes (appearance.modes) itemControl ${fitGuidance}`,
      ]),
    );
  });

  it("reports canonical fit guidance for every compound itemControls field", () => {
    const schema = createRawCollectionModesSchema(
      "segmented",
      SCREENSHOT_LABELS,
    );
    const modes = schema.panels.controls.sections[0]!.controls.modes;
    const compoundSchema = {
      ...schema,
      panels: {
        ...schema.panels,
        controls: {
          ...schema.panels.controls,
          sections: [
            {
              ...schema.panels.controls.sections[0],
              controls: {
                modes: {
                  ...modes,
                  defaultValue: [{ enabled: true, mode: "default" }],
                  itemControl: undefined,
                  itemControls: {
                    enabled: {
                      defaultValue: true,
                      label: "Enabled",
                      type: "switch" as const,
                    },
                    mode: modes.itemControl,
                  },
                },
              },
            },
          ],
        },
      },
    };
    const fitGuidance = getToolcraftSegmentedStaticFitError(modes.itemControl);

    expect(fitGuidance).not.toBeNull();
    expect(
      validateContractAcceptance({
        schema: compoundSchema,
        acceptance: collectionModesAcceptance,
      }),
    ).toEqual(
      expect.arrayContaining([
        `Style / modes (appearance.modes) itemControls.mode ${fitGuidance}`,
      ]),
    );
  });

  it.each([
    { labels: BOUNDARY_LABELS, type: "segmented" },
    { labels: SCREENSHOT_LABELS, type: "select" },
  ] as const)(
    "does not report itemControl fit guidance for nested $type",
    ({ labels, type }) => {
      const errors = validateContractAcceptance({
        schema: createRawCollectionModesSchema(type, labels),
        acceptance: collectionModesAcceptance,
      });

      expect(
        errors.some(
          (error) =>
            error.includes("itemControl") &&
            error.includes("preserve cell padding"),
        ),
      ).toBe(false);
    },
  );
});


=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\runtime\rendering\renderer-pipeline-runtime-owner-inspection.ts ===
import type { ToolcraftRendererPipelineRuntimeOwner } from "./renderer-pipeline-runtime-owner";

const retainedGenerationReaders = new WeakMap<
  ToolcraftRendererPipelineRuntimeOwner,
  () => number
>();

export function registerRendererPipelineRuntimeOwnerInspection(
  owner: ToolcraftRendererPipelineRuntimeOwner,
  readRetainedGenerationCount: () => number,
): void {
  retainedGenerationReaders.set(owner, readRetainedGenerationCount);
}

export function getRetainedRendererPipelineRuntimeGenerationCount(
  owner: ToolcraftRendererPipelineRuntimeOwner,
): number {
  const read = retainedGenerationReaders.get(owner);
  if (!read) {
    throw new Error("Renderer pipeline runtime owner inspection is unavailable.");
  }
  return read();
}


=== PATH: toolcraft-main\examples\neon-iceberg\src\toolcraft\runtime\source-assets\default-resource-path.ts ===
/** Classify canonical identities; original upload paths never choose disk paths. */
export function getToolcraftDefaultResourcePath(ref: string, digest: string): string {
  const folders: readonly [string, string][] = [
    ["media:image:", "images"],
    ["toolcraft:model-appearance:", "models/textures"],
    ["toolcraft:model-document:", "models/documents"],
    ["toolcraft:model-repair-plan:", "models/repairs"],
    ["toolcraft:model-source-bundle:", "models/bundles"],
    ["toolcraft:model-source:", "models/sources"],
  ];
  const folder = folders.find(([prefix]) => ref.startsWith(prefix))?.[1] ?? "files";
  return `toolcraft-defaults/${folder}/${digest}.bin`;
}

export function isToolcraftDefaultResourcePath(path: unknown, ref: string, digest: string): boolean {
  return path === getToolcraftDefaultResourcePath(ref, digest) ||
    path === `toolcraft-defaults/${digest}.bin`;
}


=== PATH: toolcraft-main\examples\neon-globe\src\toolcraft\runtime\model-import\formats\gltf-glb-document.ts ===
import { GLB_BUFFER, type JSONDocument } from "@gltf-transform/core";

import {
  gltfDecodeCheckpoint,
  gltfDecodeFailure,
} from "./gltf-decode-safety";

const GLB_MAGIC = 0x46546c67;
const GLB_VERSION = 2;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 8;

export type ExtractedGlb = Readonly<{
  jsonBytes: Uint8Array<ArrayBuffer>;
  resources: JSONDocument["resources"];
}>;

function malformedGlb(message: string): never {
  return gltfDecodeFailure("format", "malformed-glb", message);
}

export function extractGlbDocument(
  bytes: Uint8Array<ArrayBuffer>,
  signal: AbortSignal,
): ExtractedGlb {
  if (bytes.byteLength < HEADER_BYTES + CHUNK_HEADER_BYTES) {
    return malformedGlb("The GLB is too short to contain its JSON chunk.");
  }
  const view = new DataView(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  );
  if (view.getUint32(0, true) !== GLB_MAGIC) {
    return malformedGlb("The GLB magic header is invalid.");
  }
  if (view.getUint32(4, true) !== GLB_VERSION) {
    return malformedGlb("Only GLB version 2 is supported.");
  }
  const declaredLength = view.getUint32(8, true);
  if (declaredLength !== bytes.byteLength || declaredLength % 4 !== 0) {
    return malformedGlb("The GLB declared length does not match its bytes.");
  }

  let offset = HEADER_BYTES;
  let jsonBytes: Uint8Array<ArrayBuffer> | undefined;
  let binBytes: Uint8Array<ArrayBuffer> | undefined;
  let chunkIndex = 0;
  while (offset < declaredLength) {
    gltfDecodeCheckpoint(signal, chunkIndex);
    if (offset > declaredLength - CHUNK_HEADER_BYTES) {
      return malformedGlb("A GLB chunk header exceeds the declared length.");
    }
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const contentOffset = offset + CHUNK_HEADER_BYTES;
    if (
      chunkLength === 0 ||
      chunkLength % 4 !== 0 ||
      contentOffset > declaredLength - chunkLength
    ) {
      return malformedGlb("A GLB chunk has invalid or overflowing bounds.");
    }
    const chunk = new Uint8Array(
      bytes.buffer,
      bytes.byteOffset + contentOffset,
      chunkLength,
    );
    if (chunkIndex === 0) {
      if (chunkType !== JSON_CHUNK) {
        return malformedGlb("The first GLB chunk must contain JSON.");
      }
      jsonBytes = chunk;
    } else if (chunkType === JSON_CHUNK) {
      return malformedGlb("A GLB may contain only one JSON chunk.");
    } else if (chunkType === BIN_CHUNK) {
      if (binBytes) {
        return malformedGlb("A GLB may contain only one binary chunk.");
      }
      binBytes = chunk;
    }
    offset = contentOffset + chunkLength;
    chunkIndex += 1;
  }
  if (!jsonBytes || offset !== declaredLength) {
    return malformedGlb("The GLB JSON chunk is missing or truncated.");
  }
  const resources = Object.create(null) as JSONDocument["resources"];
  if (binBytes) resources[GLB_BUFFER] = binBytes;
  return Object.freeze({ jsonBytes, resources });
}


=== PATH: toolcraft-main\starter\src\app\acceptance\vector-screen-motion.test.ts ===
import { describe, expect, it } from "vitest";

import { requiresToolcraftVectorScreenMotion } from "./vector-screen-motion";

describe("spatial vector screen-motion requirement", () => {
  it.each([undefined, "default", "chromaOffset"])(
    "requires spatial variant %s",
    (variant) => {
      expect(
        requiresToolcraftVectorScreenMotion({ type: "vector", variant }),
      ).toBe(true);
      expect(
        requiresToolcraftVectorScreenMotion({
          type: "vector",
          variant,
          coordinateMode: "cartesian",
        }),
      ).toBe(true);
    },
  );

  it.each(["whiteBalance", "colorBalance", "toneBias"])(
    "keeps %s as semantic color axes",
    (variant) => {
      expect(
        requiresToolcraftVectorScreenMotion({ type: "vector", variant }),
      ).toBe(false);
    },
  );

  it("covers nested item templates without classifying ordinary controls as spatial", () => {
    expect(requiresToolcraftVectorScreenMotion({ type: "slider" })).toBe(false);
    expect(
      requiresToolcraftVectorScreenMotion({ type: "vector", xLabel: "Width" }),
    ).toBe(false);
    expect(
      requiresToolcraftVectorScreenMotion({ type: "vector", yLabel: "Height" }),
    ).toBe(false);
    expect(
      requiresToolcraftVectorScreenMotion({
        type: "sourceCollection",
        itemControl: { type: "vector" },
      }),
    ).toBe(true);
    expect(
      requiresToolcraftVectorScreenMotion({
        type: "fileDrop",
        itemControls: {
          color: { type: "color" },
          offset: { type: "vector" },
        },
      }),
    ).toBe(true);
    expect(
      requiresToolcraftVectorScreenMotion({
        type: "collectionActions",
        itemControls: {
          balance: { type: "vector", variant: "colorBalance" },
        },
      }),
    ).toBe(false);
  });
});


=== PATH: toolcraft-main\starter\e2e\browser-model-import-evidence-helpers.ts ===
import { expect } from "@playwright/test";

import { attachToolcraftBrowserRuntimeEvidence } from "./browser-runtime-evidence";
import {
  createToolcraftSemanticTransitionOptions,
  expectToolcraftExpectedOutcomeAfterAction,
  type ToolcraftSemanticEvidenceOptions,
} from "./browser-acceptance-transition-helpers";
import {
  assertToolcraftBrowserProofSession,
  readToolcraftBrowserObservation,
  runToolcraftBrowserAction,
  type ToolcraftBrowserAction,
  type ToolcraftBrowserObservation,
} from "./browser-proof-session";
import {
  expectToolcraftPersistentExpectedOutcome,
  expectToolcraftStableOutcomeBaseline,
  snapshotToolcraftOutcome,
} from "./stable-outcome-helpers";
import {
  validateToolcraftModelAppearanceObservation,
  validateToolcraftModelOutputObservation,
  type ToolcraftModelOutputObservation,
  type ToolcraftModelPackageObservation,
  type ToolcraftModelPresentationObservation,
  type ToolcraftModelResourceDisposalObservation,
} from "./browser-model-appearance-evidence";

export type { ToolcraftModelOutputObservation } from "./browser-model-appearance-evidence";

export type ToolcraftModelIdentityObservation = {
  assetId: string;
  documentId: string;
};

export type ToolcraftModelRepairProgressObservation = {
  completed: number;
  phase: string;
  total: number;
};

export type ToolcraftModelImportBrowserObservation = {
  active: ToolcraftModelIdentityObservation | null;
  advertisedFormats: readonly string[];
  attemptFormat: string | null;
  draft: ToolcraftModelIdentityObservation | null;
  exportOutput: ToolcraftModelOutputObservation | null;
  lifecycle:
    | "empty"
    | "staged"
    | "committed"
    | "repairable"
    | "repairing"
    | "verified"
    | "rejected"
    | "restored"
    | "unavailable";
  package: ToolcraftModelPackageObservation | null;
  persistenceState: "none" | "available" | "restored" | "unavailable";
  presentation: ToolcraftModelPresentationObservation | null;
  previewOutput: ToolcraftModelOutputObservation | null;
  rejection: { code: string; format: string } | null;
  repair: {
    available: boolean;
    diagnosisSignature: string | null;
    geometrySignature: string | null;
    progress: ToolcraftModelRepairProgressObservation | null;
    verification: "pending" | "passed" | null;
  };
  resources: ToolcraftModelResourceDisposalObservation;
  unavailableReason: string | null;
};

export type ToolcraftModelImportEvidenceOptions = ToolcraftSemanticEvidenceOptions & {
  target: string;
};

const evidenceTypeByCoverage = {
  "advertised-format-import": "model-advertised-format-import",
  "clean-commit": "model-clean-commit",
  "export-output": "model-export-output",
  "fatal-rejection": "model-fatal-rejection",
  "history-reset": "model-history-reset",
  "persistence-restore": "model-persistence-restore",
  "preview-output": "model-preview-output",
  "repair-action": "model-repair-action",
  "repair-progress": "model-repair-progress",
  "repairable-diagnosis": "model-repairable-diagnosis",
  "resource-unavailable": "model-resource-unavailable",
  "staged-preview": "model-staged-preview",
  "verified-repair": "model-verified-repair",
} as const;

type ModelCoverage = keyof typeof evidenceTypeByCoverage;
type ModelObservation = ToolcraftBrowserObservation<ToolcraftModelImportBrowserObservation>;

function message(coverage: ModelCoverage, requirementId: string): string {
  return `Model import ${coverage} "${requirementId}" must prove the observed lifecycle and product output before evidence is attached.`;
}

function expectNonEmpty(value: string, description: string): void {
  expect(value.trim(), description).not.toBe("");
}

function validateIdentity(identity: ToolcraftModelIdentityObservation, description: string): void {
  expectNonEmpty(identity.assetId, `${description} must identify the model asset.`);
  expectNonEmpty(identity.documentId, `${description} must identify the model document.`);
}

function validateProgress(
  progress: ToolcraftModelRepairProgressObservation,
  description: string,
): void {
  expectNonEmpty(progress.phase, `${description} must name the repair phase.`);
  expect(Number.isInteger(progress.completed)).toBe(true);
  expect(Number.isInteger(progress.total)).toBe(true);
  expect(progress.total, `${description} total work must be positive.`).toBeGreaterThan(0);
  expect(progress.completed, `${description} completed work cannot be negative.`).toBeGreaterThanOrEqual(0);
  expect(progress.completed, `${description} cannot exceed total work.`).toBeLessThanOrEqual(progress.total);
}

export function validateToolcraftModelImportObservation(
  observation: ToolcraftModelImportBrowserObservation,
  options: ToolcraftModelImportEvidenceOptions,
): void {
  const description = `Model import evidence "${options.requirementId}"`;
  expect(new Set(observation.advertisedFormats).size).toBe(observation.advertisedFormats.length);
  for (const format of observation.advertisedFormats) expect(format).toMatch(/^[a-z0-9]+$/u);
  if (observation.attemptFormat !== null) expect(observation.attemptFormat).toMatch(/^[a-z0-9]+$/u);
  if (observation.active) validateIdentity(observation.active, `${description} active identity`);
  if (observation.draft) validateIdentity(observation.draft, `${description} draft identity`);
  if (observation.previewOutput) {
    validateToolcraftModelOutputObservation(
      observation.previewOutput,
      `${description} preview`,
    );
  }
  if (observation.exportOutput) {
    validateToolcraftModelOutputObservation(
      observation.exportOutput,
      `${description} export`,
    );
  }
  validateToolcraftModelAppearanceObservation(observation, description);
  if (observation.repair.progress) validateProgress(observation.repair.progress, `${description} progress`);
  if (observation.rejection) {
    expectNonEmpty(observation.rejection.code, `${description} rejection must have a code.`);
    expect(observation.rejection.format).toMatch(/^[a-z0-9]+$/u);
  }
  if (observation.unavailableReason !== null) {
    expectNonEmpty(observation.unavailableReason, `${description} unavailable state needs a reason.`);
  }
}

async function expectTransition(
  observation: ModelObservation,
  action: ToolcraftBrowserAction,
  expected: ToolcraftModelImportBrowserObservation,
  coverage: ModelCoverage,
  options: ToolcraftModelImportEvidenceOptions,
) {
  validateToolcraftModelImportObservation(expected, options);
  const result = await expectToolcraftExpectedOutcomeAfterAction(
    observation,
    action,
    expected,
    createToolcraftSemanticTransitionOptions(message(coverage, options.requirementId), options),
  );
  validateToolcraftModelImportObservation(result.before, options);
  return result;
}

async function attachCoverage(
  coverage: ModelCoverage,
  options: ToolcraftModelImportEvidenceOptions,
): Promise<void> {
  await attachToolcraftBrowserRuntimeEvidence({
    evidenceType: evidenceTypeByCoverage[coverage],
    requirementId: `${options.requirementId}#${coverage}`,
    target: options.target,
  });
}

function expectOutputForIdentity(
  output: ToolcraftModelOutputObservation | null,
  identity: ToolcraftModelIdentityObservation | null,
  opacity: number,
  description: string,
): asserts output is ToolcraftModelOutputObservation {
  expect(output, `${description} must expose rendered output.`).not.toBeNull();
  expect(identity, `${description} must identify the rendered model.`).not.toBeNull();
  expect(output!.documentId).toBe(identity!.documentId);
  expect(output!.modelSignature).toBe(identity!.assetId);
  expect(output!.opacity, `${description} must use the required opacity.`).toBeCloseTo(opacity, 6);
}

export async function expectToolcraftModelAdvertisedFormatImport(
  observation: ModelObservation, action: ToolcraftBrowserAction,
  expected: ToolcraftModelImportBrowserObservation, options: ToolcraftModelImportEvidenceOptions,
) {
  const { after, before } = await expectTransition(observation, action, expected, "advertised-format-import", options);
  expect(after.attemptFormat).not.toBeNull();
  expect(after.advertisedFormats).toContain(after.attemptFormat);
  expect(after.draft, "An admitted import must create a draft identity.").not.toBeNull();
  expect(after.active, "Admission must preserve the committed model.").toEqual(before.active);
  expect(after.lifecycle).toBe("staged");
  await attachCoverage("advertised-format-import", options);
  return after;
}

export async function expectToolcraftModelStagedPreview(
  observation: ModelObservation, action: ToolcraftBrowserAction,
  expected: ToolcraftModelImportBrowserObservation, options: ToolcraftModelImportEvidenceOptions,
) {
  const { after, before } = await expectTransition(observation, action, expected, "staged-preview", options);
  expect(after.lifecycle).toBe("staged");
  expect(after.active).toEqual(before.active);
  expectOutputForIdentity(after.previewOutput, after.draft, 0.4, "Staged preview");
  await attachCoverage("staged-preview", options);
  return after;
}

export async function expectToolcraftModelCleanCommit(
  observation: ModelObservation, action: ToolcraftBrowserAction,
  expected: ToolcraftModelImportBrowserObservation, options: ToolcraftModelImportEvidenceOptions,
) {
  const { after, before } = await expectTransition(observation, action, expected, "clean-commit", options);
  expect(before.draft, "Clean commit proof requires a staged draft.").not.toBeNull();
  expect(after.lifecycle).toBe("committed");
  expect(after.active).toEqual(before.draft);
  expect(after.draft).toBeNull();
  expect(after.repair.available).toBe(false);
  expect(after.repair.progress).toBeNull();
  expectOutputForIdentity(after.previewOutput, after.active, 1, "Committed preview");
  await attachCoverage("clean-commit", options);
  return after;
}

export async function expectToolcraftModelRepairableDiagnosis(
  observation: ModelObservation, action: ToolcraftBrowserAction,
  expected: ToolcraftModelImportBrowserObservation, options: ToolcraftModelImportEvidenceOptions,
) {
  const { after, before } = await expectTransition(observation, action, expected, "repairable-diagnosis", options);
  expect(after.lifecycle).toBe("repairable");
  expect(after.active).toEqual(before.active);
  expect(after.draft).not.toBeNull();
  expect(after.repair.available).toBe(true);
  expectNonEmpty(after.repair.diagnosisSignature ?? "", "Repairable diagnosis must identify issues.");
  expectNonEmpty(after.repair.geometrySignature ?? "", "Repairable diagnosis must identify geometry.");
  expect(after.repair.progress).toBeNull();
  expectOutputForIdentity(after.previewOutput, after.draft, 0.4, "Repairable preview");
  await attachCoverage("repairable-diagnosis", options);
  return after;
}

export async function expectToolcraftModelRepairAction(
  observation: ModelObservation, action: ToolcraftBrowserAction,
  expected: ToolcraftModelImportBrowserObservation, options: ToolcraftModelImportEvidenceOptions,
) {
  const { after, before } = await expectTransition(observation, action, expected, "repair-action", options);
  expect(before.lifecycle).toBe("repairable");
  expect(before.repair.available).toBe(true);
  expect(after.lifecycle).toBe("repairing");
  expect(after.active).toEqual(before.active);
  expect(after.draft).toEqual(before.draft);
  expect(after.repair.progress).not.toBeNull();
  expectOutputForIdentity(after.previewOutput, after.draft, 0.4, "Repairing preview");
  await attachCoverage("repair-action", options);
  return after;
}

export async function expectToolcraftModelRepairProgress(
  observation: ModelObservation, action: ToolcraftBrowserAction,
  expected: ToolcraftModelImportBrowserObservation, options: ToolcraftModelImportEvidenceOptions,
) {
  const { after, before } = await expectTransition(observation, action, expected, "repair-progress", options);
  expect(before.lifecycle).toBe("repairing");
  expect(after.lifecycle).toBe("repairing");
  expect(after.active).toEqual(before.active);
  expect(after.draft).toEqual(before.draft);
  expect(before.repair.progress).not.toBeNull();
  expect(after.repair.progress).not.toBeNull();
  expect(after.repair.progress!.total).toBe(before.repair.progress!.total);
  expect(after.repair.progress!.completed, "Repair requires forward progress.").toBeGreaterThan(before.repair.progress!.completed);
  expectOutputForIdentity(after.previewOutput, after.draft, 0.4, "Repair progress preview");
  await attachCoverage("repair-progress", options);
  return after;
}

export async function expectToolcraftModelVerifiedRepair(
  observation: ModelObservation, action: ToolcraftBrowserAction,
  expected: ToolcraftModelImportBrowserObservation, options: ToolcraftModelImportEvidenceOptions,
) {
  const { after, before } = await expectTransition(observation, action, expected, "verified-repair", options);
  expect(before.lifecycle).toBe("repairing");
  expect(before.draft, "Verified repair proof requires a draft.").not.toBeNull();
  expect(after.lifecycle).toBe("verified");
  expect(after.active).toEqual(before.draft);
  expect(after.draft).toBeNull();
  expect(after.repair.available).toBe(false);
  expect(after.repair.progress).toBeNull();
  expect(after.repair.verification).toBe("passed");
  expectNonEmpty(after.repair.geometrySignature ?? "", "Verified repair must identify geometry.");
  expect(after.repair.geometrySignature).not.toBe(before.repair.geometrySignature);
  expectOutputForIdentity(after.previewOutput, after.active, 1, "Verified preview");
  await attachCoverage("verified-repair", options);
  return after;
}

export async function expectToolcraftModelFatalRejection(
  observation: ModelObservation, action: ToolcraftBrowserAction,
  expected: ToolcraftModelImportBrowserObservation, options: ToolcraftModelImportEvidenceOptions,
) {
  const { after, before } = await expectTransition(observation, action, expected, "fatal-rejection", options);
  expect(before.active, "Rejection proof requires a committed model.").not.toBeNull();
  expect(after.lifecycle).toBe("rejected");
  expect(after.active).toEqual(before.active);
  expect(after.draft).toBeNull();
  expect(after.previewOutput).toEqual(before.previewOutput);
  expect(after.rejection).not.toBeNull();
  expect(after.rejection!.format).toBe(after.attemptFormat);
  await attachCoverage("fatal-rejection", options);
  return after;
}

export async function expectToolcraftModelPersistenceRestore(
  observation: ModelObservation, persistAction: ToolcraftBrowserAction,
  reloadAction: ToolcraftBrowserAction<"reload">, expected: ToolcraftModelImportBrowserObservation,
  options: ToolcraftModelImportEvidenceOptions,
) {
  assertToolcraftBrowserProofSession(observation, persistAction, reloadAction);
  validateToolcraftModelImportObservation(expected, options);
  expect(expected.lifecycle).toBe("restored");
  expect(expected.persistenceState).toBe("restored");
  expect(expected.active).not.toBeNull();
  expectOutputForIdentity(expected.previewOutput, expected.active, 1, "Restored preview");
  const observe = () => readToolcraftBrowserObservation(observation);
  const proofMessage = message("persistence-restore", options.requirementId);
  const transitionOptions = createToolcraftSemanticTransitionOptions(proofMessage, options);
  const before = snapshotToolcraftOutcome(await observe(), proofMessage);
  expect(before).not.toEqual(expected);
  await expectToolcraftStableOutcomeBaseline(observe, before, transitionOptions);
  await runToolcraftBrowserAction(persistAction);
  await expectToolcraftPersistentExpectedOutcome(observe, expected, transitionOptions);
  await runToolcraftBrowserAction(reloadAction, "reload");
  const restored = await expectToolcraftPersistentExpectedOutcome(observe, expected, transitionOptions);
  validateToolcraftModelImportObservation(restored, options);
  await attachCoverage("persistence-restore", options);
  return restored;
}

export async function expectToolcraftModelResourceUnavailable(
  observation: ModelObservation, action: ToolcraftBrowserAction,
  expected: ToolcraftModelImportBrowserObservation, options: ToolcraftModelImportEvidenceOptions,
) {
  const { after, before } = await expectTransition(observation, action, expected, "resource-unavailable", options);
  expect(before.active).not.toBeNull();
  expect(after.lifecycle).toBe("unavailable");
  expect(after.persistenceState).toBe("unavailable");
  expect(after.active).toEqual(before.active);
  expect(after.previewOutput).toBeNull();
  expectNonEmpty(after.unavailableReason ?? "", "Unavailable restore needs a typed reason.");
  await attachCoverage("resource-unavailable", options);
  return after;
}

export async function expectToolcraftModelPreviewOutput(
  observation: ModelObservation, action: ToolcraftBrowserAction,
  expected: ToolcraftModelImportBrowserObservation, options: ToolcraftModelImportEvidenceOptions,
) {
  const { after, before } = await expectTransition(observation, action, expected, "preview-output", options);
  expect(after.lifecycle === "committed" || after.lifecycle === "verified").toBe(true);
  expect(after.active).toEqual(before.active);
  expectOutputForIdentity(after.previewOutput, after.active, 1, "Model preview");
  expect(before.previewOutput).not.toBeNull();
  expect(after.previewOutput!.outputSignature).not.toBe(before.previewOutput!.outputSignature);
  expect(after.previewOutput!.pixelSignature).not.toBe(before.previewOutput!.pixelSignature);
  expect(after.previewOutput!.documentId).toBe(before.previewOutput!.documentId);
  expect(after.previewOutput!.presentationCacheKey)
    .toBe(before.previewOutput!.presentationCacheKey);
  await attachCoverage("preview-output", options);
  return after;
}

export async function expectToolcraftModelExportOutput(
  observation: ModelObservation, action: ToolcraftBrowserAction,
  expected: ToolcraftModelImportBrowserObservation, options: ToolcraftModelImportEvidenceOptions,
) {
  const { after, before } = await expectTransition(observation, action, expected, "export-output", options);
  expect(after.active).toEqual(before.active);
  expect(after.previewOutput).toEqual(before.previewOutput);
  expect(before.exportOutput).toBeNull();
  expectOutputForIdentity(after.exportOutput, after.active, 1, "Model export");
  expect(after.previewOutput).not.toBeNull();
  expect(after.exportOutput!.modelSignature).toBe(after.previewOutput!.modelSignature);
  expect(after.exportOutput!.documentId).toBe(after.previewOutput!.documentId);
  expect(after.exportOutput!.presentationCacheKey)
    .toBe(after.previewOutput!.presentationCacheKey);
  expect(
    after.exportOutput!.pixelSignature,
    "Model export must preserve the current preview appearance and orientation pixels.",
  ).toBe(after.previewOutput!.pixelSignature);
  await attachCoverage("export-output", options);
  return after;
}

export async function expectToolcraftModelHistoryReset(
  observation: ModelObservation, undoAction: ToolcraftBrowserAction,
  redoAction: ToolcraftBrowserAction, resetAction: ToolcraftBrowserAction,
  expectedBaseline: ToolcraftModelImportBrowserObservation,
  expectedChanged: ToolcraftModelImportBrowserObservation,
  options: ToolcraftModelImportEvidenceOptions,
): Promise<void> {
  assertToolcraftBrowserProofSession(observation, undoAction, redoAction, resetAction);
  validateToolcraftModelImportObservation(expectedBaseline, options);
  validateToolcraftModelImportObservation(expectedChanged, options);
  expect(expectedBaseline.active).not.toEqual(expectedChanged.active);
  expect(expectedBaseline.previewOutput).not.toEqual(expectedChanged.previewOutput);
  expect(await readToolcraftBrowserObservation(observation)).toEqual(expectedChanged);
  const transitionOptions = createToolcraftSemanticTransitionOptions(message("history-reset", options.requirementId), options);
  await expectToolcraftExpectedOutcomeAfterAction(observation, undoAction, expectedBaseline, transitionOptions);
  await expectToolcraftExpectedOutcomeAfterAction(observation, redoAction, expectedChanged, transitionOptions);
  await expectToolcraftExpectedOutcomeAfterAction(observation, resetAction, expectedBaseline, transitionOptions);
  await attachCoverage("history-reset", options);
}


=== PATH: toolcraft-main\examples\neon-iceberg\src\toolcraft\runtime\modules\built-ins\timeline\core\timeline-playback-commands.ts ===
import { commitToolcraftStructuralPatch } from "../../../../state/history-patches";
import {
  clampToolcraftTimelineDurationSeconds,
  clampToolcraftTimelineTime, toolcraftTimelineMinDurationSeconds
} from "../../../../state/timeline-values";
import type {
  ToolcraftState
} from "../../../../state/types";
import type { ToolcraftTimelineCommand } from "../contracts";

export function reduceTimelinePlaybackCommand(state: ToolcraftState, command: Extract<ToolcraftTimelineCommand, { type: "timeline.setCurrentTime" | "timeline.setDuration" | "timeline.setExpanded" | "timeline.toggleExpanded" | "timeline.setPlaying" | "timeline.togglePlayback" | "timeline.toggleLoop"; }>): ToolcraftState {
  switch (command.type) {
    case "timeline.setCurrentTime": {
      return {
        ...state,
        timeline: {
          ...state.timeline,
          currentTimeSeconds: clampToolcraftTimelineTime(
            command.currentTimeSeconds,
            state.timeline.durationSeconds,
          ),
        },
      };
    }
    case "timeline.setDuration": {
      const durationSeconds = clampToolcraftTimelineDurationSeconds(
        command.durationSeconds,
        toolcraftTimelineMinDurationSeconds,
      );
      const timeline = {
        ...state.timeline,
        currentTimeSeconds: clampToolcraftTimelineTime(
          state.timeline.currentTimeSeconds,
          durationSeconds,
        ),
        durationSeconds,
      };

      return commitToolcraftStructuralPatch(state, {
        after: { timeline },
        before: { timeline: state.timeline },
        label: "Set timeline duration",
      });
    }
    case "timeline.setExpanded": {
      if (state.timeline.expanded === command.expanded) {
        return state;
      }

      return {
        ...state,
        timeline: {
          ...state.timeline,
          expanded: command.expanded,
        },
      };
    }
    case "timeline.toggleExpanded": {
      return {
        ...state,
        timeline: {
          ...state.timeline,
          expanded: !state.timeline.expanded,
        },
      };
    }
    case "timeline.setPlaying": {
      return {
        ...state,
        timeline: {
          ...state.timeline,
          isPlaying: command.isPlaying,
        },
      };
    }
    case "timeline.togglePlayback": {
      const shouldRestartPlayback =
        !state.timeline.isPlaying &&
        state.timeline.currentTimeSeconds >= state.timeline.durationSeconds;

      return {
        ...state,
        timeline: {
          ...state.timeline,
          currentTimeSeconds: shouldRestartPlayback
            ? 0
            : state.timeline.currentTimeSeconds,
          isPlaying: !state.timeline.isPlaying,
        },
      };
    }
    case "timeline.toggleLoop": {
      return {
        ...state,
        timeline: {
          ...state.timeline,
          isLooping: !state.timeline.isLooping,
        },
      };
    }
  }
}


=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\runtime\modules\built-ins\model-3d\core\model-hydrator.ts ===
import {
  createToolcraftDefaultModelFiles,
  findToolcraftDefaultModelSchemaAsset,
  isToolcraftDefaultModelPlaceholder,
  resolveToolcraftDefaultModelControl,
} from "../../../../model-import/default-model-source-assets";
import { normalizeToolcraftModelImportLimits } from "../../../../model-import/model-import-limits";
import {
  hydrateToolcraftPersistedModels,
  type ToolcraftModelHydrationController,
} from "../../../../model-import/model-persistence-hydration";
import {
  createToolcraftModelWorkerClient,
  type ToolcraftModelWorkerClient,
} from "../../../../model-import/worker/model-import-worker-client";
import type {
  ToolcraftCommand,
  ToolcraftMediaAsset,
  ToolcraftState,
} from "../../../../state/types";
import { snapshotToolcraftSourceAssetControl } from "../../../../source-assets/source-asset-admission";
import type { ToolcraftSourceAssetCleanupManager } from "../../../../source-assets/source-asset-cleanup-manager";
import {
  createToolcraftSourceAssetFeedback,
  getToolcraftSourceAssetFeedback,
} from "../../../../source-assets/source-asset-feedback";
import type { ToolcraftSourceAssetImportRunner } from "../../../../source-assets/source-asset-import-runner";
import type {
  ToolcraftSourceAssetDefaultReplacement,
  ToolcraftSourceAssetJobManager,
} from "../../../../source-assets/source-asset-job-manager";
import type { ToolcraftSourceAssetOperationStore } from "../../../../source-assets/source-asset-operation-store";
import type { ToolcraftBinaryAssetRepository } from "../../../../source-assets/repository/binary-asset-repository";
import type { ToolcraftSourceAssetFeedback } from "../../../../source-assets/source-asset-types";

export type ToolcraftSourceAssetModelHydrator = Readonly<{
  cancel: () => void;
  disposeWorker: () => void;
  hydrateModels: () => Promise<void>;
  settle: () => Promise<void>;
}>;

export function createToolcraftSourceAssetModelHydrator({
  cleanupManager,
  createModelWorkerClient,
  dispatch,
  getState,
  importRunner,
  isDefaultReplacementCurrent,
  jobManager,
  operationStore,
  repository,
}: Readonly<{
  cleanupManager: ToolcraftSourceAssetCleanupManager;
  createModelWorkerClient?: () => ToolcraftModelWorkerClient;
  dispatch: (command: ToolcraftCommand) => void;
  getState: () => ToolcraftState;
  importRunner: ToolcraftSourceAssetImportRunner;
  isDefaultReplacementCurrent: (
    replacement: ToolcraftSourceAssetDefaultReplacement,
  ) => boolean;
  jobManager: ToolcraftSourceAssetJobManager;
  operationStore: ToolcraftSourceAssetOperationStore;
  repository: ToolcraftBinaryAssetRepository;
}>): ToolcraftSourceAssetModelHydrator {
  let hydration: ToolcraftModelHydrationController | null = null;
  let hydrationCompletion: Promise<void> | null = null;
  let hydrationRerunRequested = false;
  let hydrationWorkerClient: ToolcraftModelWorkerClient | null = null;
  let workerDisposed = false;

  const markDefaultModelUnavailable = (
    replacement: ToolcraftSourceAssetDefaultReplacement,
    feedback: ToolcraftSourceAssetFeedback,
  ): void => {
    const placeholder = getState().mediaAssets.find(
      (asset) => asset.id === replacement.assetId,
    );
    if (
      placeholder?.assetKind !== "model" ||
      !isDefaultReplacementCurrent(replacement)
    ) return;

    dispatch({
      asset: Object.freeze({
        ...placeholder,
        lastRepairError: feedback,
        lifecycle: "unavailable" as const,
      }),
      expectedPlaceholderRef: replacement.placeholderRef,
      type: "media.hydrateDefaultModel",
    });
  };

  const hydrateDefaultModel = async (
    placeholder: Extract<ToolcraftMediaAsset, { assetKind: "model"; }>,
  ): Promise<void> => {
    if (!placeholder.sourceTarget) {
      markDefaultModelUnavailable(
        {
          assetId: placeholder.id,
          layerId: placeholder.layerId,
          placeholderRef: placeholder.sourceBundleRef,
          sourceTarget: "",
        },
        createToolcraftSourceAssetFeedback(
          "default-model-target-missing",
          "The default model has no upload target.",
          "bundle",
        ),
      );
      return;
    }
    const replacement: ToolcraftSourceAssetDefaultReplacement = Object.freeze({
      assetId: placeholder.id,
      layerId: placeholder.layerId,
      placeholderRef: placeholder.sourceBundleRef,
      sourceTarget: placeholder.sourceTarget,
    });

    try {
      const schemaAsset = findToolcraftDefaultModelSchemaAsset(
        getState().schema,
        placeholder,
      );
      if (!schemaAsset) {
        throw new Error("The default model no longer exists in the app schema.");
      }
      const control = resolveToolcraftDefaultModelControl(
        getState().schema,
        schemaAsset,
      );
      const files = createToolcraftDefaultModelFiles(
        schemaAsset,
        normalizeToolcraftModelImportLimits(control.modelLimits),
      );
      const controlSnapshot = snapshotToolcraftSourceAssetControl(control);
      if (!controlSnapshot) {
        throw new Error("Default model control snapshot is unavailable.");
      }
      const admission = jobManager.reserveAdmission(replacement.sourceTarget);
      const outcome = await jobManager.trackInflight(
        importRunner.runAdmittedImport(
          Object.freeze({
            files,
            origin: "panel" as const,
            target: replacement.sourceTarget,
          }),
          controlSnapshot,
          admission,
          replacement,
        ),
      );
      if (outcome.kind === "rejected") {
        markDefaultModelUnavailable(replacement, outcome.feedback);
      }
    } catch (error) {
      markDefaultModelUnavailable(
        replacement,
        getToolcraftSourceAssetFeedback(error, "default-model-import-failed"),
      );
    }
  };

  const cancelStaleDefaultModelJobs = (): void => {
    for (const job of jobManager.getActiveJobs()) {
      if (
        job.defaultReplacement &&
        !isDefaultReplacementCurrent(job.defaultReplacement)
      ) {
        job.controller.abort();
        operationStore.setOperation({ phase: "idle", target: job.target });
      }
    }
  };

  const runHydrationRound = async (): Promise<void> => {
    cancelStaleDefaultModelJobs();
    const restoringModels = getState().mediaAssets.filter(
      (asset): asset is Extract<ToolcraftMediaAsset, { assetKind: "model"; }> =>
        asset.assetKind === "model" && asset.lifecycle === "restoring",
    );
    const defaultHydrations = restoringModels
      .filter(isToolcraftDefaultModelPlaceholder)
      .filter((asset) => !jobManager.hasDefaultReplacement(asset.id))
      .map((asset) => hydrateDefaultModel(asset));

    const hasPersistedModels = restoringModels.some(
      (asset) => !isToolcraftDefaultModelPlaceholder(asset),
    );
    let persistedHydration: Promise<void> = Promise.resolve();
    if (hasPersistedModels) {
      hydrationWorkerClient ??= createModelWorkerClient?.() ??
        createToolcraftModelWorkerClient();
      hydration = hydrateToolcraftPersistedModels({
        dispatch,
        getState,
        repository,
        workerClient: hydrationWorkerClient,
      });
      persistedHydration = hydration.promise;
    }
    await Promise.all([...defaultHydrations, persistedHydration]);
  };

  const hydrateModels = (): Promise<void> => {
    if (jobManager.isDisposed()) return Promise.resolve();
    cancelStaleDefaultModelJobs();
    if (hydrationCompletion) {
      hydrationRerunRequested = true;
      return hydrationCompletion.then(() => {
        if (jobManager.isDisposed() || !hydrationRerunRequested) return;
        hydrationRerunRequested = false;
        return hydrateModels();
      });
    }

    const completion = runHydrationRound().finally(async () => {
      hydration = null;
      if (!jobManager.isDisposed()) await cleanupManager.collect();
      if (hydrationCompletion === completion) hydrationCompletion = null;
    });
    hydrationCompletion = completion;
    return completion;
  };

  return Object.freeze({
    cancel: () => hydration?.cancel(),
    disposeWorker: () => {
      if (workerDisposed) return;
      workerDisposed = true;
      hydrationWorkerClient?.dispose();
    },
    hydrateModels,
    settle: async () => {
      if (hydrationCompletion) {
        await Promise.allSettled([hydrationCompletion]);
      }
    },
  });
}


=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\runtime\state\persistence-codec-types.ts ===
import type { ToolcraftPersistenceSliceCodec } from "../modules/contract/persistence-codec";
import type { ResolvedToolcraftAppSchema } from "../schema/resolved-app-schema";
import type { ToolcraftInitialState, ToolcraftState } from "./types";
export type ToolcraftWorkspaceSliceCodec = ToolcraftPersistenceSliceCodec<ToolcraftState, ResolvedToolcraftAppSchema, ToolcraftInitialState>;


=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\runtime\react\canvas\use-canvas-pan-shortcut.ts ===
"use client";

import * as React from "react";

const keyboardEditorSelector = [
  "input",
  "textarea",
  "select",
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]',
].join(",");
const keyboardControlSelector = [
  "button",
  "a[href]",
  '[role="button"]',
  '[role="slider"]',
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="menu"]',
  '[role="switch"]',
  '[role="checkbox"]',
  '[role="radio"]',
].join(",");

export function useCanvasPanShortcut({
  draggable,
  onCancel,
  viewportRef,
}: {
  draggable: boolean;
  onCancel: () => void;
  viewportRef: React.RefObject<HTMLDivElement | null>;
}): boolean {
  const [pressed, setPressed] = React.useState(false);

  React.useEffect(() => {
    const viewport = viewportRef.current;
    if (!draggable || !viewport) {
      setPressed(false);
      return;
    }
    const document = viewport.ownerDocument;
    const window = document.defaultView;
    let keyboardNavigation = true;
    const handlePointerDown = (): void => { keyboardNavigation = false; };
    const isCanvasKeyboardTarget = (target: EventTarget | null): boolean => {
      if (target instanceof Element && target.closest(keyboardEditorSelector)) {
        return false;
      }
      const control = target instanceof Element
        ? target.closest(keyboardControlSelector)
        : null;
      // Keyboard navigation takes priority even if the parked pointer happens
      // to be over the canvas. A pointer-focused button is not a keyboard claim.
      if (control && keyboardNavigation) return false;
      // A clicked panel button may keep focus after the pointer returns to the
      // scene. The hand tool must not require an extra canvas click in that case.
      if (viewport.matches(":hover")) return true;
      if (control) return false;
      return (
        target === document ||
        target === document.body ||
        target === document.documentElement ||
        (target instanceof Node && viewport.contains(target))
      );
    };
    let claimed = false;
    const cancel = (): void => {
      claimed = false;
      setPressed(false);
      onCancel();
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Tab" || event.key.startsWith("Arrow")) {
        keyboardNavigation = true;
      }
      if (
        (event.code !== "Space" && event.key !== " ") ||
        event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey ||
        !isCanvasKeyboardTarget(event.target)
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      claimed = true;
      setPressed(true);
    };
    const handleKeyUp = (event: KeyboardEvent): void => {
      if (event.code !== "Space" && event.key !== " ") return;
      if (claimed) {
        event.preventDefault();
        event.stopPropagation();
      }
      claimed = false;
      setPressed(false);
    };
    const handleFocus = (event: FocusEvent): void => {
      if (!isCanvasKeyboardTarget(event.target)) cancel();
    };
    const handleVisibility = (): void => {
      if (document.hidden) cancel();
    };
    document.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keyup", handleKeyUp, true);
    document.addEventListener("focusin", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    window?.addEventListener("blur", cancel);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keyup", handleKeyUp, true);
      document.removeEventListener("focusin", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      window?.removeEventListener("blur", cancel);
    };
  }, [draggable, onCancel, viewportRef]);

  return draggable && pressed;
}


=== PATH: toolcraft-main\examples\neon-globe\src\toolcraft\ui\components\composites\command.tsx ===
"use client";

import * as React from "react";
import { Command as CommandPrimitive } from "cmdk";

import { cn } from "../../lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./dialog";
import { MagnifyingGlassIcon, CheckIcon } from "@phosphor-icons/react";
import { ScrollFade } from "../primitives";

const commandWindowFrameClassName =
  "floating-popup-surface overflow-hidden rounded-3xl border popup-text-xs-plus text-[color:var(--popover-foreground)]";

const CommandWindowFrame = React.forwardRef<HTMLDivElement, React.ComponentProps<"div">>(
  ({ className, ...props }, ref) => {
    return (
      <div
        data-slot="command-window-frame"
        ref={ref}
        className={cn(commandWindowFrameClassName, className)}
        {...props}
      />
    );
  },
);
CommandWindowFrame.displayName = "CommandWindowFrame";

function Command({ className, ...props }: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      data-slot="command"
      className={cn(
        "floating-popup-fill flex w-full min-h-0 flex-col overflow-hidden rounded-3xl text-[color:var(--popover-foreground)]",
        className,
      )}
      {...props}
    />
  );
}

function CommandDialog({
  title = "Command Palette",
  description = "Search for a command to run...",
  children,
  className,
  showCloseButton = false,
  ...props
}: Omit<React.ComponentProps<typeof Dialog>, "children"> & {
  title?: string;
  description?: string;
  className?: string;
  showCloseButton?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Dialog {...props}>
      <DialogContent
        className={cn(
          commandWindowFrameClassName,
          "top-1/3 translate-y-0 gap-0 rounded-3xl! p-0 ring-0",
          className,
        )}
        showCloseButton={showCloseButton}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

const CommandInput = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Input>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Input> & {
    leadingVisual?: React.ReactNode;
  }
>(({ className, leadingVisual, ...props }, ref) => {
  return (
    <label
      data-slot="command-input-wrapper"
      className="flex w-full items-center gap-3 px-4 py-3 text-[color:var(--foreground)]"
    >
      <span
        data-slot="command-input-leading-visual"
        className="flex size-(--command-icon-size) shrink-0 items-center justify-center text-[color:var(--foreground)]"
      >
        {leadingVisual ?? <MagnifyingGlassIcon className="size-(--command-icon-size)" />}
      </span>
      <CommandPrimitive.Input
        className={cn(
          "w-full min-w-0 border-0 bg-transparent p-0 text-xs-plus leading-relaxed font-medium shadow-none outline-hidden placeholder:text-[color:var(--muted-foreground)] disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        data-slot="command-input"
        ref={ref}
        {...props}
      />
    </label>
  );
});
CommandInput.displayName = CommandPrimitive.Input.displayName;

const CommandTextInput = React.forwardRef<
  HTMLInputElement,
  React.ComponentPropsWithoutRef<"input"> & {
    leadingVisual?: React.ReactNode;
    typography?: "default" | "popup";
  }
>(({ className, leadingVisual, typography = "popup", ...props }, ref) => {
  return (
    <label
      data-slot="command-input-wrapper"
      className="flex w-full items-center gap-3 px-4 py-3 text-[color:var(--foreground)]"
    >
      <span
        data-slot="command-input-leading-visual"
        className="flex size-(--command-icon-size) shrink-0 items-center justify-center text-[color:var(--foreground)]"
      >
        {leadingVisual ?? <MagnifyingGlassIcon className="size-(--command-icon-size)" />}
      </span>
      <input
        aria-controls={props["aria-controls"] ?? "command-listbox"}
        aria-autocomplete="list"
        aria-expanded={props["aria-expanded"] ?? false}
        autoComplete="off"
        autoCorrect="off"
        className={cn(
          "w-full min-w-0 border-0 bg-transparent p-0 font-medium shadow-none outline-hidden placeholder:text-[color:var(--muted-foreground)] disabled:cursor-not-allowed disabled:opacity-50",
          typography === "default" ? "text-base/relaxed" : "popup-text-xs-plus leading-relaxed",
          className,
        )}
        data-slot="command-input"
        ref={ref}
        role="combobox"
        spellCheck={false}
        type="text"
        {...props}
      />
    </label>
  );
});
CommandTextInput.displayName = "CommandTextInput";

function CommandList({
  className,
  scrollFade = false,
  scrollFadeClassName,
  scrollFadeContainerClassName,
  scrollFadeWatch = [],
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List> & {
  scrollFade?: boolean;
  scrollFadeClassName?: string;
  scrollFadeContainerClassName?: string;
  scrollFadeWatch?: readonly unknown[];
}) {
  const commandList = (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn(
        "no-scrollbar max-h-72 min-h-0 scroll-pt-1 overflow-x-hidden overflow-y-auto outline-none **:[[cmdk-list-sizer]]:min-w-full",
        scrollFade ? "max-h-none! overflow-visible!" : null,
        className,
      )}
      {...props}
    />
  );

  if (!scrollFade) {
    return commandList;
  }

  return (
    <ScrollFade
      className={cn("max-h-72 scroll-pt-1", scrollFadeClassName)}
      containerClassName={scrollFadeContainerClassName}
      intensity="medium"
      preset="large"
      showOppositeSide
      side="bottom"
      watch={scrollFadeWatch}
    >
      {commandList}
    </ScrollFade>
  );
}

function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className={cn(
        "py-6 text-center popup-text-xs-plus leading-normal tracking-tight text-[color:color-mix(in_oklab,var(--foreground)_60%,transparent)]",
        className,
      )}
      {...props}
    />
  );
}

function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        "overflow-hidden p-1.5 text-[color:var(--foreground)] **:[[cmdk-group-heading]]:px-2.5 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:font-medium **:[[cmdk-group-heading]]:text-[color:color-mix(in_oklab,var(--foreground)_60%,transparent)]",
        className,
      )}
      {...props}
    />
  );
}

function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      data-slot="command-separator"
      className={cn("floating-popup-separator -mx-1 my-1 h-px", className)}
      {...props}
    />
  );
}

function CommandItem({
  active = false,
  className,
  children,
  tintIconsOnSelect = true,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item> & {
  active?: boolean;
  tintIconsOnSelect?: boolean;
}) {
  return (
    <CommandPrimitive.Item
      data-active={active ? "true" : "false"}
      data-slot="command-item"
      className={cn(
        "group/command-item relative flex h-(--command-item-block-size) cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 popup-text-xs-plus leading-normal tracking-tight font-medium outline-hidden select-none in-data-[slot=dialog-content]:rounded-md data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-selected:bg-[color:color-mix(in_oklab,var(--foreground)_4%,transparent)] data-selected:text-[color:var(--foreground)] data-[active=true]:bg-[color:color-mix(in_oklab,var(--foreground)_5%,transparent)] data-[active=true]:text-[color:var(--foreground)] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-(--command-icon-size)",
        tintIconsOnSelect
          ? "data-selected:*:[svg]:text-[color:var(--foreground)] data-[active=true]:*:[svg]:text-[color:var(--foreground)]"
          : null,
        className,
      )}
      {...props}
    >
      {children}
      <CheckIcon className="ml-auto opacity-0 group-has-data-[slot=command-shortcut]/command-item:hidden group-has-data-[slot=command-trailing-action]/command-item:hidden group-data-[checked=true]/command-item:opacity-100" />
    </CommandPrimitive.Item>
  );
}

function CommandShortcut({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="command-shortcut"
      className={cn(
        "ml-auto text-[0.625rem] tracking-widest text-[color:color-mix(in_oklab,var(--foreground)_60%,transparent)] group-data-selected/command-item:text-[color:color-mix(in_oklab,var(--foreground)_95%,transparent)] group-data-[active=true]/command-item:text-[color:var(--foreground)]",
        className,
      )}
      {...props}
    />
  );
}

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandTextInput,
  CommandList,
  CommandWindowFrame,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
};


=== PATH: toolcraft-main\examples\neon-iceberg\src\toolcraft\ui\components\primitives\slider\slider-reset.ts ===
"use client";

import * as React from "react";
import type { Slider as SliderPrimitive } from "@base-ui/react/slider";

import {
  normalizeSliderValueShape,
  snapSliderValue,
  valuesMatch,
  type SliderRuntimeValue,
  type SliderValue,
} from "./slider-value";

export type SliderThumbDoubleClickHandler = (
  event: React.MouseEvent<HTMLDivElement> | React.PointerEvent<HTMLDivElement>,
  index: number,
) => void;

type UseSliderThumbResetOptions<Value extends number | readonly number[]> = {
  defaultValue?: Value;
  disabled?: boolean;
  handleValueChange: SliderPrimitive.Root.Props<Value>["onValueChange"];
  handleValueCommitted: (
    value: SliderValue<Value>,
    eventDetails: SliderPrimitive.Root.CommitEventDetails,
  ) => void;
  isDiscrete: boolean;
  max: number;
  min: number;
  resetValue?: Value;
  snapValues?: readonly number[];
  step: number;
  value?: Value;
  values: readonly number[];
};

function createSliderResetChangeEventDetails(
  event: React.MouseEvent<HTMLDivElement> | React.PointerEvent<HTMLDivElement>,
  activeThumbIndex: number,
): SliderPrimitive.Root.ChangeEventDetails {
  return {
    activeThumbIndex,
    allowPropagation: () => undefined,
    cancel: () => undefined,
    event: event.nativeEvent,
    isCanceled: false,
    isPropagationAllowed: false,
    reason: "none",
    trigger: event.currentTarget,
  };
}

function createSliderResetCommitEventDetails(
  event: React.MouseEvent<HTMLDivElement> | React.PointerEvent<HTMLDivElement>,
): SliderPrimitive.Root.CommitEventDetails {
  return {
    event: event.nativeEvent,
    reason: "none",
  };
}

function getThumbResetValue<Value extends number | readonly number[]>(
  currentValue: Value,
  resetValue: Value,
  index: number,
): Value {
  if (!Array.isArray(currentValue) || !Array.isArray(resetValue)) {
    return resetValue;
  }

  const nextValue = [...currentValue];
  const nextThumbValue = resetValue[index] ?? currentValue[index];
  if (nextThumbValue === undefined) {
    return currentValue;
  }

  nextValue[index] = nextThumbValue;

  return nextValue as unknown as Value;
}

export function useSliderThumbReset<Value extends number | readonly number[]>({
  defaultValue,
  disabled,
  handleValueChange,
  handleValueCommitted,
  isDiscrete,
  max,
  min,
  resetValue,
  snapValues,
  step,
  value,
  values,
}: UseSliderThumbResetOptions<Value>): SliderThumbDoubleClickHandler {
  const initialResetValueRef = React.useRef<Value | undefined>(resetValue ?? defaultValue ?? value);

  return React.useCallback(
    (event, index) => {
      if (disabled) {
        return;
      }

      const resetTarget = resetValue ?? defaultValue ?? initialResetValueRef.current;
      if (resetTarget === undefined) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      const normalizedResetValue = normalizeSliderValueShape(
        resetTarget as SliderRuntimeValue,
        value,
        defaultValue,
        min,
      );
      const currentValue = normalizeSliderValueShape(values, value, defaultValue, min);
      const resetThumbValue = getThumbResetValue(currentValue, normalizedResetValue, index);
      const nextValue = isDiscrete
        ? snapSliderValue(resetThumbValue, min, max, step, snapValues)
        : resetThumbValue;

      if (valuesMatch(currentValue, nextValue)) {
        return;
      }

      handleValueChange?.(
        nextValue as SliderValue<Value>,
        createSliderResetChangeEventDetails(event, index),
      );
      handleValueCommitted(
        nextValue as SliderValue<Value>,
        createSliderResetCommitEventDetails(event),
      );
    },
    [
      defaultValue,
      disabled,
      handleValueChange,
      handleValueCommitted,
      isDiscrete,
      max,
      min,
      resetValue,
      snapValues,
      step,
      value,
      values,
    ],
  );
}


=== PATH: toolcraft-main\examples\vesta-split-flap\src\creative-apps-kit\ui\components\controls\text-input\text-input-control.tsx ===
"use client";

import * as React from "react";

import { ControlFieldLabel } from "../../control-layout";
import { Field, Input } from "../../primitives";
import {
  createControlHistoryGroupId,
  type ControlChangeMeta,
  type ControlValueChangeHandler,
} from "../control-types";

export type TextInputControlInput = {
  commitOnBlur?: boolean;
  defaultValue?: string;
  name: string;
  onValueChange?: ControlValueChangeHandler<string>;
  value: string;
};

type TextInputControlSingleProps = TextInputControlInput & {
  inputs?: never;
  inputsPerRow?: never;
};

type TextInputControlGroupProps = {
  inputs: readonly TextInputControlInput[];
  inputsPerRow?: number;
};

export type TextInputControlProps =
  | TextInputControlSingleProps
  | TextInputControlGroupProps;

function isTextInputControlGroupProps(
  props: TextInputControlProps,
): props is TextInputControlGroupProps {
  return Array.isArray((props as TextInputControlGroupProps).inputs);
}

function getInputsPerRow(inputsPerRow: number | undefined): number {
  if (typeof inputsPerRow !== "number" || !Number.isFinite(inputsPerRow)) {
    return 1;
  }

  return Math.max(1, Math.floor(inputsPerRow));
}

function TextInputControlField({
  commitOnBlur = true,
  defaultValue,
  name,
  onValueChange,
  value,
}: TextInputControlInput): React.JSX.Element {
  const [currentValue, setCurrentValue] = React.useState(value);
  const valueRef = React.useRef(value);
  const defaultValueRef = React.useRef(defaultValue ?? value);
  const liveHistoryGroupRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    valueRef.current = value;
    setCurrentValue(value);
  }, [value]);

  React.useEffect(() => {
    defaultValueRef.current = defaultValue ?? value;
  }, [defaultValue, value]);

  function getLiveHistoryMeta(): ControlChangeMeta {
    liveHistoryGroupRef.current ??= createControlHistoryGroupId(`text:${name}`);

    return {
      history: "merge",
      historyGroup: liveHistoryGroupRef.current,
    };
  }

  function finishLiveHistoryGroup(): void {
    liveHistoryGroupRef.current = null;
  }

  function updateValue(nextValue: string): void {
    setCurrentValue(nextValue);

    if (!commitOnBlur) {
      onValueChange?.(nextValue, getLiveHistoryMeta());
    }
  }

  function commitValue(nextValue = currentValue): void {
    const committedValue =
      nextValue.trim() === "" ? defaultValueRef.current : nextValue;

    setCurrentValue(committedValue);

    if (committedValue !== valueRef.current) {
      onValueChange?.(committedValue);
    }
  }

  return (
    <Field className="min-w-0 gap-2">
      <ControlFieldLabel>{name}</ControlFieldLabel>
      <Input
        className="font-mono"
        onBlur={commitOnBlur ? () => commitValue() : finishLiveHistoryGroup}
        onChange={(event) => updateValue(event.target.value)}
        onKeyDown={
          commitOnBlur
            ? (event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitValue(event.currentTarget.value);
                  event.currentTarget.blur();
                }

                if (event.key === "Escape") {
                  event.preventDefault();
                  setCurrentValue(valueRef.current);
                  event.currentTarget.blur();
                }
              }
            : undefined
        }
        size="default"
        value={currentValue}
      />
    </Field>
  );
}

export function TextInputControl(
  props: TextInputControlProps,
): React.JSX.Element {
  if (isTextInputControlGroupProps(props)) {
    const inputsPerRow = getInputsPerRow(props.inputsPerRow);

    return (
      <div
        className="grid min-w-0 gap-2"
        data-slot="text-input-control-grid"
        style={{
          gridTemplateColumns: `repeat(${inputsPerRow}, minmax(0, 1fr))`,
        }}
      >
        {props.inputs.map((input, index) => (
          <TextInputControlField
            key={`${input.name}-${index}`}
            {...input}
          />
        ))}
      </div>
    );
  }

  return <TextInputControlField {...props} />;
}


=== PATH: toolcraft-main\examples\frozen\.agents\skills\brainstorming\SKILL.md ===
---
name: brainstorming
description: Use before creating Toolcraft app features, changing behavior, or assembling app specs.
---

# Toolcraft Brainstorming

Use this skill before changing a Toolcraft generated app spec, behavior, controls,
canvas output, panels, export behavior, renderer technique, timeline, layers, or
media flow.

## Process

1. Read the generated app `AGENTS.md` and relevant `docs/toolcraft/*` contract
   files first.
2. Identify the product goal, visible output, editable entities, required
   controls, export behavior, and verification tier.
3. Make a Control Section Inventory grouped by product entity or workflow stage,
   not by UI component type.
4. Decide whether layers, timeline, persistence, settings transfer, custom
   controls, or a custom renderer are actually required.
5. Record decisions in `docs/toolcraft/agent-worklog.md`.

## Toolcraft Rule

The local Toolcraft app contract is the source of truth. Do not ask the user to
confirm decisions already covered by the prompt, `AGENTS.md`, or local
Toolcraft docs. Continue when the product behavior is clear.


=== PATH: toolcraft-main\examples\frozen\e2e\browser-runtime-evidence.ts ===
import { test } from "@playwright/test";

import {
  TOOLCRAFT_BROWSER_RUNTIME_EVIDENCE_ATTACHMENT_NAME,
  TOOLCRAFT_BROWSER_RUNTIME_EVIDENCE_CONTENT_TYPE,
  serializeToolcraftBrowserRuntimeEvidence,
  type ToolcraftBrowserRuntimeEvidenceType,
} from "../src/app/test-evidence/browser-runtime-contract";

export async function attachToolcraftBrowserRuntimeEvidence({
  evidenceType,
  requirementId,
  target,
}: {
  evidenceType: ToolcraftBrowserRuntimeEvidenceType;
  requirementId: string;
  target?: string;
}): Promise<void> {
  await test.info().attach(TOOLCRAFT_BROWSER_RUNTIME_EVIDENCE_ATTACHMENT_NAME, {
    body: serializeToolcraftBrowserRuntimeEvidence({
      evidenceType,
      requirementId,
      target,
    }),
    contentType: TOOLCRAFT_BROWSER_RUNTIME_EVIDENCE_CONTENT_TYPE,
  });
}


=== PATH: toolcraft-main\starter\src\toolcraft\runtime\react\canvas\runtime-scene-export.ts ===
import type { ReadonlyToolcraftState } from "../../state/readonly-state";
import type { ToolcraftExportFrame } from "../../export/export-frame";
import type { ToolcraftRuntimeSceneVisibility } from "../../scene";
import type { ToolcraftImageAsset } from "../../state/types";
import type { ToolcraftModelRenderHost } from "../model-rendering/model-render-binding";
import { renderToolcraftModelsInWorldContext } from "../model-rendering/model-export-world-context";
import { getVisibleCanvasImageAssets } from "./canvas-default-media-layer";
import { normalizeCanvasMediaRotation } from "./canvas-media-transform";

export type ToolcraftRuntimeSceneExportResult = Readonly<{
  imageCount: number;
  modelCount: number;
}>;

export type ToolcraftCanvasImageLoader = (
  asset: ToolcraftImageAsset,
) => Promise<CanvasImageSource>;

function drawImageAsset(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  asset: ToolcraftImageAsset,
): void {
  const rotation = normalizeCanvasMediaRotation(asset.transform?.rotationDeg);
  const sourceAspect = asset.sourceSize.width / asset.sourceSize.height;
  const sceneAspect = asset.size.width / asset.size.height;
  const sourceWidth = sourceAspect > sceneAspect
    ? asset.sourceSize.height * sceneAspect
    : asset.sourceSize.width;
  const sourceHeight = sourceAspect > sceneAspect
    ? asset.sourceSize.height
    : asset.sourceSize.width / sceneAspect;
  const sourceX = (asset.sourceSize.width - sourceWidth) / 2;
  const sourceY = (asset.sourceSize.height - sourceHeight) / 2;

  context.save();
  context.translate(asset.position.x, asset.position.y);
  context.rotate((rotation * Math.PI) / 180);
  context.scale(
    asset.transform?.flipHorizontal ? -1 : 1,
    asset.transform?.flipVertical ? -1 : 1,
  );
  context.drawImage(
    source,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    -asset.size.width / 2,
    -asset.size.height / 2,
    asset.size.width,
    asset.size.height,
  );
  context.restore();
}

export async function renderToolcraftRuntimeSceneToCanvas({
  canvas,
  host,
  loadImage,
  signal,
  state,
  visibility,
  outputFrame,
}: Readonly<{
  canvas: HTMLCanvasElement;
  host: ToolcraftModelRenderHost | null;
  loadImage: ToolcraftCanvasImageLoader;
  signal: AbortSignal;
  state: ReadonlyToolcraftState;
  visibility: ToolcraftRuntimeSceneVisibility;
  outputFrame: ToolcraftExportFrame;
}>): Promise<ToolcraftRuntimeSceneExportResult> {
  signal.throwIfAborted();
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Toolcraft scene export requires a 2D target canvas.");
  }

  const modelCount = host
    ? await renderToolcraftModelsInWorldContext({
        canvas,
        context,
        exportFrame: outputFrame,
        host,
        signal,
        state,
        suppressedTargets: visibility.suppressedModelTargets,
      })
    : 0;
  signal.throwIfAborted();
  const images = visibility.renderDefaultImages
    ? getVisibleCanvasImageAssets(state)
    : [];
  for (const asset of images) {
    signal.throwIfAborted();
    const source = await loadImage(asset);
    signal.throwIfAborted();
    drawImageAsset(context, source, asset);
  }

  return { imageCount: images.length, modelCount };
}


=== PATH: toolcraft-main\examples\work-with-masks\src\toolcraft\runtime\react\timeline\timeline-easing-popover-content.tsx ===
'use client';

import * as React from 'react';
import { useEffect, useState } from 'react';
import { ScrollFade } from '@/toolcraft/ui';

import type { ToolcraftTimelineKeyframeEasing } from '../../state/types';
import {
  findTimelineEasingPresetName,
  getEasingInputValue,
  parseToolcraftTimelineKeyframeEasing,
  timelineEasingPresetCategories,
  timelineEasingPresets,
} from './timeline-easing-model';
import { TimelineEasingEditor } from './timeline-easing-editor';
import { TimelineEasingPresetIcon, TimelineEasingStepPresetIcon } from './timeline-easing-icons';
import { useTimelineEasingPopoverWidth } from './timeline-easing-popover-layout';

function cn(...classNames: Array<string | false | null | undefined>): string {
  return classNames.filter(Boolean).join(' ');
}

const selectedItemSurfaceClassName = 'bg-[color:color-mix(in_oklab,var(--link)_12%,transparent)]';
const selectedItemBorderClassName =
  'border-[color:color-mix(in_oklab,var(--border)_10%,transparent)]';

const timelineEasingPresetButtonBaseClassName =
  'inline-flex items-center gap-2 rounded-lg border p-1 text-left font-mono text-[11px] leading-[14px] transition-[background-color,border-color,color,transform] duration-150 ease-out hover:bg-[color:color-mix(in_oklab,var(--foreground)_6%,transparent)] hover:border-[color:color-mix(in_oklab,var(--border)_14%,transparent)] active:scale-[0.985]';

function getTimelineEasingPresetButtonClassName(isActive: boolean): string {
  return cn(
    timelineEasingPresetButtonBaseClassName,
    isActive && selectedItemBorderClassName,
    isActive && selectedItemSurfaceClassName,
    isActive
      ? 'text-[color:var(--foreground)]'
      : 'border-[color:color-mix(in_oklab,var(--border)_8%,transparent)] text-[color:var(--muted-foreground)]',
  );
}
export function TimelineEasingPopoverContent({
  easing,
  onChange,
}: {
  easing: ToolcraftTimelineKeyframeEasing;
  onChange: (easing: ToolcraftTimelineKeyframeEasing) => void;
}): React.JSX.Element {
  const [inputValue, setInputValue] = useState(getEasingInputValue(easing));
  const [inputError, setInputError] = useState<string | null>(null);
  const [inputEditing, setInputEditing] = useState(false);
  const activePresetName = findTimelineEasingPresetName(easing);
  const committedInputValue = getEasingInputValue(easing);
  const isStep = easing.type === 'step';
  const popoverWidth = useTimelineEasingPopoverWidth();

  useEffect(() => {
    if (inputEditing) {
      return;
    }

    setInputValue(committedInputValue);
    setInputError(null);
  }, [committedInputValue, inputEditing]);

  const commitInputValue = (
    value = inputValue,
    { revertOnInvalid = false }: { revertOnInvalid?: boolean } = {},
  ): void => {
    const nextEasing = parseToolcraftTimelineKeyframeEasing(value, easing);

    if (!nextEasing) {
      if (revertOnInvalid) {
        setInputValue(committedInputValue);
        setInputError(null);
        return;
      }

      setInputError('Use cubic-bezier(x1, y1, x2, y2) or step.');
      return;
    }

    setInputError(null);
    setInputValue(getEasingInputValue(nextEasing));

    if (getEasingInputValue(nextEasing) === committedInputValue) {
      return;
    }

    onChange(nextEasing);
  };

  return (
    <div className="flex flex-row items-stretch" style={{ width: popoverWidth }}>
      <TimelineEasingEditor easing={easing} onChange={onChange} />
      <span
        aria-hidden="true"
        className="w-px shrink-0 self-stretch bg-[color:color-mix(in_oklab,var(--border)_10%,transparent)]"
        data-slot="timeline-easing-divider"
      />
      <ScrollFade
        className="max-h-[240px] min-w-0 flex-1 py-3 pr-3 pl-3"
        containerClassName="min-w-0 flex-1"
        data-slot="timeline-easing-presets"
        height={36}
        preset="default"
        showOppositeSide
        side="bottom"
        visibilityMode="terminal"
      >
        <div className="flex flex-col gap-4">
          {timelineEasingPresetCategories.map(([category, categoryLabel]) => {
            const presets = timelineEasingPresets.filter(
              (preset) => preset.category === category,
            );
            const showStepPreset = category === 'basic';

            if (presets.length === 0 && !showStepPreset) {
              return null;
            }

            return (
              <div className="flex flex-col gap-1.5" key={category}>
                <span
                  className="text-[11px] leading-4 opacity-60"
                  data-slot="timeline-easing-section-label"
                >
                  {categoryLabel}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {showStepPreset ? (
                    <button
                      className={getTimelineEasingPresetButtonClassName(isStep)}
                      onClick={() => onChange({ type: 'step' })}
                      type="button"
                    >
                      <TimelineEasingStepPresetIcon />
                      <span>Step Hold</span>
                    </button>
                  ) : null}
                  {presets.map((preset) => {
                    const isActive = activePresetName === preset.name;

                    return (
                      <button
                        className={getTimelineEasingPresetButtonClassName(isActive)}
                        key={preset.name}
                        onClick={() =>
                          onChange({
                            controlPoints: [...preset.controlPoints],
                            type: 'bezier',
                          })
                        }
                        type="button"
                      >
                        <TimelineEasingPresetIcon controlPoints={preset.controlPoints} />
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span
                className="text-[11px] leading-4 opacity-60"
                data-slot="timeline-easing-section-label"
              >
                Curve Values
              </span>
            </div>
            <input
              className="h-8 cursor-text rounded-lg border border-[color:color-mix(in_oklab,var(--border)_10%,transparent)] bg-[color:color-mix(in_oklab,var(--background)_20%,transparent)] px-2.5 font-mono text-[12px] text-[color:var(--foreground)] transition-[background-color,border-color] duration-150 ease-out outline-none placeholder:text-[color:var(--muted-foreground)] in-data-[focus-visible-mode=keyboard]:focus-visible:border-[color:color-mix(in_oklab,var(--border)_22%,transparent)] in-data-[focus-visible-mode=keyboard]:focus-visible:bg-[color:color-mix(in_oklab,var(--foreground)_4%,transparent)]"
              onBlur={(event) => {
                commitInputValue(event.currentTarget.value, { revertOnInvalid: true });
                setInputEditing(false);
              }}
              onChange={(event) => {
                setInputValue(event.currentTarget.value);
                if (inputError) {
                  setInputError(null);
                }
              }}
              onFocus={(event) => {
                setInputEditing(true);
                event.currentTarget.select();
              }}
              onKeyDown={(event) => {
                if (
                  event.key === 'Backspace' ||
                  event.key === 'Delete' ||
                  event.key === 'ArrowLeft' ||
                  event.key === 'ArrowRight' ||
                  event.key === 'ArrowUp' ||
                  event.key === 'ArrowDown'
                ) {
                  event.stopPropagation();
                }

                if (event.key === 'Enter') {
                  event.preventDefault();
                  event.stopPropagation();
                  commitInputValue(event.currentTarget.value);
                }
                if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setInputValue(committedInputValue);
                  setInputError(null);
                  event.currentTarget.blur();
                }
              }}
              placeholder="0.19, 1, 0.22, 1 or step"
              type="text"
              value={inputValue}
            />
            {inputError ? (
              <p className="font-mono text-[10px] leading-3 text-[color:var(--destructive)]">
                {inputError}
              </p>
            ) : null}
          </div>
        </div>
      </ScrollFade>
    </div>
  );
}


=== PATH: toolcraft-main\examples\frozen-matter\src\app\app-acceptance.canvas-handles.test.ts ===
import { describe, expect, it } from "vitest";

import {
  contractAcceptanceFixture,
  contractSchemaFixture,
  validateContractAcceptance,
} from "./app-acceptance.contract-fixtures";

describe("Toolcraft starter canvas handle acceptance coverage", () => {
  it("requires canvas handles to declare runtime, browser, and export-clean coverage", () => {
    expect(
      validateContractAcceptance({
        schema: contractSchemaFixture,
        acceptance: [
          ...contractAcceptanceFixture,
          {
            automated: true,
            automatedTestName: "gradient focus handle changes rendered output",
            browser: true,
            browserTestName: "browser: gradient focus handle drags on canvas",
            componentType: "canvas-handle",
            evidence: "product-output",
            expectedObservable: "Dragging the focus handle moves the gradient hotspot.",
            fixture: "radial gradient fixture",
            id: "shader.focus.handle",
            kind: "canvas-handle",
            userAction: "Drag the focus handle on the canvas.",
          },
        ],
      }),
    ).toEqual(
      expect.arrayContaining([
        "shader.focus.handle canvas handle is missing canvasHandle metadata.",
      ]),
    );
  });

  it("requires canvas handle write targets to exist in schema or editor commands", () => {
    expect(
      validateContractAcceptance({
        schema: contractSchemaFixture,
        acceptance: [
          ...contractAcceptanceFixture,
          {
            automated: true,
            automatedTestName: "gradient focus handle changes rendered output",
            browser: true,
            browserTestName: "browser: gradient focus handle drags on canvas",
            canvasHandle: {
              exportCleanTestName: "export excludes gradient focus handle",
              outputObservable: "The gradient hotspot moves after dragging the handle.",
              testId: "gradient-focus-handle",
              writesTarget: "missing.target",
            },
            componentType: "canvas-handle",
            evidence: "product-output",
            expectedObservable: "Dragging the focus handle moves the gradient hotspot.",
            fixture: "radial gradient fixture",
            id: "shader.focus.handle",
            kind: "canvas-handle",
            userAction: "Drag the focus handle on the canvas.",
          },
        ],
      }),
    ).toEqual(
      expect.arrayContaining([
        "shader.focus.handle canvas handle writesTarget missing.target does not match a schema target or supported editor command.",
      ]),
    );
  });
});


=== PATH: toolcraft-main\examples\neon-globe\e2e\browser-runtime-evidence.ts ===
import { test } from "@playwright/test";

import {
  TOOLCRAFT_BROWSER_RUNTIME_EVIDENCE_ATTACHMENT_NAME,
  TOOLCRAFT_BROWSER_RUNTIME_EVIDENCE_CONTENT_TYPE,
  serializeToolcraftBrowserRuntimeEvidence,
  type ToolcraftBrowserRuntimeEvidenceType,
} from "../src/app/test-evidence/browser-runtime-contract";

export async function attachToolcraftBrowserRuntimeEvidence({
  evidenceType,
  requirementId,
  target,
}: {
  evidenceType: ToolcraftBrowserRuntimeEvidenceType;
  requirementId: string;
  target?: string;
}): Promise<void> {
  await test.info().attach(TOOLCRAFT_BROWSER_RUNTIME_EVIDENCE_ATTACHMENT_NAME, {
    body: serializeToolcraftBrowserRuntimeEvidence({
      evidenceType,
      requirementId,
      target,
    }),
    contentType: TOOLCRAFT_BROWSER_RUNTIME_EVIDENCE_CONTENT_TYPE,
  });
}


=== PATH: hallmark-main\skills\hallmark\references\themes\atelier.md ===
---
name: Atelier
slug: atelier
genre: editorial
paper: light 94.5 76
display: roman-serif Sentient
accent: cool 248
posture: restrained
keywords: fashion, atelier, couture, fragrance, gallery, exhibition, museum, ceramics, furniture, homeware, architecture, design studio, lookbook, collection, craft, small-batch, made by hand, brand story, luxury, object, hotel, boutique hotel, hospitality, stay
material: limewash paper under a slow luminous air, deep umber ink, Sentient light over Hanken Grotesk, cotton card stock with fibre and pressed type, hairlines, matted prints in warm daylight, one cool slate signal
photo: warm con=-6 vib=-10
pictured: Gallery Hang, Diffusion hero
---

# Atelier

The register of a maker's catalogue held in still air: limewash paper with a slow, luminous haze moving behind it, deep umber ink, Sentient light in heads and statements, Hanken Grotesk for reading, hairlines, one slate signal nearly as dark as the ink. The things a house hands you (a sample strip, a card, a numbered print) are built on cotton stock, lit from the top left, with pressed type and fibre. Not a cream page with a thin luxury serif, not a product page with a blue button.

## Tokens

```css
:root {
  --color-paper: oklch(94.5% 0.010 76); --color-paper-2: oklch(91.8% 0.013 74); --color-paper-3: oklch(88% 0.015 72);
  --color-ink: oklch(19% 0.024 52); --color-ink-2: oklch(31% 0.018 54); --color-muted: oklch(47% 0.014 60);
  --color-rule: oklch(81% 0.011 70);
  --color-accent: oklch(41% 0.075 248); --color-accent-ink: oklch(96% 0.008 76); --color-focus: oklch(50% 0.095 248);
  --color-card: oklch(97.6% 0.007 82); --color-card-edge: oklch(86% 0.012 72); --color-pencil: oklch(52% 0.010 62);
  --card-lit: oklch(98.4% 0.006 84); --card-shade: oklch(96.4% 0.008 78); --lit: oklch(99.6% 0.004 85 / 0.9);
  --stain-1: oklch(70% 0.075 14); --stain-2: oklch(66% 0.055 132); --stain-3: oklch(60% 0.080 58); --stain-4: oklch(68% 0.045 206);
  --font-display: "Sentient", Georgia, serif; --font-body: "Hanken Grotesk", system-ui, sans-serif;
  --font-outlier: var(--font-body);
  --radius-card: 0; --radius-pill: 3px; --rule-hair: 1px; --rule-head: 1px;
  --shadow-card: 0 0 0 1px oklch(30% 0.03 55 / 0.05), 0.5px 1px 1px oklch(30% 0.03 55 / 0.08), 3px 8px 14px -6px oklch(30% 0.03 55 / 0.14), 14px 36px 64px -28px oklch(30% 0.03 55 / 0.3);
  --tracking-display: -0.018em; --tracking-statement: -0.022em; --display-weight: 300; --statement-weight: 300; --serif-small: 400;
}
```

## Type

- **Display and statement:** Sentient 300 for every head and for a sentence or a figure at `--text-display-s` or larger, line-height 1.02 to 1.1, sentence case, roman. One weight and one colour a head.
- **Small serif:** Sentient 400 for `h3`, a name on a card, a day, an entry numeral; never under 16px, never a paragraph.
- **Body:** Hanken Grotesk 400, line-height 1.6, `--color-ink-2`. Three weights a page: Sentient 300 and 400, Hanken 400.
- **Labels:** the wall label: Hanken 400 a step smaller, sentence case, untracked; the object in ink, the material or number in `--color-muted`. A numbered edition is pencilled: a blank rule for the hand, then the run, in `--color-pencil`.

## Surfaces

- The air: one fixed WebGL field behind the page, domain-warped noise drifting upward in cream and pale amber veils, mixed in linear light, rendered at half size; the pointer's recent path parts it and a chosen item tints it. It shows through the hero and one or two zones; paper sections cover it. A still frame of the same field is the fallback. Never a gradient blob, never a photograph.
- Texture is generated as feTurbulence data URIs: `--grain` (180px, 1.15) multiplied at 0.16 over the air, `--fibre` (220px, 0.85) on all card stock.
- Card stock: cotton in `--color-card`, 2px corners, `--shadow-card`, an inset lit edge top left, an inner hairline frame inset 14px in `--color-card-edge`; type on it is pressed (a 1px lit text shadow below).
- Sample strips: slim cotton blotters with a pointed tip, the item's stain wicking up from the tip, the name printed small and vertical. They fan from a rivet beside a head, hang from a rail as tabs (the chosen one let down on a thread), or tuck behind a card.
- Hairlines on rows; a table or list opens on an ink `--rule-head` rule. Photographs: still life and rooms in warm daylight, hung square with a wall label; the lead picture is a print on a thin cotton mat with a fine bevel and its edition pencilled beneath.

## Range

- **Statement:** one sentence of the prompt in Sentient 300 across nine or ten columns, the pencilled edition line and a wall-text paragraph opening on a slate drop cap.
- **The choice as strips:** the collection as blotters on a rail, each a real tab; the chosen one drops, its picture and wall label beside it.
- **Timetable:** days or hours as a ruled table under the ink rule, names in Sentient 400, a closed row muted, never struck through.
- **The booking as a card:** the form as a letterpress card on cotton: the house name pressed, a ringed day picker (a blind impression around the chosen day), engraved time chips, ruled lines to write on, strips tucked behind.

## Controls

- A hairline-outlined control in ink at 3px (hover fills ink, paper text) beside an underlined link with a slate underline. No colour-filled control.
- Choices on card stock are pressed in: inset shade top left, lit edge below; chosen takes a 1px ink ring. Fields on a card are a label over a ruled line.
- The slate stays under 4% of a screen: underlines, the drop cap, the focus ring.

## Motion

Fade-in after fonts; strips unfurl once on `--ease-out` over `--dur-long`; the air drifts, parts and tints, paused off screen. Reduced motion and no script: a still air, the first item chosen.

## Voice

Hand-set, object-precise: the object, the material, the number made, the days the door is open. No superlatives, never "shop now" or "discover".

## Do-nots

- Never a warm accent; the signal is cool slate under chroma 0.09.
- Never a bold or high-contrast head; Sentient light carries the voice.
- Never serif running text.
- Never a flat white card or a blurred glass panel; card stock has fibre, a lit edge and one light from the top left.
- Never two still lifes side by side at one size.

## Build hint

```html
<link href="https://api.fontshare.com/v2/css?f[]=sentient@300,400&display=swap" rel="stylesheet"><link href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400&display=swap" rel="stylesheet">
```

```css
body { color: var(--color-ink-2); line-height: 1.6; }
h1, h2 { font-weight: var(--display-weight); color: var(--color-ink); } h3 { font-weight: var(--serif-small); }
.ruled { border-top: var(--rule-head) solid var(--color-ink); } .ruled > * + * { border-top: var(--rule-hair) solid var(--color-rule); }
.dropcap::first-letter { float: left; font: var(--serif-small) 3.3em/0.8 var(--font-display); padding: 0.1em 0.1em 0 0; color: var(--color-accent); }
.btn { min-height: 52px; border: var(--rule-hair) solid var(--color-ink); border-radius: var(--radius-pill); padding: 0 var(--space-lg); color: var(--color-ink); background: transparent; transition: background-color var(--dur-short) var(--ease-out), color var(--dur-short) var(--ease-out); }
.btn:hover { background: var(--color-ink); color: var(--color-paper); }
.stock { border-radius: 2px; background: var(--fibre) 0 0 / 220px, linear-gradient(160deg, var(--card-lit), var(--color-card) 55%, var(--card-shade)); box-shadow: var(--shadow-card), inset 1px 1px 0 var(--lit); text-shadow: 0 1px 0 var(--lit); }
.stock::before { content: ""; position: absolute; inset: 0.875rem; border: var(--rule-hair) solid var(--color-card-edge); }
.air::after { content: ""; position: absolute; inset: 0; background-image: var(--grain); background-size: 180px; opacity: 0.16; mix-blend-mode: multiply; }
```


=== PATH: toolcraft-main\examples\frozen\src\app\acceptance\reference-runtime-timeline.ts ===
import type { ResolvedToolcraftAppSchema } from "@/toolcraft/runtime";

import {
  isValidTimelineLoopDurationSource,
} from "./timeline-loop";
import type {
  ToolcraftComponentAcceptance,
  ToolcraftReferenceCoverage,
  ToolcraftReferenceTimelineCoverage,
  ToolcraftTransferMode,
} from "./types";

const referenceTransportCoverage = new Set<ToolcraftReferenceCoverage>([
  "export-at-time",
  "pause-resume",
  "restart",
  "time-progress",
]);

const toolcraftReferenceTimelineCoverage = new Set<ToolcraftReferenceTimelineCoverage>([
  "duration",
  "export-at-time",
  "keyframes",
  "loop",
  "playback",
  "restart",
  "scrub",
  "time-progress",
]);

const customReferenceTimelineCoverage = new Set<ToolcraftReferenceTimelineCoverage>([
  "all-range",
  "export-range",
  "jump-to-trim-start",
  "range-playback",
  "state-jump",
  "trim-range",
]);

function getReferenceTimelineLoopDurationErrors({
  referenceTimelineMode,
  schema,
  transferMode,
}: {
  referenceTimelineMode: "toolcraft-keyframes" | "toolcraft-playback";
  schema: ResolvedToolcraftAppSchema;
  transferMode: Extract<ToolcraftTransferMode, { mode: "reference-runtime-clone" }>;
}): string[] {
  const errors: string[] = [];
  const referenceTimeline = transferMode.referenceTimeline;
  const timelineDefaultDurationSeconds = schema.panels.timeline?.defaultDurationSeconds;
  const loopDuration = referenceTimeline.loopDuration;

  if (!loopDuration) {
    errors.push(
      `referenceTimeline mode "${referenceTimelineMode}" must declare loopDuration with source, seconds, and evidence. Do not let runtime/template fallback duration such as 8s stand in for reference loop intent.`,
    );
    return errors;
  }

  if (!Number.isFinite(loopDuration.seconds) || loopDuration.seconds <= 0) {
    errors.push(
      `referenceTimeline.loopDuration.seconds must be a positive finite duration; received ${String(loopDuration.seconds)}.`,
    );
  }

  if (!isValidTimelineLoopDurationSource(loopDuration.source)) {
    errors.push(
      `referenceTimeline.loopDuration.source must be "reference", "user-request", or "product-derived"; received "${String(loopDuration.source)}". Runtime/template fallback is not a valid loop-duration source.`,
    );
  }

  if (!loopDuration.evidence.trim()) {
    errors.push(
      "referenceTimeline.loopDuration.evidence must explain where the reference loop duration came from, such as measured reference timing, an explicit user request, or a product-derived timing rule.",
    );
  }

  if (typeof timelineDefaultDurationSeconds !== "number") {
    errors.push(
      "Toolcraft reference playback/keyframe timelines must set panels.timeline.defaultDurationSeconds to referenceTimeline.loopDuration.seconds so the initial UI duration is not the runtime fallback.",
    );
  } else if (
    Number.isFinite(loopDuration.seconds) &&
    Math.abs(timelineDefaultDurationSeconds - loopDuration.seconds) > 0.001
  ) {
    errors.push(
      `panels.timeline.defaultDurationSeconds (${timelineDefaultDurationSeconds}) must match referenceTimeline.loopDuration.seconds (${loopDuration.seconds}).`,
    );
  }

  return errors;
}

function getReferenceTimelineAcceptanceCoverageErrors({
  acceptance,
  declaredReferenceTimelineCoverage,
  referenceTimelineMode,
}: {
  acceptance: readonly ToolcraftComponentAcceptance[];
  declaredReferenceTimelineCoverage: ReadonlySet<ToolcraftReferenceTimelineCoverage>;
  referenceTimelineMode: string;
}): string[] {
  const errors: string[] = [];

  for (const coverage of declaredReferenceTimelineCoverage) {
    if (
      customReferenceTimelineCoverage.has(coverage) &&
      referenceTimelineMode !== "custom-reference-timeline"
    ) {
      errors.push(
        `referenceTimeline mode "${referenceTimelineMode}" cannot preserve custom reference timeline behavior "${coverage}". Use mode "custom-reference-timeline" and browser-backed referenceTimelineCoverage instead.`,
      );
    }

    const entry = acceptance.find(
      (acceptanceEntry) => acceptanceEntry.referenceTimelineCoverage === coverage,
    );

    if (!entry) {
      errors.push(
        `referenceTimeline behaviorCoverage "${coverage}" is missing an acceptance entry with referenceTimelineCoverage "${coverage}".`,
      );
      continue;
    }

    if (entry.kind !== "runtime") {
      errors.push(
        `${entry.id} must be a runtime acceptance entry proving reference timeline behavior "${coverage}".`,
      );
    }

    if (!entry.automated || !entry.automatedTestName.trim()) {
      errors.push(
        `${entry.id} must have automated coverage proving reference timeline behavior "${coverage}".`,
      );
    }

    if (!entry.browser || !entry.browserTestName.trim()) {
      errors.push(
        `${entry.id} must have browser coverage proving reference timeline behavior "${coverage}".`,
      );
    }

    if (!entry.expectedObservable.trim()) {
      errors.push(
        `${entry.id} must describe the observable reference timeline behavior for "${coverage}".`,
      );
    }
  }

  return errors;
}

export function getReferenceTimelineErrors({
  acceptance,
  referenceTimelineCoverageFromInventory,
  schema,
  timelineMode,
  transferMode,
}: {
  acceptance: readonly ToolcraftComponentAcceptance[];
  referenceTimelineCoverageFromInventory: ReadonlySet<ToolcraftReferenceTimelineCoverage>;
  schema: ResolvedToolcraftAppSchema;
  timelineMode: "keyframes" | "playback" | null;
  transferMode: Extract<ToolcraftTransferMode, { mode: "reference-runtime-clone" }>;
}): string[] {
  const errors: string[] = [];
  const referenceTimeline = transferMode.referenceTimeline;

  if (!referenceTimeline) {
    errors.push(
      'reference-runtime-clone transferMode must declare referenceTimeline with mode "none", "toolcraft-playback", "toolcraft-keyframes", or "custom-reference-timeline".',
    );
    return errors;
  }

  const declaredReferenceCoverage = new Set(transferMode.behaviorCoverage);
  const declaredReferenceTimelineCoverage = new Set(referenceTimeline.behaviorCoverage);
  const declaredReferenceTransportCoverage = [...declaredReferenceCoverage].filter(
    (coverage) => referenceTransportCoverage.has(coverage),
  );
  const declaredToolcraftTimelineCoverage = [...declaredReferenceTimelineCoverage].filter(
    (coverage) => toolcraftReferenceTimelineCoverage.has(coverage),
  );

  for (const coverage of declaredReferenceTimelineCoverage) {
    if (!referenceTimelineCoverageFromInventory.has(coverage)) {
      errors.push(
        `referenceTimeline behaviorCoverage "${coverage}" must be represented in referenceFeatureInventory by an item whose acceptanceId points to that referenceTimelineCoverage.`,
      );
    }
  }

  if (referenceTimeline.mode === "none" && declaredReferenceTimelineCoverage.size > 0) {
    errors.push(
      'referenceTimeline mode "none" must not declare reference timeline behaviorCoverage.',
    );
  }

  if (
    referenceTimeline.mode === "none" &&
    declaredReferenceTransportCoverage.length > 0
  ) {
    errors.push(
      `reference-runtime-clone transport behaviorCoverage ${declaredReferenceTransportCoverage.map((coverage) => `"${coverage}"`).join(", ")} requires referenceTimeline mode "toolcraft-playback", "toolcraft-keyframes", or "custom-reference-timeline"; mode "none" is only for references with no user-facing transport behavior.`,
    );
  }

  if (
    (referenceTimeline.mode === "toolcraft-playback" ||
      referenceTimeline.mode === "toolcraft-keyframes") &&
    declaredReferenceTimelineCoverage.size === 0
  ) {
    errors.push(
      `referenceTimeline mode "${referenceTimeline.mode}" must list the concrete timeline transport behaviors in behaviorCoverage.`,
    );
  }

  if (referenceTimeline.mode === "toolcraft-playback" && timelineMode !== "playback") {
    errors.push(
      'referenceTimeline mode "toolcraft-playback" requires panels.timeline mode "playback".',
    );
  }

  if (referenceTimeline.mode === "toolcraft-keyframes" && timelineMode !== "keyframes") {
    errors.push(
      'referenceTimeline mode "toolcraft-keyframes" requires panels.timeline mode "keyframes".',
    );
  }

  if (
    referenceTimeline.mode === "toolcraft-playback" ||
    referenceTimeline.mode === "toolcraft-keyframes"
  ) {
    errors.push(
      ...getReferenceTimelineLoopDurationErrors({
        referenceTimelineMode: referenceTimeline.mode,
        schema,
        transferMode,
      }),
    );
  }

  if (
    referenceTimeline.mode === "toolcraft-playback" &&
    declaredReferenceTimelineCoverage.has("keyframes")
  ) {
    errors.push(
      'referenceTimeline behaviorCoverage "keyframes" requires referenceTimeline mode "toolcraft-keyframes".',
    );
  }

  if (
    referenceTimeline.mode === "toolcraft-keyframes" &&
    !declaredReferenceTimelineCoverage.has("keyframes")
  ) {
    errors.push(
      'referenceTimeline mode "toolcraft-keyframes" must include behaviorCoverage "keyframes".',
    );
  }

  if (
    (referenceTimeline.mode === "toolcraft-playback" ||
      referenceTimeline.mode === "toolcraft-keyframes") &&
    declaredToolcraftTimelineCoverage.length === 0
  ) {
    errors.push(
      `referenceTimeline mode "${referenceTimeline.mode}" must include at least one Toolcraft timeline behavior such as "playback", "restart", "scrub", "duration", "loop", "time-progress", "export-at-time", or "keyframes".`,
    );
  }

  if (
    referenceTimeline.mode === "custom-reference-timeline" &&
    declaredReferenceTimelineCoverage.size === 0
  ) {
    errors.push(
      'referenceTimeline mode "custom-reference-timeline" must list every reference timeline behavior in behaviorCoverage.',
    );
  }

  errors.push(
    ...getReferenceTimelineAcceptanceCoverageErrors({
      acceptance,
      declaredReferenceTimelineCoverage,
      referenceTimelineMode: referenceTimeline.mode,
    }),
  );

  return errors;
}


=== PATH: toolcraft-main\examples\studio-room\scripts\toolcraft-css-url-graph-evidence.test.mjs ===
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createToolcraftCssSourceRecord } from "./toolcraft-css-source-evidence.mjs";
import { createToolcraftLocalDependencyGraph } from "./toolcraft-local-dependency-graph.mjs";
import { collectToolcraftSourceInventory } from "./toolcraft-source-inventory.mjs";

async function createFixture(files) {
  const rootDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "toolcraft-css-url-graph-evidence-"),
  );
  for (const [repoPath, source] of Object.entries(files)) {
    const filePath = path.join(rootDir, repoPath);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, source);
  }
  const inventory = await collectToolcraftSourceInventory({
    includeResourceFiles: true,
    rootDir,
    sourceRoots: ["src"],
  });
  return { inventory, rootDir };
}

test("maps lexical CSS URL tokens to fail-closed graph evidence", async (context) => {
  const fixture = await createFixture({
    'src/assets/a" )b.png': "double",
    "src/assets/a' )b.png": "single",
    "src/assets/a)b.png": "unquoted",
    "src/assets/escaped-name.png": "escaped-name",
    "src/assets/fake.png": "fake",
    "src/assets/real.png": "real",
    "src/styles/escaped.module.css": String.raw`
      .escaped {
        background:
          url(  "../assets/a\" )b.png"  ),
          url( '../assets/a\' )b.png' ),
          url(../assets/a\)b.png),
          url("h\74 tp://example.com/remote.png");
      }
    `,
    "src/styles/lexical.module.css": String.raw`
      .lexical {
        content: "url(../assets/fake.png)";
        --comment: /* url("../assets/fake.png") */ none;
        --hash: #url("../assets/fake.png");
        --at: @url("../assets/fake.png");
        background:
          myurl("../assets/fake.png"),
          --url("../assets/fake.png"),
          _url("../assets/fake.png"),
          x-url("../assets/fake.png"),
          u\72l("../assets/escaped-name.png"),
          URL("../assets/real.png");
      }
    `,
    "src/styles/malformed.module.css": String.raw`
      .malformed {
        background:
          url("../assets/a\" )b.png"),
          url("../assets/a.png" junk);
      }
    `,
  });
  context.after(() => fs.rm(fixture.rootDir, { force: true, recursive: true }));

  const graph = await createToolcraftLocalDependencyGraph({
    entries: fixture.inventory.entries,
    rootDir: fixture.rootDir,
  });
  assert.deepEqual(graph.forward.get("src/styles/escaped.module.css"), [
    'src/assets/a" )b.png',
    "src/assets/a' )b.png",
  ]);
  assert.deepEqual(graph.forward.get("src/styles/lexical.module.css"), [
    "src/assets/escaped-name.png",
    "src/assets/real.png",
  ]);
  assert.deepEqual(graph.forward.get("src/styles/malformed.module.css"), []);

  const escapedRecord = graph.sourceRecords.get(
    "src/styles/escaped.module.css",
  );
  assert.deepEqual(escapedRecord.cssEvidence.urlFacts, [
    {
      column: 17,
      line: 4,
      local: true,
      quoted: true,
      rawValue: String.raw`"../assets/a\" )b.png"`,
      value: '../assets/a" )b.png',
    },
    {
      column: 16,
      line: 5,
      local: true,
      quoted: true,
      rawValue: String.raw`'../assets/a\' )b.png'`,
      value: "../assets/a' )b.png",
    },
    {
      column: 15,
      line: 6,
      local: true,
      quoted: false,
      rawValue: String.raw`../assets/a\)b.png`,
      value: "../assets/a)b.png",
    },
    {
      column: 15,
      line: 7,
      local: false,
      quoted: true,
      rawValue: String.raw`"h\74 tp://example.com/remote.png"`,
      value: "http://example.com/remote.png",
    },
  ]);
  const lexicalRecord = graph.sourceRecords.get(
    "src/styles/lexical.module.css",
  );
  assert.deepEqual(lexicalRecord.cssEvidence.urlFacts, [
    {
      column: 17,
      line: 12,
      local: true,
      quoted: true,
      rawValue: '"../assets/escaped-name.png"',
      value: "../assets/escaped-name.png",
    },
    {
      column: 15,
      line: 13,
      local: true,
      quoted: true,
      rawValue: '"../assets/real.png"',
      value: "../assets/real.png",
    },
  ]);
  assert.deepEqual(
    graph.sourceRecords.get("src/styles/malformed.module.css").cssEvidence
      .urlFacts,
    [],
  );

  const unclosedRecord = createToolcraftCssSourceRecord({
    rawSource: '.unclosed { background: url("../assets/a.png); }\n',
    repoPath: "src/styles/unclosed.module.css",
  });
  assert.deepEqual(unclosedRecord.cssEvidence.urlFacts, []);
  assert.match(
    unclosedRecord.cssEvidence.reasons.at(-1),
    /CSS could not be parsed/u,
  );
});


=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\runtime\model-import\formats\gltf-model-format-adapter.ts ===
import { Logger, Verbosity, WebIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

import type { ToolcraftModelFormat } from "../../schema/types";
import type {
  ToolcraftModelDecodeContext,
  ToolcraftModelDecodeResult,
  ToolcraftModelFormatAdapter,
} from "../model-import-types";
import { canonicalizeGltfDocument } from "./gltf-document-canonicalizer";
import { validateGltfDecodedCounts } from "./gltf-decoded-count-validation";
import {
  gltfDecodeFailure,
  throwIfGltfDecodeAborted,
  ToolcraftGltfDecodeError,
} from "./gltf-decode-safety";
import { prepareGltfSourceDocument } from "./gltf-source-document";
import { snapshotGltfDecodeSource } from "./gltf-source-snapshot";
import {
  TOOLCRAFT_GLTF_ADAPTER_VERSION,
  TOOLCRAFT_GLTF_GEOMETRY_DECODER_VERSION,
} from "./production-model-format-manifest";
import dracoDecoderWasm from "./vendor/draco/draco_decoder_gltf.wasm.json";
import createDracoDecoderModule from "./vendor/draco/draco_wasm_wrapper.cjs";

export {
  TOOLCRAFT_GLTF_ADAPTER_VERSION,
  TOOLCRAFT_GLTF_GEOMETRY_DECODER_VERSION,
};

const SUPPORTED_EXTENSION_NAMES: ReadonlySet<string> = new Set(
  ALL_EXTENSIONS.map((extension) => extension.EXTENSION_NAME),
);

let configuredIo: Promise<WebIO> | undefined;

function decodeBase64DataUrl(dataUrl: string): Uint8Array<ArrayBuffer> {
  const marker = ";base64,";
  const markerIndex = dataUrl.indexOf(marker);
  if (!dataUrl.startsWith("data:") || markerIndex < 0) {
    return gltfDecodeFailure(
      "format",
      "bundled-draco-decoder-unavailable",
      "The bundled Draco decoder payload is invalid.",
    );
  }
  const encoded = dataUrl.slice(markerIndex + marker.length);
  let binary: string;
  try {
    binary = atob(encoded);
  } catch {
    return gltfDecodeFailure(
      "format",
      "bundled-draco-decoder-unavailable",
      "The bundled Draco decoder payload cannot be decoded.",
    );
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function createConfiguredIo(): Promise<WebIO> {
  const wasmBinary = decodeBase64DataUrl(dracoDecoderWasm.dataUrl);
  const [dracoDecoder] = await Promise.all([
    createDracoDecoderModule({ wasmBinary }),
    MeshoptDecoder.ready,
  ]);
  return new WebIO()
    .setLogger(new Logger(Verbosity.SILENT))
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      "draco3d.decoder": dracoDecoder,
      "meshopt.decoder": MeshoptDecoder,
    });
}

function getConfiguredIo(): Promise<WebIO> {
  configuredIo ??= createConfiguredIo().catch((error: unknown) => {
    configuredIo = undefined;
    throw error;
  });
  return configuredIo;
}

async function decodePreparedGltf(
  context: ToolcraftModelDecodeContext,
  format: Extract<ToolcraftModelFormat, "glb" | "gltf">,
  prepared: ReturnType<typeof prepareGltfSourceDocument>,
): Promise<ToolcraftModelDecodeResult> {
  throwIfGltfDecodeAborted(context.signal);
  const io = await getConfiguredIo();
  throwIfGltfDecodeAborted(context.signal);
  let document;
  try {
    document = await io.readJSON(prepared.jsonDocument);
  } catch (error) {
    throwIfGltfDecodeAborted(context.signal);
    if (error instanceof ToolcraftGltfDecodeError) throw error;
    return gltfDecodeFailure(
      "format",
      "gltf-decode-failed",
      "The glTF geometry could not be decoded from its bounded in-memory resources.",
    );
  }
  throwIfGltfDecodeAborted(context.signal);
  validateGltfDecodedCounts(
    document,
    prepared.decodedCountExpectations,
    context.signal,
  );
  return canonicalizeGltfDocument(document, {
    adapterVersion: TOOLCRAFT_GLTF_ADAPTER_VERSION,
    features: prepared.features,
    limits: context.limits,
    missingAppearanceBindings: prepared.missingAppearanceBindings,
    retainedWorkerBytes: prepared.retainedWorkerBytes,
    signal: context.signal,
    sourceFormat: format,
  });
}

function createGltfAdapter(
  format: Extract<ToolcraftModelFormat, "glb" | "gltf">,
): ToolcraftModelFormatAdapter {
  const decode = (
    context: ToolcraftModelDecodeContext,
  ): Promise<ToolcraftModelDecodeResult> => {
    try {
      const snapshot = snapshotGltfDecodeSource(context, format);
      const prepared = prepareGltfSourceDocument(
        snapshot,
        format,
        SUPPORTED_EXTENSION_NAMES,
        context.limits,
        context.signal,
      );
      return decodePreparedGltf(context, format, prepared);
    } catch (error) {
      return Promise.reject(error);
    }
  };
  return Object.freeze({
    adapterVersion: TOOLCRAFT_GLTF_ADAPTER_VERSION,
    decode,
    format,
    rootExtensions: Object.freeze([`.${format}`]),
    workerCapable: true,
  });
}

export const toolcraftGlbModelFormatAdapter = createGltfAdapter("glb");
export const toolcraftGltfModelFormatAdapter = createGltfAdapter("gltf");

export const TOOLCRAFT_GLTF_MODEL_FORMAT_ADAPTERS = Object.freeze([
  toolcraftGlbModelFormatAdapter,
  toolcraftGltfModelFormatAdapter,
]);


=== PATH: toolcraft-main\examples\suminagashi-studio\src\toolcraft\ui\components\controls\color\style-guide-color-picker-parts.tsx ===
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "../../primitives/input-group";
import { StaticSelect } from "../select";
import {
  getColorChannels,
  getEditableChannelHex,
  type ColorChannels,
  type ColorFormatMode,
  type ColorSurfaceModel,
} from "./style-guide-color-picker-channel-utils";
import { type HsvColor } from "../../../lib/style-guide-color-utils";
import { cn } from "../../../lib/utils";
import { type ColorSurfacePosition } from "./style-guide-color-picker-logic";

export { getColorChannels } from "./style-guide-color-picker-channel-utils";

const HUE_RAIL_BACKGROUND =
  "linear-gradient(90deg, #ff0000 0%, #ffff00 16.67%, #00ff00 33.33%, #00ffff 50%, #0000ff 66.67%, #ff00ff 83.33%, #ff0000 100%)";
const RGB_BLUE_RAIL_BACKGROUND = "linear-gradient(90deg, rgb(0 0 0), rgb(0 0 255))";

function clampSliderValue(value: number, max: number): number {
  return Math.min(max, Math.max(0, value));
}

function getSliderValueFromClientX(clientX: number, bounds: DOMRect, max: number): number {
  if (bounds.width === 0) return 0;

  return clampSliderValue(Math.round(((clientX - bounds.left) / bounds.width) * max), max);
}

type ColorSurfaceProps = {
  surfaceRef: RefObject<HTMLDivElement | null>;
  surfaceLabel: string;
  surfaceClassName?: string;
  disabled: boolean;
  hueColor: string;
  currentColorHex: string;
  colorModel: ColorSurfaceModel;
  optimisticColor: HsvColor;
  surfacePosition: ColorSurfacePosition | null;
  isSurfaceDragging: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onThumbPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
};

function getRgbCss([red, green, blue]: [number, number, number]): string {
  return `rgb(${red} ${green} ${blue})`;
}

export function getColorSurfaceThumbPosition({
  colorModel,
  currentColorHex,
  optimisticColor,
  surfacePosition,
}: {
  colorModel: ColorSurfaceModel;
  currentColorHex: string;
  optimisticColor: HsvColor;
  surfacePosition?: ColorSurfacePosition | null;
}): { left: string; top: string } {
  if (surfacePosition) {
    return {
      left: `${surfacePosition.x * 100}%`,
      top: `${surfacePosition.y * 100}%`,
    };
  }

  const channels = getColorChannels(currentColorHex);

  if (colorModel === "rgb") {
    const [red, green] = channels.rgb;

    return {
      left: `${(red / 255) * 100}%`,
      top: `${(1 - green / 255) * 100}%`,
    };
  }

  if (colorModel === "hsl") {
    const [, saturation, lightness] = channels.hsl;

    return {
      left: `${saturation}%`,
      top: `${100 - lightness}%`,
    };
  }

  return {
    left: `${optimisticColor.s * 100}%`,
    top: `${(1 - optimisticColor.v) * 100}%`,
  };
}

export function getColorSurfaceStyle({
  colorModel,
  currentColorHex,
  hue,
  hueColor,
}: {
  colorModel: ColorSurfaceModel;
  currentColorHex: string;
  hue?: number;
  hueColor: string;
}): CSSProperties {
  const channels = getColorChannels(currentColorHex);

  if (colorModel === "rgb") {
    const blue = channels.rgb[2];

    return {
      backgroundColor: getRgbCss([0, 0, blue]),
      backgroundImage: [
        "linear-gradient(to right, rgb(0 0 0), rgb(255 0 0))",
        "linear-gradient(to top, rgb(0 0 0), rgb(0 255 0))",
      ].join(", "),
      backgroundBlendMode: "screen",
    };
  }

  if (colorModel === "hsl") {
    const [fallbackHue] = channels.hsl;
    const resolvedHue = hue ?? fallbackHue;

    return {
      backgroundImage: [
        "linear-gradient(to bottom, #fff 0%, transparent 50%, #000 100%)",
        `linear-gradient(to right, hsl(${resolvedHue} 0% 50%), hsl(${resolvedHue} 100% 50%))`,
      ].join(", "),
    };
  }

  return {
    backgroundColor: hueColor,
  };
}

export function getColorSurfaceSliderConfig({
  colorModel,
  currentColorHex,
  hueLabel,
  optimisticColor,
}: {
  colorModel: ColorSurfaceModel;
  currentColorHex: string;
  hueLabel: string;
  optimisticColor: HsvColor;
}): {
  label: string;
  max: number;
  railBackground: string;
  value: number;
} {
  if (colorModel === "rgb") {
    const [, , blue] = getColorChannels(currentColorHex).rgb;

    return {
      label: "RGB blue channel",
      max: 255,
      railBackground: RGB_BLUE_RAIL_BACKGROUND,
      value: blue,
    };
  }

  return {
    label: hueLabel,
    max: 360,
    railBackground: HUE_RAIL_BACKGROUND,
    value: optimisticColor.h,
  };
}

export function ColorSurface({
  surfaceRef,
  surfaceLabel,
  surfaceClassName,
  disabled,
  hueColor,
  currentColorHex,
  colorModel,
  optimisticColor,
  surfacePosition,
  isSurfaceDragging,
  onPointerDown,
  onThumbPointerDown,
}: ColorSurfaceProps) {
  const thumbPosition = getColorSurfaceThumbPosition({
    colorModel,
    currentColorHex,
    optimisticColor,
    surfacePosition,
  });

  return (
    <div
      ref={surfaceRef}
      data-slot="style-guide-color-surface"
      data-color-model={colorModel}
      aria-label={surfaceLabel}
      className={cn(
        "group/surface relative aspect-square w-full shrink-0 touch-none rounded-t-[8px]",
        surfaceClassName,
        disabled && "cursor-not-allowed opacity-60",
      )}
      style={getColorSurfaceStyle({
        colorModel,
        currentColorHex,
        hue: optimisticColor.h,
        hueColor,
      })}
      onPointerDown={onPointerDown}
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-t-[8px]">
        {colorModel === "hsb" ? (
          <>
            <div className="absolute inset-0 bg-linear-to-r from-white to-transparent" />
            <div className="absolute inset-0 bg-linear-to-t from-black to-transparent" />
          </>
        ) : null}
        <div
          data-slot="style-guide-color-surface-divider"
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-px bg-[color:color-mix(in_oklab,var(--border)_6%,transparent)]"
        />
      </div>
      <div
        data-slot="style-guide-color-surface-thumb"
        aria-hidden
        className={cn(
          "absolute size-[14px] -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full border-2 border-foreground shadow-[0_1px_4px_rgba(0,0,0,0.35)] transition-transform duration-200 ease-out group-hover/surface:scale-[1.4286]",
          isSurfaceDragging && "scale-[1.4286]",
        )}
        style={{
          backgroundColor: currentColorHex,
          left: thumbPosition.left,
          top: thumbPosition.top,
        }}
        onPointerDown={onThumbPointerDown}
      />
    </div>
  );
}

type ColorModelSliderProps = {
  label: string;
  disabled: boolean;
  max: number;
  railBackground: string;
  value: number;
  onDragStateChange: (nextIsDragging: boolean) => void;
  onPreviewChange: (nextValue: number) => void;
  onCommit: (nextValue: number) => void;
};

export function ColorModelSlider({
  label,
  disabled,
  max,
  railBackground,
  value,
  onDragStateChange,
  onPreviewChange,
  onCommit,
}: ColorModelSliderProps) {
  const sliderRef = useRef<HTMLDivElement | null>(null);
  const dragBoundsRef = useRef<DOMRect | null>(null);
  const latestDragValueRef = useRef(value);
  const callbacksRef = useRef({ onCommit, onDragStateChange, onPreviewChange });
  const [isDragging, setIsDragging] = useState(false);
  const activeValue = isDragging ? latestDragValueRef.current : value;
  const valuePercent = max === 0 ? 0 : (clampSliderValue(activeValue, max) / max) * 100;

  useEffect(() => {
    callbacksRef.current = { onCommit, onDragStateChange, onPreviewChange };
  }, [onCommit, onDragStateChange, onPreviewChange]);

  useEffect(() => {
    if (!isDragging) {
      latestDragValueRef.current = value;
    }
  }, [isDragging, value]);

  const previewFromClientX = useCallback(
    (clientX: number) => {
      const bounds = dragBoundsRef.current;
      if (!bounds) return;

      const nextValue = getSliderValueFromClientX(clientX, bounds, max);
      latestDragValueRef.current = nextValue;
      callbacksRef.current.onPreviewChange(nextValue);
    },
    [max],
  );

  const finishDrag = useCallback((shouldCommit: boolean) => {
    const nextValue = latestDragValueRef.current;

    dragBoundsRef.current = null;
    setIsDragging(false);
    callbacksRef.current.onDragStateChange(false);

    if (shouldCommit) {
      callbacksRef.current.onCommit(nextValue);
    }
  }, []);

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (event: PointerEvent) => {
      event.preventDefault();
      previewFromClientX(event.clientX);
    };
    const handlePointerUp = (event: PointerEvent) => {
      event.preventDefault();
      previewFromClientX(event.clientX);
      finishDrag(true);
    };
    const handlePointerCancel = () => finishDrag(false);

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("blur", handlePointerCancel);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener("blur", handlePointerCancel);
    };
  }, [finishDrag, isDragging, previewFromClientX]);

  const beginDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (disabled) return;

      const bounds = sliderRef.current?.getBoundingClientRect();
      if (!bounds || bounds.width === 0) return;

      event.preventDefault();
      dragBoundsRef.current = bounds;
      setIsDragging(true);
      callbacksRef.current.onDragStateChange(true);
      previewFromClientX(event.clientX);
    },
    [disabled, previewFromClientX],
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (disabled) return;

      const step = event.shiftKey ? 10 : 1;
      let nextValue: number | null = null;

      if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
        nextValue = clampSliderValue(activeValue - step, max);
      } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
        nextValue = clampSliderValue(activeValue + step, max);
      } else if (event.key === "Home") {
        nextValue = 0;
      } else if (event.key === "End") {
        nextValue = max;
      }

      if (nextValue == null) return;

      event.preventDefault();
      latestDragValueRef.current = nextValue;
      callbacksRef.current.onPreviewChange(nextValue);
      callbacksRef.current.onCommit(nextValue);
    },
    [activeValue, disabled, max],
  );

  return (
    <div
      data-slot="style-guide-color-hue"
      className={cn(
        "relative w-full",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <div
        data-slot="style-guide-color-hue-rail"
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2"
        style={{ background: railBackground }}
      />
      <div
        aria-label={label}
        aria-valuemax={max}
        aria-valuemin={0}
        aria-valuenow={activeValue}
        className={cn(
          "relative h-[18px] w-full touch-none cursor-pointer select-none [--slider-active-color:var(--foreground)] [--slider-track-color:transparent]",
          disabled && "cursor-not-allowed",
        )}
        data-slot="slider"
        data-variant="continuous"
        onKeyDown={handleKeyDown}
        onPointerDown={beginDrag}
        ref={sliderRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
      >
        <div
          className="group/slider-control relative flex h-[18px] w-full touch-none items-center select-none"
          data-orientation="horizontal"
          data-slot="slider-control"
        >
          <div
            className="group/slider-track relative h-px w-full grow overflow-visible rounded-full bg-[color:var(--slider-track-color)] select-none"
            data-slot="slider-track"
          />
          <div
            className="group/slider-thumb absolute top-1/2 block size-[9px] -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full select-none before:absolute before:top-1/2 before:left-1/2 before:block before:size-[18px] before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
            data-dragging={isDragging ? "" : undefined}
            data-slot="slider-thumb"
            style={{ left: `${valuePercent}%` }}
          >
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-0 block rounded-full bg-[color:var(--slider-active-color)] transition-[scale,background-color] duration-200 ease-out motion-reduce:transition-none",
                disabled
                  ? null
                  : "group-hover/slider-thumb:scale-[1.4] group-data-[dragging]/slider-thumb:scale-[1.4]",
              )}
              data-slot="slider-dot"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

type ColorFooterProps = {
  resolvedHexInputId: string;
  hexInputLabel: string;
  disabled: boolean;
  draftHexValue: string;
  onHexFocus: () => void;
  onHexChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onHexBlur: () => void;
  onHexKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onColorValueFocus: () => void;
  onColorValueChange: (nextHex: string) => void;
  onColorValueBlur: () => void;
  mode: ColorFormatMode;
  onModeChange: (nextMode: ColorFormatMode) => void;
  showOpacity?: boolean;
};

const COLOR_FORMAT_MODES = [
  { label: "Hex", value: "hex" },
  { label: "RGB", value: "rgb" },
  { label: "HSL", value: "hsl" },
  { label: "HSB", value: "hsb" },
] as const satisfies ReadonlyArray<{ label: string; value: ColorFormatMode }>;

const colorFormatSelectWidth = `calc(${Math.max(
  ...COLOR_FORMAT_MODES.map((formatMode) => formatMode.label.length),
)}ch + 2rem)`;

const colorValueInputGroupClassName = "h-6 min-w-0 flex-1";

const colorValueInputClassName =
  "min-w-0 px-1 text-center text-xs font-mono";

const colorValueCellSeparatorClassName =
  "pointer-events-none absolute top-0 bottom-0 w-px bg-[color:color-mix(in_oklab,var(--border)_12%,transparent)]";

function toColorFormatMode(value: unknown): ColorFormatMode | null {
  const candidate =
    typeof value === "string"
      ? value
      : value && typeof value === "object" && "value" in value
        ? String(value.value)
        : null;

  return COLOR_FORMAT_MODES.some((formatMode) => formatMode.value === candidate)
    ? (candidate as ColorFormatMode)
    : null;
}

function ColorFormatSelect({
  disabled,
  mode,
  onModeChange,
}: {
  disabled: boolean;
  mode: ColorFormatMode;
  onModeChange: (nextMode: ColorFormatMode) => void;
}) {
  return (
    <div className="min-w-0 shrink-0" style={{ width: colorFormatSelectWidth }}>
      <StaticSelect
        disabled={disabled}
        options={COLOR_FORMAT_MODES}
        scrollFadeValue={false}
        size="sm"
        triggerClassName="text-[11px]"
        value={mode}
        onValueChange={(nextMode) => {
          const resolvedMode = toColorFormatMode(nextMode);

          if (resolvedMode) onModeChange(resolvedMode);
        }}
      />
    </div>
  );
}

function ColorValueCells({
  channels,
  disabled,
  mode,
  onColorValueBlur,
  onColorValueChange,
  onColorValueFocus,
  showOpacity,
}: {
  channels: ColorChannels;
  disabled: boolean;
  mode: ColorFormatMode;
  onColorValueBlur: () => void;
  onColorValueChange: (nextHex: string) => void;
  onColorValueFocus: () => void;
  showOpacity: boolean;
}) {
  if (mode === "css") {
    const [red, green, blue] = channels.rgb;

    return (
      <InputGroup
        data-slot="style-guide-color-value-cells"
        className={colorValueInputGroupClassName}
        size="sm"
      >
        <InputGroupInput
          aria-label="CSS color value"
          className="min-w-0 px-2 font-mono text-xs"
          disabled={disabled}
          readOnly
          value={`rgb(${red} ${green} ${blue})`}
        />
      </InputGroup>
    );
  }

  const colorValues =
    mode === "rgb"
      ? channels.rgb
      : mode === "hsl"
        ? channels.hsl
        : channels.hsb;
  const values = showOpacity ? [...colorValues, 100] : colorValues;

  return (
    <InputGroup
      data-slot="style-guide-color-value-cells"
      className={colorValueInputGroupClassName}
      size="sm"
    >
      <div className="relative flex h-full min-w-0 flex-1">
        {values.slice(1).map((_, index) => (
          <span
            aria-hidden
            className={colorValueCellSeparatorClassName}
            key={`${mode}-separator-${index}`}
            style={{ left: `${((index + 1) / values.length) * 100}%` }}
          />
        ))}
        {values.map((value, index) => {
          const isAlphaChannel = index === 3;

          return (
            <InputGroupInput
              aria-label={`${mode.toUpperCase()} channel ${index + 1}`}
              className={colorValueInputClassName}
              disabled={disabled}
              inputMode="numeric"
              key={`${mode}-${index}`}
              readOnly={isAlphaChannel}
              value={String(value)}
              onBlur={isAlphaChannel ? undefined : onColorValueBlur}
              onChange={(event) => {
                const nextHex = getEditableChannelHex({
                  channels,
                  channelIndex: index,
                  mode,
                  rawValue: event.target.value,
                });

                if (nextHex) onColorValueChange(nextHex);
              }}
              onFocus={
                isAlphaChannel
                  ? undefined
                  : () => {
                      onColorValueFocus();
                    }
              }
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === "Escape") {
                  event.currentTarget.blur();
                }
              }}
            />
          );
        })}
      </div>
      {showOpacity ? (
        <InputGroupAddon align="inline-end" className="pr-1.5 pl-0">
          <InputGroupText>%</InputGroupText>
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}

export function ColorFooter({
  resolvedHexInputId,
  hexInputLabel,
  disabled,
  draftHexValue,
  onHexFocus,
  onHexChange,
  onHexBlur,
  onHexKeyDown,
  onColorValueFocus,
  onColorValueChange,
  onColorValueBlur,
  mode,
  onModeChange,
  showOpacity = false,
}: ColorFooterProps) {
  const channels = useMemo(
    () => getColorChannels(draftHexValue),
    [draftHexValue],
  );

  return (
    <div
      data-slot="style-guide-color-footer"
      className="flex w-full shrink-0 items-center border-t border-[color:color-mix(in_oklab,var(--border)_6%,transparent)] px-2 py-3"
    >
      <div
        data-slot="style-guide-color-footer-row"
        className="flex w-full min-w-0 items-center gap-1.5"
      >
        <ColorFormatSelect
          disabled={disabled}
          mode={mode}
          onModeChange={onModeChange}
        />
        {mode === "hex" ? (
          <InputGroup className="h-6 min-w-0 flex-1" size="sm">
            <InputGroupInput
              id={resolvedHexInputId}
              type="text"
              inputMode="text"
              spellCheck={false}
              autoCapitalize="characters"
              autoCorrect="off"
              disabled={disabled}
              aria-label={hexInputLabel}
              className="min-w-0 font-mono text-xs"
              value={draftHexValue}
              onFocus={onHexFocus}
              onChange={onHexChange}
              onBlur={onHexBlur}
              onKeyDown={onHexKeyDown}
            />
          </InputGroup>
        ) : (
          <ColorValueCells
            channels={channels}
            disabled={disabled}
            mode={mode}
            onColorValueBlur={onColorValueBlur}
            onColorValueChange={onColorValueChange}
            onColorValueFocus={onColorValueFocus}
            showOpacity={showOpacity}
          />
        )}
      </div>
    </div>
  );
}


=== PATH: toolcraft-main\examples\work-with-masks\src\app\acceptance\motion-reference-study-behaviors.ts ===
import type {
  ToolcraftComponentAcceptance,
  ToolcraftMotionReferenceInput,
} from "./types";

type AcceptanceRowsById = ReadonlyMap<
  string,
  readonly ToolcraftComponentAcceptance[]
>;

function validateAcceptanceFields({
  acceptance,
  behaviorId,
}: {
  acceptance: ToolcraftComponentAcceptance;
  behaviorId: string;
}): string[] {
  const errors: string[] = [];
  if (!acceptance.automated || !acceptance.automatedTestName.trim()) {
    errors.push(
      `motion reference behavior "${behaviorId}" acceptance "${acceptance.id}" must have automated coverage.`,
    );
  }
  if (acceptance.browser === false) {
    errors.push(
      `motion reference behavior "${behaviorId}" acceptance "${acceptance.id}" must have browser coverage.`,
    );
  }
  if (!acceptance.expectedObservable.trim()) {
    errors.push(
      `motion reference behavior "${behaviorId}" acceptance "${acceptance.id}" must describe its observable result.`,
    );
  }
  return errors;
}

export function validateBehaviorCoverage(
  input: ToolcraftMotionReferenceInput,
  acceptanceRowsById: AcceptanceRowsById,
): string[] {
  const errors: string[] = [];
  const studiesById = new Map<
    string,
    ToolcraftMotionReferenceInput["studies"]
  >();
  const usedBehaviorIds = new Set<string>();

  for (const study of input.studies) {
    studiesById.set(study.studyId, [
      ...(studiesById.get(study.studyId) ?? []),
      study,
    ]);
    for (const phase of study.phases) {
      phase.behaviorIds.forEach((behaviorId) => usedBehaviorIds.add(behaviorId));
    }
    for (const event of study.events) {
      if (event.classification === "product-behavior") {
        event.behaviorIds.forEach((behaviorId) => usedBehaviorIds.add(behaviorId));
      }
    }
  }

  for (const behavior of input.behaviors) {
    if (!behavior.description.trim()) {
      errors.push(
        `motion reference behavior "${behavior.id}" must include a non-empty description.`,
      );
    }
    if (!behavior.implementationIntent.trim()) {
      errors.push(
        `motion reference behavior "${behavior.id}" must include a non-empty implementationIntent.`,
      );
    }
    if (!usedBehaviorIds.has(behavior.id)) {
      errors.push(
        `motion reference behavior "${behavior.id}" must be used by a phase or product event.`,
      );
    }

    const timingClaimStudies = new Map<string, Set<string>>();
    for (const timingClaim of behavior.timingClaims) {
      const studyIds = timingClaimStudies.get(timingClaim.claim) ?? new Set();
      if (studyIds.has(timingClaim.studyId)) {
        errors.push(
          `motion reference behavior "${behavior.id}" timing claim "${timingClaim.claim}" for study "${timingClaim.studyId}" is duplicated.`,
        );
      }
      studyIds.add(timingClaim.studyId);
      timingClaimStudies.set(timingClaim.claim, studyIds);

      const studies = studiesById.get(timingClaim.studyId) ?? [];
      if (studies.length === 0) {
        errors.push(
          `motion reference behavior "${behavior.id}" timing claim "${timingClaim.claim}" names missing study "${timingClaim.studyId}".`,
        );
      } else if (studies.length > 1) {
        errors.push(
          `motion reference behavior "${behavior.id}" timing claim "${timingClaim.claim}" studyId "${timingClaim.studyId}" resolves to ${studies.length} studies; expected exactly one.`,
        );
      } else {
        const [study] = studies;
        if (study.evidence.timingMode !== "seconds") {
          errors.push(
            `motion reference behavior "${behavior.id}" timing claim "${timingClaim.claim}" must name a seconds-timed study; "${timingClaim.studyId}" is ordinal.`,
          );
        }
      }
    }

    const acceptanceRows = acceptanceRowsById.get(behavior.acceptanceId) ?? [];
    if (acceptanceRows.length === 0) {
      errors.push(
        `motion reference behavior "${behavior.id}" points to missing acceptanceId "${behavior.acceptanceId}".`,
      );
      continue;
    }
    for (const acceptance of acceptanceRows) {
      errors.push(...validateAcceptanceFields({ acceptance, behaviorId: behavior.id }));
    }
    if (acceptanceRows.length > 1) {
      errors.push(
        `motion reference behavior "${behavior.id}" acceptanceId "${behavior.acceptanceId}" resolves to ${acceptanceRows.length} acceptance rows; expected exactly one.`,
      );
      continue;
    }
    const [acceptance] = acceptanceRows;

    const matchingReverseCoverage = (
      acceptance.motionReferenceCoverage ?? []
    ).filter(
      (coverage) =>
        coverage.referenceId === input.referenceId &&
        coverage.behaviorId === behavior.id,
    );
    if (matchingReverseCoverage.length !== 1) {
      errors.push(
        `motion reference behavior "${behavior.id}" acceptance "${acceptance.id}" must own exactly one reverse coverage pair; found ${matchingReverseCoverage.length}.`,
      );
    }

    let coverageOwnerCount = 0;
    for (const rows of acceptanceRowsById.values()) {
      for (const entry of rows) {
        const ownsCoverage = (entry.motionReferenceCoverage ?? []).some(
          (coverage) =>
            coverage.referenceId === input.referenceId &&
            coverage.behaviorId === behavior.id,
        );
        if (ownsCoverage) {
          coverageOwnerCount += 1;
        }
      }
    }
    if (coverageOwnerCount > 1) {
      errors.push(
        `motion reference behavior "${behavior.id}" coverage pair has ${coverageOwnerCount} acceptance owners; expected exactly one.`,
      );
    }
  }

  return errors;
}


=== PATH: toolcraft-main\examples\frozen-matter\docs\superpowers\plans\2026-07-16-true-pbr-ice.md ===
# True PBR Ice Implementation Plan

## Product decision

- Replace the current opacity-based ice approximation with Three.js physically based transmission.
- Keep the selected x2 preview backing and use a full-resolution transmission pre-pass.
- Reuse the existing optional grayscale scratch upload; no source texture is required for the default procedural material.
- Keep the current Ice Surface, Ice Geometry, Surface Relief, and Lighting control sections. No new control is needed because Transmission, IOR, Roughness, Shell thickness, HDR intensity, and HDR rotation already own the requested behavior.
- Keep the still-image export, no timeline, no layers, existing persistence, and settings transfer unchanged.

## Runtime and renderer mapping

1. In `src/app/frozen/frozen-material.ts`, map `ice.transmission` to `MeshPhysicalMaterial.transmission`, keep opacity at one, preserve physical reflections, enable volume thickness/attenuation, and remove the alpha-matcap fallback.
2. Keep the uploaded source mesh rendered beneath the masked ice shell so the transmission pass has real object detail to refract instead of sampling only the flat background.
3. In `src/app/frozen/frozen-scene.ts`, explicitly keep the Three.js transmission render target at full resolution and expose renderer status for focused diagnostics.
4. In `src/app/app-renderer-pipeline.ts`, `src/app/app-performance.ts`, and the fixture adapter, classify transmission as a schema-backed workload boundary because any non-zero physical transmission activates an additional full-resolution scene pass.
5. In product unit and browser tests, prove the material receives real transmission and that transmission plus HDR rotation change rendered pixels while x2 backing remains intact.
6. Record the material decision, evidence, verification, and maximum-fixture risk in `docs/toolcraft/agent-worklog.md`.

## Verification

Verification tier: Tier 3

Reason: a physical material feature changes the WebGL preview/export pass cost and visible output, but schema, media flow, timeline, layers, persistence, and runtime boundaries remain unchanged.

Run:

- `npm run typecheck`;
- focused material, renderer, schema, and performance Vitest cases;
- exact Chromium physical-ice and transmission acceptance;
- `npm run verify:quick`;
- protected kernel verification if its source receipt becomes stale;
- targeted preview/control-drag and image-export performance scenarios required by the impact inventory;
- direct Toolcraft integrity check;
- real local browser inspection at x2 backing.

Skip:

- full performance checkpoint because this is a later visual feature pass, not a request to optimize performance;
- unrelated media-format, timeline, layer, and video scenarios.


=== PATH: toolcraft-main\examples\editorial-pattern-studio\src\app\app-schema.test.ts ===
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { appPerformance } from "./app-performance";
import { appSchema } from "./app-schema";
import {
  editorialPatternDefaultValues,
  editorialPatternFirstLaunchDefaults,
} from "./editorial-pattern-defaults";
import {
  editorialTemplateOptions,
  editorialTemplates,
  getEditorialTemplate,
  resolveEditorialCopy,
} from "./editorial-templates";
import { createHarmoniousPalette } from "./palette-harmonies";
import {
  equationOptions,
  getEquationDisplayLines,
  sampleEquationPoints,
  type EquationParameters,
} from "./pattern-equations";
import { buildPatternSegments } from "./pattern-segmentation";

const appDir = fileURLToPath(new URL(".", import.meta.url));

function getControlByTarget(target: string) {
  return appSchema.panels.controls?.sections
    .flatMap((section) => Object.values(section.controls))
    .find((control) => control.target === target);
}

function pointCloudSignature(points: readonly (readonly [number, number])[]): string {
  const stride = Math.max(1, Math.floor(points.length / 31));
  return points
    .filter((_, index) => index % stride === 0)
    .slice(0, 31)
    .map(([x, y]) => `${x.toFixed(4)},${y.toFixed(4)}`)
    .join("|");
}

function countWrappedLines(value: string, maxCharacters: number): number {
  let count = 0;
  for (const explicitLine of value.replace(/\r/g, "").split("\n")) {
    const words = explicitLine.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      count += 1;
      continue;
    }
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length <= maxCharacters || !line) {
        line = candidate;
      } else {
        count += 1;
        line = word;
      }
    }
    count += 1;
  }
  return count;
}

function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map(
    (start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255,
  );
  const linear = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return (linear[0] ?? 0) * 0.2126 + (linear[1] ?? 0) * 0.7152 + (linear[2] ?? 0) * 0.0722;
}

function contrastRatio(a: string, b: string): number {
  const lighter = Math.max(relativeLuminance(a), relativeLuminance(b));
  const darker = Math.min(relativeLuminance(a), relativeLuminance(b));
  return (lighter + 0.05) / (darker + 0.05);
}

describe("Editorial Pattern Studio", () => {
  it("defines thirty structurally distinct editorial templates with unique copy", () => {
    expect(editorialTemplates).toHaveLength(30);
    expect(editorialTemplateOptions).toHaveLength(30);
    expect(new Set(editorialTemplates.map(({ id }) => id)).size).toBe(30);
    expect(new Set(editorialTemplates.map(({ label }) => label)).size).toBe(30);
    expect(
      editorialTemplates
        .map(({ annotations, text }) => annotations.length + text.length)
        .sort((a, b) => a - b),
    ).toEqual([
      6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14,
      15, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25,
    ]);
    expect(
      editorialTemplates
        .slice(10)
        .map(({ annotations, text }) => annotations.length + text.length),
    ).toEqual(Array.from({ length: 20 }, (_, index) => index + 6));
    const annotationCopy = editorialTemplates.flatMap(({ annotations }) =>
      annotations.map(({ content }) => content),
    );
    expect(new Set(annotationCopy).size).toBe(annotationCopy.length);

    for (const copyPart of ["marker", "eyebrow", "headline", "body", "footer"] as const) {
      expect(new Set(editorialTemplates.map(({ copy }) => copy[copyPart])).size).toBe(30);
    }
    expect(
      new Set(editorialTemplates.map(({ copy }) => JSON.stringify(copy))).size,
    ).toBe(30);

    expect(new Set(editorialTemplates.map(({ grid }) => grid.columns))).toEqual(
      new Set([6, 8, 10, 12, 16]),
    );

    for (const template of editorialTemplates) {
      expect([6, 8, 10, 12, 16]).toContain(template.grid.columns);
      expect(template.grid.rows).toBeGreaterThanOrEqual(16);
      expect(template.grid.rows).toBeLessThanOrEqual(28);
      expect(template.pattern.centerY).toBeGreaterThan(0.78);
      expect(template.pattern.centerY).toBeLessThanOrEqual(1.02);
      expect(template.pattern.centerX).toBeGreaterThanOrEqual(0.18);
      expect(template.pattern.centerX).toBeLessThanOrEqual(0.82);
      expect(template.pattern.radius).toBeGreaterThanOrEqual(0.3);
      expect(template.pattern.radius).toBeLessThanOrEqual(0.48);
      expect(new Set(template.text.map(({ source }) => source))).toEqual(
        new Set(["marker", "eyebrow", "headline", "body", "footer", "equation"]),
      );
      expect(template.text.some(({ fontSize }) => fontSize >= 0.065)).toBe(true);
      expect(
        template.text
          .filter(({ source }) => source === "headline" || source === "marker")
          .every(({ fontWeight }) => fontWeight >= 500 && fontWeight <= 650),
      ).toBe(true);

      for (const block of template.text) {
        expect(block.x).toBeGreaterThanOrEqual(-0.08);
        expect(block.x).toBeLessThanOrEqual(1.08);
        expect(block.y).toBeGreaterThanOrEqual(0.025);
        expect(block.y).toBeLessThanOrEqual(0.98);
        expect(block.maxWidth).toBeGreaterThan(0.08);
        expect(block.maxWidth).toBeLessThanOrEqual(0.95);
      }
    }
  });

  it("keeps every formula clear of structural rules at supported authored canvases", () => {
    const parameters: EquationParameters = {
      coupling: 48,
      phase: 18,
      resonance: 5,
      symmetry: 7,
      warp: 32,
    };
    const maxEquationLineCount = Math.max(
      ...equationOptions.map(({ value }) =>
        countWrappedLines(
          getEquationDisplayLines(value, parameters).join("\n"),
          48,
        ),
      ),
    );
    expect(maxEquationLineCount).toBe(4);

    const minimumClearance = 8;
    const authoredCanvases = [
      { height: 600, label: "original portrait", width: 480 },
      { height: 1080, label: "current 4:3 default", width: 1440 },
    ];

    for (const canvas of authoredCanvases) {
      const conflicts: string[] = [];

      for (const template of editorialTemplates) {
        const equation = template.text.find(({ source }) => source === "equation");
        expect(equation).toBeDefined();
        if (!equation) continue;

        const fontSize = canvas.width * equation.fontSize;
        const lineHeight = fontSize * equation.lineHeight;
        const baseline = canvas.height * equation.y;
        const equationAlign = "align" in equation ? equation.align : undefined;
        const formulaTop = baseline - fontSize * 1.2;
        const formulaBottom =
          baseline + (maxEquationLineCount - 1) * lineHeight + fontSize * 0.4;
        const formulaLeft =
          equationAlign === "right"
            ? canvas.width * (equation.x - equation.maxWidth)
            : equationAlign === "center"
              ? canvas.width * (equation.x - equation.maxWidth / 2)
              : canvas.width * equation.x;
        const formulaRight = formulaLeft + canvas.width * equation.maxWidth;

        for (const rule of template.rules) {
          const ruleLeft = canvas.width * Math.min(rule.x1, rule.x2);
          const ruleRight = canvas.width * Math.max(rule.x1, rule.x2);
          const ruleTop = canvas.height * Math.min(rule.y1, rule.y2);
          const ruleBottom = canvas.height * Math.max(rule.y1, rule.y2);
          let clearance = Number.POSITIVE_INFINITY;

          if (
            rule.y1 === rule.y2 &&
            ruleRight >= formulaLeft &&
            ruleLeft <= formulaRight
          ) {
            clearance =
              ruleTop < formulaTop
                ? formulaTop - ruleTop
                : ruleTop > formulaBottom
                  ? ruleTop - formulaBottom
                  : 0;
          } else if (
            rule.x1 === rule.x2 &&
            ruleBottom >= formulaTop &&
            ruleTop <= formulaBottom
          ) {
            clearance =
              ruleLeft < formulaLeft
                ? formulaLeft - ruleLeft
                : ruleLeft > formulaRight
                  ? ruleLeft - formulaRight
                  : 0;
          }

          if (clearance < minimumClearance) {
            conflicts.push(`${template.id}: ${clearance.toFixed(2)}px`);
          }
        }
      }

      expect(conflicts, canvas.label).toEqual([]);
    }
  });

  it("falls back safely and resolves template versus custom copy", () => {
    const first = editorialTemplates[0];
    expect(first).toBeDefined();
    expect(getEditorialTemplate("missing-template")).toEqual(first);

    const customCopy = {
      body: "Custom body",
      eyebrow: "Custom eyebrow",
      footer: "Custom footer",
      headline: "Custom headline",
    };
    expect(resolveEditorialCopy(first!, false, customCopy)).toEqual(first?.copy);
    expect(resolveEditorialCopy(first!, true, customCopy)).toEqual({
      ...customCopy,
      marker: first?.copy.marker,
    });
  });

  it("maps product controls to the custom poster renderer", () => {
    expect(appSchema.canvas).toMatchObject({
      enabled: true,
      size: { height: 1080, unit: "px", width: 1440 },
      sizing: { mode: "editable-output" },
      upload: false,
    });
    expect(appSchema.panels.controls?.sections[0]?.title).toBe("Setup");
    expect(appSchema.panels.controls?.sections.map((section) => section.title)).toEqual(
      expect.arrayContaining([
        "Setup",
        "Explore",
        "Editorial Template",
        "Field Equation",
        "Line Form",
        "Color Segments",
        "Line Palette",
        "Editorial Ink",
        "Background",
        "Image Export",
      ]),
    );
    expect(getControlByTarget("composition.shuffle")).toMatchObject({
      actions: [
        expect.objectContaining({
          label: "Shuffle all",
          value: "shuffle-composition",
        }),
      ],
      type: "actions",
    });
    expect(getControlByTarget("composition.preserveColors")).toMatchObject({
      defaultValue: true,
      label: "Preserve colors",
      type: "switch",
    });
    expect(getControlByTarget("pattern.position")).toMatchObject({
      defaultValue: { x: -0.18, y: -0.04 },
      type: "vector",
    });
    expect(getControlByTarget("pattern.preset")).toMatchObject({ type: "select" });
    expect(getControlByTarget("pattern.preset")?.options).toHaveLength(12);
    expect(getControlByTarget("pattern.symmetry")).toMatchObject({
      defaultValue: 15,
      type: "slider",
      variant: "discrete",
    });
    expect(getControlByTarget("pattern.resonance")).toMatchObject({
      defaultValue: 9,
      type: "slider",
      variant: "discrete",
    });
    expect(getControlByTarget("pattern.segmentSize")).toMatchObject({
      defaultValue: 0.5,
      max: 2.5,
      min: 0.35,
      type: "slider",
    });
    expect(getControlByTarget("pattern.paletteActions")).toMatchObject({
      actions: [expect.objectContaining({ label: "Shuffle", value: "shuffle-palette" })],
      type: "actions",
    });
    expect(getControlByTarget("pattern.segments")).toBeUndefined();
    expect(getControlByTarget("editorial.template")).toMatchObject({
      defaultValue: "negative-space",
      options: editorialTemplateOptions,
      type: "select",
    });
    expect(getControlByTarget("editorial.customCopy")).toMatchObject({
      defaultValue: false,
      type: "switch",
    });
    for (const target of [
      "editorial.eyebrow",
      "editorial.headline",
      "editorial.body",
      "editorial.footer",
    ]) {
      expect(getControlByTarget(target)?.visibleWhen).toEqual({
        target: "editorial.customCopy",
        equals: true,
      });
    }
    expect(getControlByTarget("editorial.layout")).toBeUndefined();
    expect(appSchema.panels.layers).toBeUndefined();
    expect(appSchema.panels.timeline).toBeUndefined();
    expect(appPerformance.usesCustomRenderer).toBe(true);
    expect(appPerformance.rendererStrategy).toBe("svg");
  });

  it("uses the imported settings for clean first launches and resets", () => {
    expect(appSchema.canvas.size).toEqual(editorialPatternFirstLaunchDefaults.canvas);

    const schemaDefaults = Object.fromEntries(
      Object.keys(editorialPatternDefaultValues).map((target) => [
        target,
        getControlByTarget(target)?.defaultValue,
      ]),
    );

    expect(schemaDefaults).toEqual(editorialPatternDefaultValues);
    expect(appSchema.persistence).toMatchObject({
      include: ["values", "canvas", "panels"],
      key: "toolcraft:editorial-pattern-studio:state:v3",
      storage: "localStorage",
      version: 3,
    });
  });

  it("keeps all equation systems closed and every shared variable expressive", () => {
    const parameters: EquationParameters = {
      coupling: 48,
      phase: 18,
      resonance: 5,
      symmetry: 7,
      warp: 32,
    };

    expect(equationOptions).toHaveLength(12);

    for (const { value } of equationOptions) {
      const points = sampleEquationPoints(value, parameters, 2400);
      const firstPoint = points[0];
      const lastPoint = points.at(-1);

      expect(firstPoint).toBeDefined();
      expect(lastPoint).toBeDefined();
      expect(points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
      expect(Math.abs((firstPoint?.[0] ?? 0) - (lastPoint?.[0] ?? 0))).toBeLessThan(0.001);
      expect(Math.abs((firstPoint?.[1] ?? 0) - (lastPoint?.[1] ?? 0))).toBeLessThan(0.001);
      expect(getEquationDisplayLines(value, parameters)[0]).toContain("x(t)=");
      expect(getEquationDisplayLines(value, parameters)[1]).toContain("y(t)=");
    }

    const baseline = pointCloudSignature(
      sampleEquationPoints("coupled-pendulum", parameters, 2400),
    );
    for (const [key, value] of [
      ["symmetry", 11],
      ["resonance", 9],
      ["coupling", 82],
      ["phase", 112],
      ["warp", 77],
    ] as const) {
      expect(
        pointCloudSignature(
          sampleEquationPoints(
            "coupled-pendulum",
            { ...parameters, [key]: value },
            2400,
          ),
        ),
        `${key} should materially change the sampled equation`,
      ).not.toBe(baseline);
    }

    const source = readFileSync(join(appDir, "editorial-pattern-renderer.tsx"), "utf8");
    expect(source).toContain('"Geist Variable", Geist');
    expect(source).not.toContain("Inter Variable");
    expect(editorialTemplates.some(({ text }) => text.some(({ fontSize }) => fontSize >= 0.2))).toBe(true);
  });

  it("builds deterministic short multicolor segments", () => {
    const points = sampleEquationPoints(
      "standing-wave",
      { coupling: 52, phase: 24, resonance: 6, symmetry: 8, warp: 41 },
      6400,
    );
    const defaults = {
      colorSpread: 88,
      randomSeed: 123456,
      randomness: 55,
      segmentSize: 0.5,
    };
    const segments = buildPatternSegments(points, defaults);
    const repeated = buildPatternSegments(points, defaults);
    const shortest = buildPatternSegments(points, { ...defaults, segmentSize: 0.35 });
    const uniform = buildPatternSegments(points, { ...defaults, randomness: 0 });
    const irregular = buildPatternSegments(points, { ...defaults, randomness: 100 });

    expect(segments).toEqual(repeated);
    expect(segments.length).toBeGreaterThan(180);
    expect(shortest.length).toBeGreaterThan(segments.length);
    expect(new Set(segments.map(({ colorIndex }) => colorIndex))).toEqual(new Set([0, 1, 2]));
    expect(new Set(uniform.map(({ points: itemPoints }) => itemPoints.length)).size).toBeLessThanOrEqual(3);
    expect(new Set(irregular.map(({ points: itemPoints }) => itemPoints.length)).size).toBeGreaterThan(5);
    expect(segments[0]?.points[0]).toEqual(points[0]);
    expect(segments.at(-1)?.points.at(-1)).toEqual(points.at(-1));

    const lowResolution = buildPatternSegments(
      sampleEquationPoints(
        "standing-wave",
        { coupling: 52, phase: 24, resonance: 6, symmetry: 8, warp: 41 },
        1200,
      ),
      defaults,
    );
    expect(lowResolution.map(({ colorIndex }) => colorIndex)).toEqual(
      segments.map(({ colorIndex }) => colorIndex),
    );
    expect(lowResolution).toHaveLength(segments.length);
  });

  it("generates deterministic contrast-aware harmony palettes", () => {
    const current = ["#171717", "#FF4F8A", "#4A6CFF"] as const;
    const lightPalette = createHarmoniousPalette(current, "#F3F0E8");
    const repeated = createHarmoniousPalette(current, "#F3F0E8");
    const next = createHarmoniousPalette(lightPalette, "#F3F0E8");
    const darkPalette = createHarmoniousPalette(current, "#10131A");

    expect(lightPalette).toEqual(repeated);
    expect(next).not.toEqual(lightPalette);
    for (const color of [...lightPalette, ...darkPalette]) {
      expect(color).toMatch(/^#[0-9A-F]{6}$/);
    }
    for (const color of lightPalette) {
      expect(contrastRatio(color, "#F3F0E8")).toBeGreaterThan(2.5);
    }
    for (const color of darkPalette) {
      expect(contrastRatio(color, "#10131A")).toBeGreaterThan(2.5);
    }
  });

  it("exports the poster through the standard image helper", () => {
    const source = readFileSync(join(appDir, "editorial-pattern-renderer.tsx"), "utf8");
    expect(source).toContain("createToolcraftPngExportCanvas");
    expect(source).toContain("shouldIncludeToolcraftPreviewBackground");
    expect(source).toContain('state.values["export.image.resolution"]');
    expect(source).toContain('state.values["export.image.format"]');
    expect(getControlByTarget("export.image.resolution")?.options?.map(({ value }) => value)).toEqual([
      "2k",
      "4k",
      "8k",
    ]);
  });

  it("declares persistent product working state", () => {
    expect(appSchema.persistence).toEqual({
      include: ["values", "canvas", "panels"],
      key: "toolcraft:editorial-pattern-studio:state:v3",
      storage: "localStorage",
      version: 3,
    });
  });
});


=== PATH: toolcraft-main\examples\work-with-masks\src\app\acceptance\control-selector-domain-validation.ts ===
import type {
  ResolvedToolcraftControlSchema,
  ToolcraftControlPredicateSchema,
} from "@/toolcraft/runtime";

import { getToolcraftApplicabilitySelectorDiagnostic } from "./control-applicability";

export function getToolcraftPredicateSelectorDomainErrors(
  controlsByTarget: ReadonlyMap<string, ResolvedToolcraftControlSchema>,
  predicatesBySelector: ReadonlyMap<
    string,
    readonly ToolcraftControlPredicateSchema[]
  >,
): string[] {
  const errors: string[] = [];

  for (const [target, predicates] of predicatesBySelector) {
    const diagnostic = getToolcraftApplicabilitySelectorDiagnostic(
      target,
      controlsByTarget.get(target),
      predicates,
    );
    if (diagnostic.status !== "supported") {
      errors.push(
        `${target} is not a supported applicability selector: ${diagnostic.reason}.`,
      );
    }
  }

  return errors;
}


=== PATH: toolcraft-main\examples\neon-globe\src\toolcraft\ui\components\controls\vector\vector-pad-geometry.ts ===
import type * as React from "react";

import type {
  VectorPadCoordinateMode,
  VectorPadVariant,
} from "./vector-control-types";
import { clamp } from "./vector-value";

type VectorPadPoint = { x: number; y: number };

export type VectorPadStyle = React.CSSProperties & {
  "--xy-pad-display-x": string;
  "--xy-pad-display-y": string;
  "--xy-pad-handle-margin": string;
  "--xy-pad-x": string;
  "--xy-pad-y": string;
};

export function getDefaultPadCoordinateMode(
  padVariant: VectorPadVariant,
): VectorPadCoordinateMode {
  return padVariant === "default" ? "screen" : "cartesian";
}

export function pointFromEvent(
  event: React.PointerEvent<HTMLElement>,
  coordinateMode: VectorPadCoordinateMode,
): VectorPadPoint {
  const rect = event.currentTarget.getBoundingClientRect();
  const x = clamp((event.clientX - rect.left) / rect.width);
  const yRatio = clamp((event.clientY - rect.top) / rect.height);
  const y = coordinateMode === "screen" ? yRatio : 1 - yRatio;

  return { x, y };
}

export function getVectorPoint(
  x: string,
  y: string,
  coordinateMode: VectorPadCoordinateMode,
): VectorPadStyle {
  const parsedX = Number.parseFloat(x);
  const parsedY = Number.parseFloat(y);
  const clampedX = Number.isFinite(parsedX) ? clamp(parsedX, -1, 1) : 0;
  const clampedY = Number.isFinite(parsedY) ? clamp(parsedY, -1, 1) : 0;
  const xPosition = `${(clampedX + 1) * 50}%`;
  const yPosition =
    coordinateMode === "screen"
      ? `${((clampedY + 1) / 2) * 100}%`
      : `${(1 - (clampedY + 1) / 2) * 100}%`;

  return {
    "--xy-pad-display-x":
      "clamp(var(--xy-pad-handle-margin), var(--xy-pad-x), calc(100% - var(--xy-pad-handle-margin)))",
    "--xy-pad-display-y":
      "clamp(var(--xy-pad-handle-margin), var(--xy-pad-y), calc(100% - var(--xy-pad-handle-margin)))",
    "--xy-pad-handle-margin": "12px",
    "--xy-pad-x": xPosition,
    "--xy-pad-y": yPosition,
  };
}


=== PATH: toolcraft-main\examples\work-with-masks\src\toolcraft\runtime\model-import\worker\model-import-worker-runtime.ts ===
import type { ToolcraftModelFormat } from "../../schema/types";
import type { ToolcraftSourceAssetFeedback } from "../../source-assets/source-asset-types";
import {
  decodeToolcraftModelDocument,
  encodeToolcraftModelDocument,
} from "../canonical/model-document-codec";
import { digestToolcraftModelDocument } from "../canonical/model-document-digest";
import { snapshotToolcraftModelAppearanceResources } from "../canonical/model-appearance-resource";
import {
  createToolcraftModelFormatAdapterRegistry,
  selectToolcraftModelFormatAdapter,
  type ToolcraftModelFormatAdapterRegistry,
} from "../formats/model-format-adapter";
import {
  TOOLCRAFT_PRODUCTION_GEOMETRY_DECODER_VERSIONS,
  TOOLCRAFT_PRODUCTION_MODEL_FORMAT_ADAPTER_REGISTRY,
} from "../formats/production-model-format-worker-registry";
import type {
  ToolcraftModelAppearanceResource,
  ToolcraftModelDiagnostic,
  ToolcraftModelFormatAdapter,
} from "../model-import-types";
import { normalizeToolcraftModelImportLimits } from "../model-import-limits";
import { TOOLCRAFT_MODEL_IMPORT_LIMIT_NAMES } from "../model-import-limit-values";
import { extractToolcraftModelPackageZip } from "../model-package-zip";
import { digestModelSourceTransfer } from "../model-source-digest";
import { applyToolcraftModelRepair } from "../topology/apply-model-repair";
import {
  decodeToolcraftModelRepairPlanEnvelope,
  encodeToolcraftModelRepairPlanEnvelope,
} from "../topology/model-repair-plan-codec";
import { getToolcraftModelRepairPlanEnvelopeByteLimit } from "../topology/model-repair-plan-envelope";
import {
  analyzeToolcraftModel,
  type ToolcraftModelAnalysis,
} from "../topology/model-topology-analysis";
import { digestToolcraftTopologyDocument } from "../topology/model-topology-digest";
import {
  createToolcraftBoundedWorkerCache,
  createToolcraftWorkerCacheCoordinator,
} from "./bounded-worker-cache";
import {
  estimateToolcraftModelWorkerAnalysisBytes,
  estimateToolcraftModelWorkerDiagnosticsBytes,
  snapshotToolcraftModelWorkerAnalysis,
  snapshotToolcraftModelWorkerAnalysisSummary,
  snapshotToolcraftModelWorkerDecodeDiagnostics,
  snapshotToolcraftModelWorkerDiagnosticStream,
  sumToolcraftModelWorkerEstimatedBytes,
} from "./model-import-worker-diagnostics";
import {
  createToolcraftModelAnalysisCacheKey,
  createToolcraftModelDecodeCacheKey,
  createToolcraftModelRepairCacheKey,
  TOOLCRAFT_MODEL_WORKER_FEEDBACK_MAX_LENGTH,
  type ToolcraftModelImportWorkerPayload,
  type ToolcraftModelPackageExtractWorkerPayload,
  type ToolcraftModelRepairWorkerPayload,
  type ToolcraftModelWorkerRequest,
  type ToolcraftModelWorkerResponse,
} from "./model-import-worker-protocol";
import {
  createToolcraftModelWorkerDraftReceiptDigest,
  createToolcraftModelWorkerReceiptDigest,
  digestToolcraftModelWorkerBytes,
} from "./model-import-worker-receipt";

const DEFAULT_CACHE_MAX_AGGREGATE_BYTES = 64 * 1024 * 1024;
const DEFAULT_CACHE_MAX_ENTRIES = 4;
const PROTECTED_CACHE_MAX_AGGREGATE_BYTES = 64 * 1024 * 1024;
const PROTECTED_CACHE_MAX_ENTRIES = 16;

type EncodedDocumentCacheEntry = Readonly<{
  appearanceResources: readonly ToolcraftModelAppearanceResource[];
  bytes: Uint8Array;
  diagnostics?: readonly ToolcraftModelDiagnostic[];
  digest: string;
}>;

type RepairedDocumentCacheEntry = Readonly<{
  analysis: ToolcraftModelAnalysis;
  bytes: Uint8Array;
  digest: string;
}>;

type ActiveJob = {
  cancelled: boolean;
  cancellationPublished: boolean;
  controller: AbortController;
  generation: number;
  jobId: string;
};

type WorkerResponseBody = ToolcraftModelWorkerResponse extends infer Response
  ? Response extends ToolcraftModelWorkerResponse
    ? Omit<Response, "generation" | "jobId">
    : never
  : never;

export type ToolcraftModelWorkerRuntime = Readonly<{
  clearCaches: () => void;
  dispose: () => void;
  handleMessage: (request: ToolcraftModelWorkerRequest) => Promise<void>;
  inspectCacheSizes: () => Readonly<{
    analysis: number;
    decode: number;
    maxAggregateBytes: number;
    repair: number;
    retainedBytes: number;
  }>;
}>;

export type CreateToolcraftModelWorkerRuntimeOptions = Readonly<{
  adapters: readonly ToolcraftModelFormatAdapter[];
  analyze?: typeof analyzeToolcraftModel;
  cacheLimits?: Readonly<{
    maxAggregateBytes: number;
    maxEntriesPerStage: number;
  }>;
  geometryDecoderVersions?: Partial<Record<ToolcraftModelFormat, string>>;
  post: (
    response: ToolcraftModelWorkerResponse,
    transfer?: readonly Transferable[],
  ) => void;
  repair?: typeof applyToolcraftModelRepair;
}>;

const feedbackCategories = new Set<ToolcraftSourceAssetFeedback["category"]>([
  "bundle",
  "format",
  "geometry",
  "repair",
  "resource-limit",
  "resource-unavailable",
  "topology",
]);
function copyBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

function analysisSize(analysis: ToolcraftModelAnalysis): number {
  return estimateToolcraftModelWorkerAnalysisBytes(analysis);
}

function encodedEntrySize(entry: EncodedDocumentCacheEntry): number {
  return sumToolcraftModelWorkerEstimatedBytes(
    entry.bytes.byteLength,
    ...entry.appearanceResources.map((resource) => resource.bytes.byteLength),
    entry.diagnostics === undefined
      ? 0
      : estimateToolcraftModelWorkerDiagnosticsBytes(entry.diagnostics),
    entry.digest.length * 2,
  );
}

function copyAppearanceResources(
  resources: readonly ToolcraftModelAppearanceResource[],
): readonly ToolcraftModelAppearanceResource[] {
  return Object.freeze(resources.map((resource) => Object.freeze({
    ...resource,
    bytes: resource.bytes.slice(0),
  })));
}

function repairedEntrySize(entry: RepairedDocumentCacheEntry): number {
  return sumToolcraftModelWorkerEstimatedBytes(
    entry.bytes.byteLength,
    entry.digest.length * 2,
    analysisSize(entry.analysis),
  );
}

function analysisUsesLimits(
  analysis: ToolcraftModelAnalysis,
  limits: ToolcraftModelImportWorkerPayload["limits"],
): boolean {
  return TOOLCRAFT_MODEL_IMPORT_LIMIT_NAMES.every(
    (name) => analysis.limits[name] === limits[name],
  );
}

function bounded(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : value.slice(0, maxLength);
}

function typedFeedback(error: unknown): ToolcraftSourceAssetFeedback | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const candidate = error as Partial<ToolcraftSourceAssetFeedback>;
  if (
    typeof candidate.category !== "string" ||
    !feedbackCategories.has(candidate.category as ToolcraftSourceAssetFeedback["category"]) ||
    typeof candidate.code !== "string" ||
    candidate.code.length === 0 ||
    typeof candidate.message !== "string" ||
    candidate.message.length === 0
  ) {
    return undefined;
  }
  return Object.freeze({
    category: candidate.category as ToolcraftSourceAssetFeedback["category"],
    code: bounded(candidate.code, 80),
    message: bounded(candidate.message, TOOLCRAFT_MODEL_WORKER_FEEDBACK_MAX_LENGTH),
  });
}

function genericFeedback(
  phase: "analyzing" | "decoding" | "extracting" | "repairing",
): ToolcraftSourceAssetFeedback {
  if (phase === "repairing") {
    return Object.freeze({
      category: "repair",
      code: "model-repair-failed",
      message: "The model repair could not be completed safely.",
    });
  }
  if (phase === "analyzing") {
    return Object.freeze({
      category: "topology",
      code: "model-analysis-failed",
      message: "The model topology could not be analyzed safely.",
    });
  }
  if (phase === "extracting") {
    return Object.freeze({
      category: "bundle",
      code: "model-package-extraction-failed",
      message: "The model archive could not be extracted safely.",
    });
  }
  return Object.freeze({
    category: "format",
    code: "model-decode-failed",
    message: "The model geometry could not be decoded safely.",
  });
}

function preflightTransferredSource(payload: ToolcraftModelImportWorkerPayload): void {
  const files = payload.bundle.sourceFiles;
  if (!Array.isArray(files) || files.length === 0 || files.length > payload.limits.maxBundleFiles) {
    throw Object.assign(new Error("The model source bundle exceeds its file limit."), {
      category: "resource-limit",
      code: "bundle-file-limit-exceeded",
    });
  }
  let total = 0;
  for (const file of files) {
    if (!(file.bytes instanceof ArrayBuffer)) {
      throw Object.assign(new Error("A transferred model source buffer is invalid."), {
        category: "resource-unavailable",
        code: "source-file-buffer-invalid",
      });
    }
    if (total > payload.limits.maxSourceBytes - file.bytes.byteLength) {
      throw Object.assign(new Error("The model source bundle exceeds its byte limit."), {
        category: "resource-limit",
        code: "source-byte-limit-exceeded",
      });
    }
    total += file.bytes.byteLength;
  }
}

function snapshotWorkerLimits(value: unknown): ToolcraftModelImportWorkerPayload["limits"] {
  try {
    if (
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value) ||
      Reflect.ownKeys(value).length !== TOOLCRAFT_MODEL_IMPORT_LIMIT_NAMES.length ||
      !TOOLCRAFT_MODEL_IMPORT_LIMIT_NAMES.every((name) =>
        Object.prototype.hasOwnProperty.call(value, name)
      )
    ) {
      throw new Error("Model worker import limits must be complete.");
    }
    return Object.freeze(normalizeToolcraftModelImportLimits(
      value as Partial<ToolcraftModelImportWorkerPayload["limits"]> | undefined,
    ));
  } catch {
    throw Object.assign(new Error("The model worker received invalid import limits."), {
      category: "resource-limit",
      code: "invalid-model-import-limits",
    });
  }
}

function resolveWorkerCacheLimits(
  value: CreateToolcraftModelWorkerRuntimeOptions["cacheLimits"],
): Readonly<{ maxAggregateBytes: number; maxEntries: number }> {
  const maxAggregateBytes = value?.maxAggregateBytes ??
    DEFAULT_CACHE_MAX_AGGREGATE_BYTES;
  const maxEntries = value?.maxEntriesPerStage ?? DEFAULT_CACHE_MAX_ENTRIES;
  if (
    !Number.isSafeInteger(maxAggregateBytes) ||
    maxAggregateBytes <= 0 ||
    maxAggregateBytes > PROTECTED_CACHE_MAX_AGGREGATE_BYTES ||
    !Number.isSafeInteger(maxEntries) ||
    maxEntries <= 0 ||
    maxEntries > PROTECTED_CACHE_MAX_ENTRIES
  ) {
    throw new Error("Toolcraft model worker cache limits exceed protected bounds.");
  }
  return Object.freeze({ maxAggregateBytes, maxEntries });
}

export function createToolcraftModelWorkerRuntime(
  options: CreateToolcraftModelWorkerRuntimeOptions,
): ToolcraftModelWorkerRuntime {
  const registry: ToolcraftModelFormatAdapterRegistry =
    createToolcraftModelFormatAdapterRegistry(options.adapters);
  const analyze = options.analyze ?? analyzeToolcraftModel;
  const repair = options.repair ?? applyToolcraftModelRepair;
  const { maxAggregateBytes, maxEntries } = resolveWorkerCacheLimits(
    options.cacheLimits,
  );
  const cacheCoordinator = createToolcraftWorkerCacheCoordinator({
    maxAggregateBytes,
  });
  const decodeCache = createToolcraftBoundedWorkerCache<EncodedDocumentCacheEntry>({
    coordinator: cacheCoordinator,
    maxEntries,
    sizeOf: encodedEntrySize,
  });
  const analysisCache = createToolcraftBoundedWorkerCache<ToolcraftModelAnalysis>({
    coordinator: cacheCoordinator,
    maxEntries,
    sizeOf: analysisSize,
  });
  const repairCache = createToolcraftBoundedWorkerCache<RepairedDocumentCacheEntry>({
    coordinator: cacheCoordinator,
    maxEntries,
    sizeOf: repairedEntrySize,
  });
  let activeJob: ActiveJob | undefined;
  let disposed = false;

  const postFor = (
    job: Pick<ActiveJob, "generation" | "jobId">,
    response: WorkerResponseBody,
    transfer?: readonly Transferable[],
  ): void => {
    options.post({ ...response, generation: job.generation, jobId: job.jobId } as ToolcraftModelWorkerResponse, transfer);
  };

  const cancelled = (job: ActiveJob): boolean =>
    disposed || job.cancelled || activeJob !== job;

  const publishCancelled = (job: ActiveJob): void => {
    if (job.cancellationPublished) return;
    job.cancellationPublished = true;
    postFor(job, { kind: "cancelled" });
  };

  const publishProgress = (() => {
    const values = new WeakMap<ActiveJob, Map<string, number>>();
    return (
      job: ActiveJob,
      phase: "analyzing" | "decoding" | "extracting" | "repairing",
      progress: number,
    ): void => {
      if (cancelled(job)) return;
      const phaseValues = values.get(job) ?? new Map<string, number>();
      values.set(job, phaseValues);
      const visibleProgress = Math.min(Math.max(progress, 0), 0.999);
      const previous = phaseValues.get(phase) ?? -1;
      if (visibleProgress <= previous) return;
      phaseValues.set(phase, visibleProgress);
      postFor(job, { kind: "progress", phase, progress: visibleProgress });
    };
  })();

  const decodeAndAnalyze = async (
    job: ActiveJob,
    payload: ToolcraftModelImportWorkerPayload,
  ): Promise<void> => {
    let phase: "analyzing" | "decoding" = "decoding";
    try {
      const normalizedPayload = Object.freeze({
        ...payload,
        limits: snapshotWorkerLimits(payload.limits),
      });
      preflightTransferredSource(normalizedPayload);
      const verifiedSourceTransferDigest = digestModelSourceTransfer(
        normalizedPayload.bundle,
      );
      const adapter = selectToolcraftModelFormatAdapter(registry, `.${payload.format}`);
      if (!adapter || adapter.adapterVersion !== payload.adapterVersion) {
        throw Object.assign(new Error("The requested model adapter version is unavailable."), {
          category: "format",
          code: "model-adapter-version-unavailable",
        });
      }
      const expectedDecoder = options.geometryDecoderVersions?.[payload.format];
      if (expectedDecoder !== undefined && expectedDecoder !== payload.geometryDecoderVersion) {
        throw Object.assign(new Error("The requested geometry decoder version is unavailable."), {
          category: "format",
          code: "geometry-decoder-version-unavailable",
        });
      }

      publishProgress(job, "decoding", 0.05);
      const decodeKey = createToolcraftModelDecodeCacheKey({
        adapterVersion: payload.adapterVersion,
        format: payload.format,
        geometryDecoderVersion: payload.geometryDecoderVersion,
        verifiedSourceTransferDigest,
      });
      let decoded = decodeCache.get(decodeKey);
      if (!decoded) {
        const result = await adapter.decode({
          bundle: normalizedPayload.bundle,
          limits: normalizedPayload.limits,
          signal: job.controller.signal,
        });
        if (cancelled(job)) return;
        const bytes = encodeToolcraftModelDocument(result.document, normalizedPayload.limits);
        const appearanceResources = snapshotToolcraftModelAppearanceResources(
          result.document,
          result.appearanceResources,
          normalizedPayload.limits,
        );
        decoded = Object.freeze({
          appearanceResources,
          bytes: copyBytes(bytes),
          diagnostics: snapshotToolcraftModelWorkerDecodeDiagnostics(
            result.diagnostics,
          ),
          digest: digestToolcraftModelDocument(result.document, normalizedPayload.limits),
        });
        decodeCache.set(decodeKey, decoded);
      }
      const document = decodeToolcraftModelDocument(decoded.bytes, normalizedPayload.limits);
      publishProgress(job, "decoding", 0.9);
      if (cancelled(job)) return;

      const draftBytes = copyBytes(decoded.bytes);
      const draftAppearanceResources = copyAppearanceResources(
        decoded.appearanceResources,
      );
      const draftWithoutReceipt = Object.freeze({
        appearanceResources: draftAppearanceResources,
        canonicalDocument: draftBytes.buffer,
        canonicalDocumentDigest: decoded.digest,
      });
      postFor(job, {
        draft: {
          ...draftWithoutReceipt,
          receiptDigest: createToolcraftModelWorkerDraftReceiptDigest({
            draft: draftWithoutReceipt,
            generation: job.generation,
            jobId: job.jobId,
          }),
        },
        kind: "draft",
      }, [
        draftBytes.buffer,
        ...draftAppearanceResources.map(({ bytes }) => bytes),
      ]);
      if (cancelled(job)) return;

      phase = "analyzing";
      publishProgress(job, "analyzing", 0.05);
      const analysisKey = createToolcraftModelAnalysisCacheKey({
        canonicalDocumentDigest: decoded.digest,
        topologyProfile: payload.topologyProfile,
      });
      let analysis = analysisCache.get(analysisKey);
      if (!analysis || !analysisUsesLimits(analysis, normalizedPayload.limits)) {
        analysis = snapshotToolcraftModelWorkerAnalysis(
          analyze(document, payload.topologyProfile, normalizedPayload.limits),
        );
        analysisCache.set(analysisKey, analysis);
      }
      if (cancelled(job)) return;
      publishProgress(job, "analyzing", 0.9);
      const diagnosticSnapshot = snapshotToolcraftModelWorkerDiagnosticStream(
        decoded.diagnostics ?? [],
        analysis.diagnostics,
      );
      for (const diagnostic of diagnosticSnapshot) {
        if (cancelled(job)) return;
        postFor(job, { diagnostic, kind: "diagnostic" });
      }

      const resultBytes = copyBytes(decoded.bytes);
      const resultAppearanceResources = copyAppearanceResources(
        decoded.appearanceResources,
      );
      const analysisSummary = snapshotToolcraftModelWorkerAnalysisSummary(analysis);
      const plan = analysis.repairPlan;
      const envelopeBytes = plan === undefined
        ? undefined
        : encodeToolcraftModelRepairPlanEnvelope(plan, {
            maxByteLength: getToolcraftModelRepairPlanEnvelopeByteLimit(
              normalizedPayload.limits,
            ),
          });
      const repairPlanEnvelope = plan === undefined || envelopeBytes === undefined
        ? undefined
        : Object.freeze({
            bytes: envelopeBytes.buffer,
            envelopeDigest: digestToolcraftModelWorkerBytes(envelopeBytes),
            planDigest: plan.planDigest,
            version: 1 as const,
          });
      const resultWithoutReceipt = Object.freeze({
        analysis: analysisSummary,
        appearanceResources: resultAppearanceResources,
        canonicalDocument: resultBytes.buffer,
        canonicalDocumentDigest: decoded.digest,
        operation: "decode-and-analyze" as const,
        ...(repairPlanEnvelope === undefined ? {} : { repairPlanEnvelope }),
      });
      postFor(job, {
        kind: "result",
        result: {
          ...resultWithoutReceipt,
          receiptDigest: createToolcraftModelWorkerReceiptDigest({
            generation: job.generation,
            jobId: job.jobId,
            result: resultWithoutReceipt,
          }),
        },
      }, [
        resultBytes.buffer,
        ...resultAppearanceResources.map(({ bytes }) => bytes),
        ...(repairPlanEnvelope === undefined ? [] : [repairPlanEnvelope.bytes]),
      ]);
    } catch (error) {
      if (cancelled(job)) return;
      postFor(job, { feedback: typedFeedback(error) ?? genericFeedback(phase), kind: "error" });
    }
  };

  const repairDocument = async (
    job: ActiveJob,
    payload: ToolcraftModelRepairWorkerPayload,
  ): Promise<void> => {
    try {
      const limits = snapshotWorkerLimits(payload.limits);
      publishProgress(job, "repairing", 0.05);
      const envelope = payload.repairPlanEnvelope;
      if (envelope.version !== 1 || !(envelope.bytes instanceof ArrayBuffer) ||
          envelope.bytes.byteLength === 0 ||
          envelope.bytes.byteLength > getToolcraftModelRepairPlanEnvelopeByteLimit(limits)) {
        throw Object.assign(new Error("The repair-plan envelope is malformed."), {
          category: "repair",
          code: "repair-plan-envelope-invalid",
        });
      }
      if (digestToolcraftModelWorkerBytes(envelope.bytes) !== envelope.envelopeDigest) {
        throw Object.assign(new Error("The repair-plan envelope digest does not match."), {
          category: "repair",
          code: "repair-plan-envelope-digest-mismatch",
        });
      }
      const document = decodeToolcraftModelDocument(
        new Uint8Array(payload.canonicalDocument),
        limits,
      );
      if (digestToolcraftModelDocument(document, limits) !== payload.canonicalDocumentDigest) {
        throw Object.assign(new Error("The canonical document digest does not match its bytes."), {
          category: "repair",
          code: "repair-document-digest-mismatch",
        });
      }
      const plan = decodeToolcraftModelRepairPlanEnvelope(envelope.bytes, {
        expectedPlanDigest: envelope.planDigest,
        expectedSourceDocumentDigest: digestToolcraftTopologyDocument(document),
        limits,
        maxByteLength: getToolcraftModelRepairPlanEnvelopeByteLimit(limits),
      });
      const repairKey = createToolcraftModelRepairCacheKey({
        canonicalDocumentDigest: payload.canonicalDocumentDigest,
        repairPlanDigest: plan.planDigest,
      });
      let repaired = repairCache.get(repairKey);
      if (!repaired) {
        const repairedDocument = repair(document, plan);
        if (cancelled(job)) return;
        const bytes = encodeToolcraftModelDocument(repairedDocument, limits);
        repaired = Object.freeze({
          analysis: snapshotToolcraftModelWorkerAnalysis(
            analyze(repairedDocument, plan.profile, limits),
          ),
          bytes: copyBytes(bytes),
          digest: digestToolcraftModelDocument(repairedDocument, limits),
        });
        repairCache.set(repairKey, repaired);
      } else {
        const cachedDocument = decodeToolcraftModelDocument(repaired.bytes, limits);
        if (digestToolcraftModelDocument(cachedDocument, limits) !== repaired.digest) {
          throw Object.assign(new Error("The cached repair result failed verification."), {
            category: "repair",
            code: "repair-cache-verification-failed",
          });
        }
        if (!analysisUsesLimits(repaired.analysis, limits)) {
          repaired = Object.freeze({
            ...repaired,
            analysis: snapshotToolcraftModelWorkerAnalysis(
              analyze(cachedDocument, plan.profile, limits),
            ),
          });
          repairCache.set(repairKey, repaired);
        }
      }
      if (cancelled(job)) return;
      publishProgress(job, "repairing", 0.9);
      const diagnosticSnapshot = snapshotToolcraftModelWorkerDiagnosticStream(
        [],
        repaired.analysis.diagnostics,
      );
      for (const diagnostic of diagnosticSnapshot) {
        if (cancelled(job)) return;
        postFor(job, { diagnostic, kind: "diagnostic" });
      }
      const resultBytes = copyBytes(repaired.bytes);
      const resultWithoutReceipt = Object.freeze({
        analysis: snapshotToolcraftModelWorkerAnalysisSummary(repaired.analysis),
        canonicalDocument: resultBytes.buffer,
        canonicalDocumentDigest: repaired.digest,
        operation: "repair" as const,
        repairPlanDigest: plan.planDigest,
      });
      postFor(job, {
        kind: "result",
        result: {
          ...resultWithoutReceipt,
          receiptDigest: createToolcraftModelWorkerReceiptDigest({
            generation: job.generation,
            jobId: job.jobId,
            repairPlanEnvelope: {
              byteLength: envelope.bytes.byteLength,
              envelopeDigest: envelope.envelopeDigest,
              planDigest: envelope.planDigest,
              version: envelope.version,
            },
            result: resultWithoutReceipt,
          }),
        },
      }, [resultBytes.buffer]);
    } catch (error) {
      if (cancelled(job)) return;
      postFor(job, { feedback: typedFeedback(error) ?? genericFeedback("repairing"), kind: "error" });
    }
  };

  const extractModelPackage = (
    job: ActiveJob,
    payload: ToolcraftModelPackageExtractWorkerPayload,
  ): void => {
    try {
      const limits = snapshotWorkerLimits(payload.limits);
      if (
        !(payload.archive instanceof ArrayBuffer) ||
        payload.archive.byteLength === 0 ||
        payload.archive.byteLength > limits.maxSourceBytes
      ) {
        throw Object.assign(
          new Error("The transferred model archive exceeds its source byte limit."),
          {
            category: "resource-limit",
            code: "archive-source-byte-limit-exceeded",
          },
        );
      }
      if (digestToolcraftModelWorkerBytes(payload.archive) !== payload.archiveDigest) {
        throw Object.assign(new Error("The model archive digest does not match."), {
          category: "bundle",
          code: "archive-digest-mismatch",
        });
      }
      const entries = extractToolcraftModelPackageZip(
        new Uint8Array(payload.archive),
        {
          limits,
          onProgress: (progress) => publishProgress(job, "extracting", progress),
          signal: job.controller.signal,
        },
      );
      if (cancelled(job)) return;
      const resultWithoutReceipt = Object.freeze({
        archiveDigest: payload.archiveDigest,
        entries,
        operation: "extract-model-package" as const,
      });
      postFor(job, {
        kind: "package-result",
        result: {
          ...resultWithoutReceipt,
          receiptDigest: createToolcraftModelWorkerReceiptDigest({
            generation: job.generation,
            jobId: job.jobId,
            result: resultWithoutReceipt,
          }),
        },
      }, entries.map(({ bytes }) => bytes));
    } catch (error) {
      if (cancelled(job)) return;
      postFor(job, {
        feedback: typedFeedback(error) ?? genericFeedback("extracting"),
        kind: "error",
      });
    }
  };

  const handleMessage = async (request: ToolcraftModelWorkerRequest): Promise<void> => {
    if (disposed) return;
    if (request.kind === "cancel") {
      if (
        activeJob &&
        activeJob.generation === request.generation &&
        activeJob.jobId === request.jobId
      ) {
        activeJob.cancelled = true;
        activeJob.controller.abort(new DOMException("Model worker job cancelled.", "AbortError"));
        publishCancelled(activeJob);
      } else {
        options.post({
          generation: request.generation,
          jobId: request.jobId,
          kind: "cancelled",
        });
      }
      return;
    }
    if (activeJob) {
      options.post({
        feedback: {
          category: "resource-unavailable",
          code: "model-worker-busy",
          message: "The model worker is already processing another job.",
        },
        generation: request.generation,
        jobId: request.jobId,
        kind: "error",
      });
      return;
    }

    const job: ActiveJob = {
      cancelled: false,
      cancellationPublished: false,
      controller: new AbortController(),
      generation: request.generation,
      jobId: request.jobId,
    };
    activeJob = job;
    try {
      if (request.kind === "decode-and-analyze") {
        await decodeAndAnalyze(job, request.payload);
      } else if (request.kind === "repair") {
        await repairDocument(job, request.payload);
      } else {
        extractModelPackage(job, request.payload);
      }
    } finally {
      if (activeJob === job) activeJob = undefined;
    }
  };

  const clearCaches = (): void => {
    decodeCache.clear();
    analysisCache.clear();
    repairCache.clear();
  };

  return Object.freeze({
    clearCaches,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      if (activeJob) {
        activeJob.cancelled = true;
        activeJob.controller.abort(new DOMException("Model worker disposed.", "AbortError"));
      }
      activeJob = undefined;
      decodeCache.dispose();
      analysisCache.dispose();
      repairCache.dispose();
    },
    handleMessage,
    inspectCacheSizes: () => Object.freeze({
      analysis: analysisCache.size(),
      decode: decodeCache.size(),
      maxAggregateBytes: cacheCoordinator.maxAggregateBytes,
      repair: repairCache.size(),
      retainedBytes: cacheCoordinator.retainedBytes(),
    }),
  });
}

export function createDefaultToolcraftModelWorkerRuntime(
  post: CreateToolcraftModelWorkerRuntimeOptions["post"],
): ToolcraftModelWorkerRuntime {
  return createToolcraftModelWorkerRuntime({
    adapters: TOOLCRAFT_PRODUCTION_MODEL_FORMAT_ADAPTER_REGISTRY.adapters,
    geometryDecoderVersions: TOOLCRAFT_PRODUCTION_GEOMETRY_DECODER_VERSIONS,
    post,
  });
}


=== PATH: toolcraft-main\examples\studio-room\src\app\acceptance\control-layout-entity-rules.ts ===
import {
  getToolcraftFontPickerOwnedTypographyPart,
} from "./control-labels";
import type { ToolcraftControlLayoutFacts } from "./control-layout-model";
import { hasToolcraftInventoryEntityAgreement } from "./control-section-entity-cohesion";
import { getToolcraftSectionInventoryById } from "./control-section-inventory";
import { getControlLabelText } from "./controls";
import type { ToolcraftControlSectionInventoryEntry } from "./types";

function getToolcraftFontPickerOwnershipErrors(
  facts: ToolcraftControlLayoutFacts,
): string[] {
  const errors: string[] = [];
  const fontPickerControls = facts.visibleControls.filter(
    (item) => item.control.type === "fontPicker" && item.loosePrefix,
  );

  for (const item of facts.visibleControls) {
    if (!item.loosePrefix || item.control.type === "fontPicker") {
      continue;
    }

    const ownedTypographyPart =
      getToolcraftFontPickerOwnedTypographyPart(item.control);

    if (!ownedTypographyPart) {
      continue;
    }

    const owningFontPicker = fontPickerControls.find(
      (fontPicker) => fontPicker.loosePrefix === item.loosePrefix,
    );

    if (!owningFontPicker) {
      continue;
    }

    const label = getControlLabelText(item.control).trim() || item.controlId;

    errors.push(
      `${item.sectionLabel} / ${item.controlId} splits "${label}" out of the FontPicker-owned typography block for "${item.loosePrefix}". Keep font family, weight, size, case, letter spacing, line height, color, and opacity in the same fontPicker value.`,
    );
  }

  return errors;
}

function getToolcraftProductEntitySplitErrors({
  facts,
  sectionInventory,
}: {
  facts: ToolcraftControlLayoutFacts;
  sectionInventory: readonly ToolcraftControlSectionInventoryEntry[];
}): string[] {
  const errors: string[] = [];
  const sectionInventoryById = getToolcraftSectionInventoryById(sectionInventory);

  for (const [prefix, sections] of facts.strictPrefixSections) {
    if (
      sections.size > 1 &&
      !hasToolcraftInventoryEntityAgreement({ sectionInventoryById, sections })
    ) {
      const sectionLabels = [...sections].map(
        (sectionId) => facts.sectionLabelsById.get(sectionId) ?? sectionId,
      );
      errors.push(
        `Controls for target family "${prefix}" are split across sections: ${sectionLabels.join(", ")}. Assign one shared entityId when the sections edit one logical entity; the entity cohesion validator decides whether that split is allowed.`,
      );
    }
  }

  return errors;
}

function getToolcraftSeparatedColorPlacementErrors(
  facts: ToolcraftControlLayoutFacts,
): string[] {
  const errors: string[] = [];

  for (const [prefix, colorControlLabel] of facts.colorSectionLoosePrefixes) {
    const sections = facts.loosePrefixSections.get(prefix);

    if (sections && sections.size > 1) {
      errors.push(
        `${colorControlLabel} is separated from other "${prefix}" controls. A color that configures the same product entity belongs inside that entity section with a concise field label that stays unambiguous in context.`,
      );
    }
  }

  return errors;
}

export function getToolcraftControlEntityGroupingErrors({
  facts,
  sectionInventory,
}: {
  facts: ToolcraftControlLayoutFacts;
  sectionInventory: readonly ToolcraftControlSectionInventoryEntry[];
}): string[] {
  return [
    ...getToolcraftFontPickerOwnershipErrors(facts),
    ...getToolcraftProductEntitySplitErrors({ facts, sectionInventory }),
    ...getToolcraftSeparatedColorPlacementErrors(facts),
  ];
}


=== PATH: toolcraft-main\examples\neon-iceberg\src\toolcraft\runtime\model-import\canonical\model-document-digest.ts ===
import type { ToolcraftModelImportLimits } from "../../schema/types";
import type { ToolcraftModelDocument } from "./model-document";
import { encodeToolcraftModelDocument } from "./model-document-codec";
import { bytesToHex, sha256 } from "./sha256";

export function digestToolcraftModelDocument(
  document: ToolcraftModelDocument,
  limits?: Partial<ToolcraftModelImportLimits>,
): string {
  const canonicalBytes = encodeToolcraftModelDocument(document, limits);
  return `sha256:${bytesToHex(sha256(canonicalBytes))}`;
}



=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\runtime\model-import\topology\model-repair-geometry.ts ===
import type { ToolcraftModelBounds } from "../canonical/model-document";
import { calculatePositionBounds } from "./model-topology-math";

export function regenerateAreaWeightedNormals(
  positions: Float32Array,
  indices: Uint32Array,
): Float32Array | undefined {
  const normals = new Float64Array(positions.length);
  let coordinateScale = 0;
  for (const value of positions) coordinateScale = Math.max(coordinateScale, Math.abs(value));
  if (coordinateScale === 0 || !Number.isFinite(coordinateScale)) return undefined;

  for (let offset = 0; offset < indices.length; offset += 3) {
    const a = indices[offset]!;
    const b = indices[offset + 1]!;
    const c = indices[offset + 2]!;
    const ax = positions[a * 3]! / coordinateScale;
    const ay = positions[a * 3 + 1]! / coordinateScale;
    const az = positions[a * 3 + 2]! / coordinateScale;
    const abx = positions[b * 3]! / coordinateScale - ax;
    const aby = positions[b * 3 + 1]! / coordinateScale - ay;
    const abz = positions[b * 3 + 2]! / coordinateScale - az;
    const acx = positions[c * 3]! / coordinateScale - ax;
    const acy = positions[c * 3 + 1]! / coordinateScale - ay;
    const acz = positions[c * 3 + 2]! / coordinateScale - az;
    const cross = [
      aby * acz - abz * acy,
      abz * acx - abx * acz,
      abx * acy - aby * acx,
    ] as const;
    for (const vertex of [a, b, c]) {
      normals[vertex * 3] += cross[0];
      normals[vertex * 3 + 1] += cross[1];
      normals[vertex * 3 + 2] += cross[2];
    }
  }

  const result = new Float32Array(positions.length);
  for (let offset = 0; offset < normals.length; offset += 3) {
    const x = normals[offset]!;
    const y = normals[offset + 1]!;
    const z = normals[offset + 2]!;
    const length = Math.hypot(x, y, z);
    if (length === 0 || !Number.isFinite(length)) return undefined;
    result[offset] = x / length;
    result[offset + 1] = y / length;
    result[offset + 2] = z / length;
  }
  return result;
}

export function calculateRequiredBounds(
  positions: Float32Array,
): ToolcraftModelBounds {
  const bounds = calculatePositionBounds(positions);
  if (bounds === undefined) {
    throw new Error("Repair produced positions without finite XYZ bounds.");
  }
  return bounds;
}


=== PATH: toolcraft-main\examples\neon-iceberg\src\toolcraft\runtime\testing\performance-scenario-validation.ts ===
import type { ToolcraftPipelineInteraction } from "./performance-types";

export function requiresConcreteUiTarget(interaction: ToolcraftPipelineInteraction): boolean {
  return (
    interaction === "control-change" ||
    interaction === "control-drag" ||
    interaction === "export" ||
    interaction === "mask-drag" ||
    interaction === "timeline-playback" ||
    interaction === "timeline-scrub"
  );
}


=== PATH: toolcraft-main\examples\frozen-matter\scripts\check-toolcraft-code-health.test.mjs ===
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { evaluateGeneratedCodeHealth } from "./check-toolcraft-code-health.mjs";
import {
  codeHealthPassed,
  getLineBudgetViolations,
} from "./toolcraft-code-health-core.mjs";

async function withFixture(files, assertion, prepare = async () => undefined) {
  const fixtureRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), "toolcraft-code-health-"),
  );

  try {
    for (const [relativePath, source] of Object.entries(files)) {
      const filePath = path.join(fixtureRoot, relativePath);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, source);
    }

    await prepare(fixtureRoot);
    await assertion(await evaluateGeneratedCodeHealth(fixtureRoot));
  } finally {
    await fs.rm(fixtureRoot, { force: true, recursive: true });
  }
}

test("generated code health rejects oversized product source", async () => {
  await withFixture(
    { "src/app/app-schema.ts": "export const value = 1;\n".repeat(1001) },
    (result) => {
      assert.equal(result.lineBudgetViolations.length > 0, true);
      assert.match(result.lineBudgetViolations[0].repoPath, /app-schema\.ts$/);
    },
  );
});

test("generated code health applies the product budget outside src/app", async () => {
  await withFixture(
    { "src/features/large-renderer.ts": "export const value = 1;\n".repeat(701) },
    (result) => {
      assert.deepEqual(
        result.lineBudgetViolations.map((violation) => violation.scope),
        ["src/"],
      );
    },
  );
});

test("scoped budgets use the most specific prefix independent of declaration order", () => {
  const policy = {
    scopedLineBudgets: [
      { maxLines: 700, prefix: "src/", reason: "general source" },
      { maxLines: 400, prefix: "src/features/", reason: "feature source" },
      { maxLines: 500, prefix: "src/features/", reason: "weaker duplicate" },
    ],
  };

  assert.deepEqual(
    getLineBudgetViolations("src/features/renderer.ts", 450, policy).map(
      ({ maxLines, scope }) => ({ maxLines, scope }),
    ),
    [{ maxLines: 400, scope: "src/features/" }],
  );
});

test("generated code health rejects oversized product tests", async () => {
  await withFixture(
    { "e2e/app-controls.spec.ts": "test('product', () => {});\n".repeat(501) },
    (result) => {
      assert.equal(
        result.lineBudgetViolations.some(
          (violation) => violation.scope === "test-file",
        ),
        true,
      );
    },
  );
});

test("generated code health rejects unreviewed type and lint escape hatches", async () => {
  await withFixture(
    {
      "src/app/renderer.ts": [
        "const value = input as " + "any; // claimed review",
        "// eslint-" + "disable-next-line no-console",
      ].join("\n"),
    },
    (result) => {
      assert.deepEqual(
        result.forbiddenPatternViolations.map((violation) => violation.label),
        ["as " + "any", "eslint-" + "disable"],
      );
    },
  );
});

test("generated code health applies an explicit escape-hatch policy to tests", async () => {
  await withFixture(
    {
      "e2e/app-controls.spec.ts": [
        "// @ts-" + "ignore",
        "const value = input as " + "any;",
      ].join("\n"),
    },
    (result) => {
      assert.deepEqual(
        result.forbiddenPatternViolations.map((violation) => violation.label),
        ["@ts-" + "ignore", "as " + "any"],
      );
    },
  );
});

test("generated code health permits localized expected type failures in tests", async () => {
  await withFixture(
    {
      "src/app/value.test.ts":
        "// @ts-" + "expect-error intentional negative type assertion\nvalue();\n",
    },
    (result) => {
      assert.deepEqual(result.forbiddenPatternViolations, []);
    },
  );
});

test("generated code health includes CSS in the canonical source inventory", async () => {
  await withFixture(
    { "src/features/renderer.css": ".item {}\n".repeat(1001) },
    (result) => {
      assert.equal(result.sourceFileCount, 1);
      assert.match(result.lineBudgetViolations[0].repoPath, /renderer\.css$/u);
    },
  );
});

test("generated code health ignores immutable copied runtime source", async () => {
  await withFixture(
    {
      "src/app/app-schema.ts": "export const value = 1;\n",
      "src/toolcraft/runtime/large.ts": "export const runtime = 1;\n".repeat(1500),
    },
    (result) => {
      assert.equal(result.sourceFileCount, 1);
      assert.deepEqual(result.lineBudgetViolations, []);
      assert.deepEqual(result.forbiddenPatternViolations, []);
    },
  );
});

test("generated code health rejects product cycles resolved through tsconfig aliases", async () => {
  await withFixture(
    {
      "src/app/first.ts": 'import { second } from "@/app/second";\nexport const first = second;\n',
      "src/app/second.ts": 'import { first } from "@/app/first";\nexport const second = first;\n',
      "tsconfig.json": JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: { "@/*": ["src/*"] },
        },
      }),
    },
    (result) => {
      assert.deepEqual(result.dependencyCycleViolations, [
        {
          cycle: ["src/app/first.ts", "src/app/second.ts", "src/app/first.ts"],
          reason:
            "Product production modules must form an acyclic dependency graph.",
          repoPath: "src/app/first.ts",
        },
      ]);
      assert.equal(codeHealthPassed(result), false);
    },
  );
});

test("generated code health scans supported JavaScript and TypeScript module extensions", async () => {
  await withFixture(
    { "src/features/oversized.jsx": "export const value = 1;\n".repeat(1001) },
    (result) => {
      assert.equal(result.lineBudgetViolations.length > 0, true);
      assert.match(result.lineBudgetViolations[0].repoPath, /oversized\.jsx$/);
    },
  );
});

test("generated code health rejects symbolic links inside product source roots", async () => {
  await withFixture(
    { "external-product-module.ts": "export const value = 1;\n" },
    (result) => {
      assert.deepEqual(result.filesystemViolations, [
        {
          reason:
            "Symbolic links can move checked source outside the Toolcraft source boundary.",
          repoPath: "src/app/linked-product-module.ts",
        },
      ]);
      assert.equal(codeHealthPassed(result), false);
    },
    async (fixtureRoot) => {
      const appDir = path.join(fixtureRoot, "src/app");
      await fs.mkdir(appDir, { recursive: true });
      await fs.symlink(
        path.join(fixtureRoot, "external-product-module.ts"),
        path.join(appDir, "linked-product-module.ts"),
      );
    },
  );
});


=== PATH: toolcraft-main\examples\neon-iceberg\src\app\acceptance\sections.ts ===
export function getToolcraftSectionLabel(
  sectionTitle: string | undefined,
  sectionIndex: number,
): string {
  return sectionTitle?.trim() || `untitled section ${sectionIndex + 1}`;
}


=== PATH: toolcraft-main\examples\polar-signals\src\toolcraft\runtime\react\orientation-gizmo\orientation-gizmo-selection.ts ===
import type { ReadonlyToolcraftState, ToolcraftReadonly } from "../../state/readonly-state";
import type {
  ResolvedToolcraftControlSchema,
  ResolvedToolcraftControlSectionSchema,
} from "../../schema/types";
import {
  isToolcraftControlVisible,
  isToolcraftSectionVisible,
} from "../controls-panel/conditions/control-conditions";

export type ToolcraftOrientationControlEntry = {
  control: ToolcraftReadonly<ResolvedToolcraftControlSchema>;
  id: string;
  section: ToolcraftReadonly<ResolvedToolcraftControlSectionSchema>;
};

export function getToolcraftOrientationControlEntries(
  sections: ToolcraftReadonly<readonly ResolvedToolcraftControlSectionSchema[]>,
): ToolcraftOrientationControlEntry[] {
  return sections.flatMap((section) =>
    Object.entries(section.controls).flatMap(([id, control]) =>
      control.type === "orientationGizmo" ? [{ control, id, section }] : [],
    ),
  );
}

export function resolveToolcraftOrientationControl(
  state: ReadonlyToolcraftState,
  entries: readonly ToolcraftOrientationControlEntry[],
): ToolcraftOrientationControlEntry | null {
  const visibleEntries = entries.filter(
    ({ control, section }) =>
      isToolcraftSectionVisible(state, section) &&
      isToolcraftControlVisible(state, control),
  );

  if (visibleEntries.length > 1) {
    throw new Error(
      `Multiple orientationGizmo controls are visible at the same time: ${visibleEntries
        .map(({ id }) => id)
        .join(", ")}. Visibility conditions must select at most one canvas handle.`,
    );
  }

  return visibleEntries[0] ?? null;
}


=== PATH: toolcraft-main\starter\src\app\acceptance\control-layout.ts ===
import type { ResolvedToolcraftAppSchema } from "@/toolcraft/runtime";

import { getToolcraftControlDependencyGroupingErrors } from "./control-layout-dependency-rules";
import { getToolcraftControlEntityGroupingErrors } from "./control-layout-entity-rules";
import { buildToolcraftControlLayoutFacts } from "./control-layout-model";
import {
  getToolcraftControlLayoutSectionHeuristicErrors,
  getToolcraftControlLayoutSectionInvariantErrors,
} from "./control-layout-section-rules";
import type { ToolcraftControlSectionInventoryEntry } from "./types";
import { getToolcraftProductModeTargets } from "./product-mode-intent";

export function getToolcraftControlSectionInvariantErrors(
  schema: ResolvedToolcraftAppSchema,
  sectionInventory: readonly ToolcraftControlSectionInventoryEntry[] = [],
): string[] {
  const facts = buildToolcraftControlLayoutFacts(schema, getToolcraftProductModeTargets(sectionInventory));

  return [
    ...getToolcraftControlLayoutSectionInvariantErrors(facts),
    ...getToolcraftControlDependencyGroupingErrors(facts, sectionInventory),
    ...getToolcraftControlEntityGroupingErrors({ facts, sectionInventory }),
  ];
}

export function getToolcraftControlSectionHeuristicErrors(
  schema: ResolvedToolcraftAppSchema,
): string[] {
  return getToolcraftControlLayoutSectionHeuristicErrors(
    buildToolcraftControlLayoutFacts(schema),
  );
}


=== PATH: toolcraft-main\examples\studio-room\scripts\run-delivery-verification-test-helpers.mjs ===
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import {
  createProtectedRunnerFixture,
  fixtureFunctionalTestName,
  fixturePerformanceTestName,
  readPlaywrightShimEvents,
} from "./run-browser-performance-test-helpers.mjs";
import { getToolcraftCheckpointBundlePath } from "./toolcraft-checkpoint-paths.mjs";

export const functionalTestName = fixtureFunctionalTestName;
export const performanceTestName = fixturePerformanceTestName;

export function createDeliveryFixture(
  playwrightListReport = {
    errors: [],
    suites: [
      {
        specs: [
          {
            tags: [],
            tests: [{ projectName: "" }],
            title: functionalTestName,
          },
          {
            tags: [],
            tests: [{ projectName: "" }],
            title: performanceTestName,
          },
        ],
        title: "app-controls.spec.ts",
      },
    ],
  },
  deliveryCatalog,
) {
  const rootDir = createProtectedRunnerFixture(
    playwrightListReport,
    deliveryCatalog,
  );
  rmSync(path.join(rootDir, "src", "app", "app.test.ts"));
  mkdirSync(path.join(rootDir, "src", "app"), { recursive: true });
  writeFileSync(
    path.join(rootDir, "src", "app", "renderer.ts"),
    "export const renderer = 1;\n",
  );
  writeFileSync(
    path.join(rootDir, "src", "app", "schema.ts"),
    "export const schema = 1;\n",
  );
  writeFileSync(
    path.join(rootDir, "src", "app", "schema.test.ts"),
    "export const schemaTest = true;\n",
  );
  writeFileSync(
    path.join(rootDir, "src", "app", "app-composition.tsx"),
    'export { value } from "../app";\nexport { renderer } from "./renderer";\n',
  );
  writeFileSync(
    path.join(rootDir, "src", "app", "app-schema.ts"),
    'export { schema } from "./schema";\n',
  );
  writeFileSync(
    path.join(rootDir, "src", "app", "app-acceptance-data.ts"),
    "export const acceptanceData = true;\n",
  );
  writeFileSync(
    path.join(rootDir, "src", "app", "app-performance.ts"),
    "export const performance = true;\n",
  );
  writeFileSync(
    path.join(rootDir, "scripts", "record-delivery-event.mjs"),
    [
      'import { appendFile, mkdir } from "node:fs/promises";',
      'import path from "node:path";',
      'const dir = path.join(process.cwd(), ".toolcraft");',
      "await mkdir(dir, { recursive: true });",
      'await appendFile(path.join(dir, "delivery-events.jsonl"), `${JSON.stringify({ event: process.argv[2] })}\\n`);',
      "",
    ].join("\n"),
  );
  writeFileSync(
    path.join(rootDir, "scripts", "check-toolcraft-integrity.mjs"),
    'process.argv[2] = "integrity"; await import("./record-delivery-event.mjs");\n',
  );
  writeFileSync(
    path.join(rootDir, "package.json"),
    `${JSON.stringify({
      name: "toolcraft-delivery-fixture",
      private: true,
      scripts: {
        "ai:check": "node scripts/record-delivery-event.mjs ai-check",
        build: "node scripts/record-delivery-event.mjs build",
        "docs:check": "node scripts/record-delivery-event.mjs docs-check",
        "test:delivery": "node scripts/record-delivery-event.mjs test-delivery",
      },
      type: "module",
    })}\n`,
  );
  return rootDir;
}

export function removeDeliveryFixture(rootDir) {
  rmSync(rootDir, { force: true, recursive: true });
}

export function readDeliveryEvents(rootDir) {
  const eventPath = path.join(rootDir, ".toolcraft", "delivery-events.jsonl");
  try {
    return readFileSync(eventPath, "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line).event);
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

export function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

export function getCompletedFixtureEvents(rootDir, fixtureSelector) {
  return readPlaywrightShimEvents(rootDir).filter(
    (event) =>
      event.event === "completed" && event.fixtureSelector === fixtureSelector,
  );
}

export function assertNoPerformanceAuthority(rootDir) {
  const bundlePath = getToolcraftCheckpointBundlePath(rootDir);
  if (!existsSync(bundlePath)) return;
  const bundle = readJson(bundlePath);
  assert.equal(bundle.performanceBaseline, null);
  assert.equal(bundle.currentPerformance, null);
}

export function installConditionalPlaywrightFailure(rootDir, condition) {
  const fakePlaywrightPath = path.join(
    rootDir,
    "node_modules",
    ".toolcraft-playwright-test-shim",
    "conditional-playwright.mjs",
  );
  writeFileSync(
    fakePlaywrightPath,
    [
      "#!/usr/bin/env node",
      "const args = process.argv.slice(2);",
      `const shouldFail = ${condition};`,
      "process.exitCode = shouldFail ? 1 : 0;",
      "",
    ].join("\n"),
  );
  if (process.platform !== "win32") chmodSync(fakePlaywrightPath, 0o755);
  const configPath = path.join(
    rootDir,
    "node_modules",
    ".toolcraft-playwright-test-shim",
    "config.json",
  );
  const config = readJson(configPath);
  config.realPlaywrightBin = fakePlaywrightPath;
  writeFileSync(configPath, JSON.stringify(config));
}


=== PATH: toolcraft-main\examples\work-with-masks\scripts\toolcraft-feature-verification-plan.test.mjs ===
import assert from "node:assert/strict";
import test from "node:test";

import {
  TOOLCRAFT_FEATURE_VERIFICATION_PLAN_VERSION,
  parseToolcraftFeatureVerificationPlanSource,
  validateToolcraftFeatureVerificationPlan,
} from "./toolcraft-feature-verification-plan.mjs";

const validPlan = () => ({
  acceptanceIds: ["material.layer"],
  scenarios: [
    {
      acceptanceIds: ["material.layer"],
      budget: "standard",
      file: "e2e/product-material.spec.ts",
      testName: "browser: material layer",
    },
  ],
  version: 2,
});

test("normalizes a canonical deeply frozen version-2 plan", () => {
  const validation = validateToolcraftFeatureVerificationPlan(validPlan());

  assert.deepEqual(validation.errors, []);
  assert.deepEqual(validation.plan, validPlan());
  assert.equal(TOOLCRAFT_FEATURE_VERIFICATION_PLAN_VERSION, 2);
  assert.equal(Object.isFrozen(validation.plan), true);
  assert.equal(Object.isFrozen(validation.plan.acceptanceIds), true);
  assert.equal(Object.isFrozen(validation.plan.scenarios), true);
  assert.equal(Object.isFrozen(validation.plan.scenarios[0]), true);
  assert.equal(Object.isFrozen(validation.plan.scenarios[0].acceptanceIds), true);
});

test("sorts scenarios deterministically by exact browser identity", () => {
  const validation = validateToolcraftFeatureVerificationPlan({
    acceptanceIds: ["Alpha", "zeta"],
    scenarios: [
      {
        acceptanceIds: ["zeta"],
        budget: "standard",
        file: "e2e/zeta.spec.ts",
        testName: "browser: zeta",
      },
      {
        acceptanceIds: ["Alpha"],
        budget: "standard",
        file: "e2e/alpha.spec.ts",
        testName: "browser: Alpha",
      },
    ],
    version: 2,
  });

  assert.deepEqual(
    validation.plan.scenarios.map(({ file }) => file),
    ["e2e/alpha.spec.ts", "e2e/zeta.spec.ts"],
  );
});

test("requires exact top-level and scenario keys and version 2", () => {
  for (const [value, pattern] of [
    [null, /must be a plain object/iu],
    [Object.create({ version: 2 }), /must be a plain object/iu],
    [{ ...validPlan(), extra: true }, /unknown fields: extra/iu],
    [{ acceptanceIds: [], scenarios: [] }, /missing required fields: version/iu],
    [{ ...validPlan(), version: 1 }, /version must be 2/iu],
    [
      {
        ...validPlan(),
        scenarios: [{ ...validPlan().scenarios[0], extra: true }],
      },
      /scenario 0.*unknown fields: extra/iu,
    ],
    [
      { ...validPlan(), scenarios: [{ acceptanceIds: ["material.layer"] }] },
      /scenario 0.*missing required fields/iu,
    ],
  ]) {
    assert.match(
      validateToolcraftFeatureVerificationPlan(value).errors.join("\n"),
      pattern,
    );
  }
});

test("requires sorted unique canonical acceptance memberships", () => {
  const symbolArray = ["material.layer"];
  symbolArray[Symbol("hidden")] = true;
  for (const [value, pattern] of [
    [{ ...validPlan(), acceptanceIds: [] }, /acceptanceIds must be non-empty/iu],
    [
      { ...validPlan(), acceptanceIds: ["material.layer", "material.layer"] },
      /acceptanceIds must contain unique/iu,
    ],
    [
      { ...validPlan(), acceptanceIds: [" material.layer"] },
      /acceptanceIds must contain trimmed/iu,
    ],
    [
      { ...validPlan(), acceptanceIds: ["zeta", "Alpha"] },
      /acceptanceIds must be sorted/iu,
    ],
    [{ ...validPlan(), acceptanceIds: symbolArray }, /symbol fields/iu],
    [
      {
        acceptanceIds: ["Alpha", "zeta"],
        scenarios: [
          { ...validPlan().scenarios[0], acceptanceIds: ["zeta", "Alpha"] },
        ],
        version: 2,
      },
      /scenario 0\.acceptanceIds must be sorted/iu,
    ],
  ]) {
    assert.match(
      validateToolcraftFeatureVerificationPlan(value).errors.join("\n"),
      pattern,
    );
  }
});

test("validates scenario file, budget, and title", () => {
  for (const [scenario, pattern] of [
    [{ ...validPlan().scenarios[0], budget: "slow" }, /budget/iu],
    [{ ...validPlan().scenarios[0], file: "app.spec.ts" }, /e2e/iu],
    [{ ...validPlan().scenarios[0], file: "nested/app.spec.ts" }, /e2e/iu],
    [{ ...validPlan().scenarios[0], file: "tests/app.spec.ts" }, /normalized/iu],
    [{ ...validPlan().scenarios[0], file: "e2e/../app.spec.ts" }, /normalized/iu],
    [{ ...validPlan().scenarios[0], testName: " " }, /testName.*non-blank/iu],
  ]) {
    assert.match(
      validateToolcraftFeatureVerificationPlan({
        ...validPlan(),
        scenarios: [scenario],
      }).errors.join("\n"),
      pattern,
    );
  }
});

test("requires an exact acceptance membership partition", () => {
  for (const [value, pattern] of [
    [
      {
        acceptanceIds: ["material.layer", "material.opacity"],
        scenarios: validPlan().scenarios,
        version: 2,
      },
      /material\.opacity.*exactly one scenario/iu,
    ],
    [
      {
        ...validPlan(),
        scenarios: [
          {
            ...validPlan().scenarios[0],
            acceptanceIds: ["material.layer", "material.opacity"],
          },
        ],
      },
      /outside.*material\.opacity/iu,
    ],
    [
      {
        ...validPlan(),
        scenarios: [validPlan().scenarios[0], validPlan().scenarios[0]],
      },
      /material\.layer.*exactly one scenario/iu,
    ],
  ]) {
    assert.match(
      validateToolcraftFeatureVerificationPlan(value).errors.join("\n"),
      pattern,
    );
  }
});

test("rejects conflicting or duplicate browser scenario identities", () => {
  const base = validPlan().scenarios[0];
  for (const [scenarios, pattern] of [
    [
      [base, { ...base, acceptanceIds: ["material.opacity"], file: "e2e/other.spec.ts" }],
      /test name.*different files/iu,
    ],
    [
      [base, { ...base, acceptanceIds: ["material.opacity"], budget: "extended-io" }],
      /identity.*conflicting budgets/iu,
    ],
    [
      [base, { ...base, acceptanceIds: ["material.opacity"] }],
      /duplicate scenario identity/iu,
    ],
  ]) {
    assert.match(
      validateToolcraftFeatureVerificationPlan({
        acceptanceIds: ["material.layer", "material.opacity"],
        scenarios,
        version: 2,
      }).errors.join("\n"),
      pattern,
    );
  }
});

test("parses exactly one validated JSON value", () => {
  const source = JSON.stringify(validPlan());
  assert.deepEqual(parseToolcraftFeatureVerificationPlanSource(source), validPlan());
  assert.deepEqual(
    parseToolcraftFeatureVerificationPlanSource(`\n ${source}\t`),
    validPlan(),
  );

  for (const [sourceValue, pattern] of [
    ["", /exactly one JSON value/iu],
    ["not-json", /valid JSON/iu],
    [`${source}\n${source}`, /exactly one JSON value/iu],
    [JSON.stringify({ ...validPlan(), version: 1 }), /version must be 2/iu],
  ]) {
    assert.throws(
      () => parseToolcraftFeatureVerificationPlanSource(sourceValue),
      pattern,
    );
  }
});


