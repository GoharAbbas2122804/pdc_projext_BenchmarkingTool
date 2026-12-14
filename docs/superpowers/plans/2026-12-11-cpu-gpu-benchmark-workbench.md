# CPU/GPU Benchmark Workbench Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `executing-plans` to carry out this plan. Use `test-driven-development` for each implementation task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the duplicate, misleading benchmark views with one focused workbench and a measured CPU/GPU comparison that clearly distinguishes end-to-end from GPU compute timing.

**Architecture:** Keep the existing Electron/React frontend and Rust/wgpu engine. Add repeated sample summaries and a versioned result contract in Rust; use one normalization helper for new and legacy records across the UI and exports. Keep Sileo and uisfx behind the app's toast and sound controls.

**Tech Stack:** Rust, Rayon, wgpu 24, Electron, React 19, Vite, Tailwind/shadcn, Sileo, uisfx, Node's built-in test runner.

## Global Constraints

- Keep the four paired workloads: matrix multiply, vector add, reduction, and Sobel. CPU-only thread sweeps remain separate.
- Primary GPU comparison is parallel CPU vs GPU end-to-end, including input upload and output readback. Show parallel CPU vs GPU compute as a separate metric; keep sequential CPU as context.
- Default to one warm-up and five measured repetitions. Alternate CPU/GPU order by repetition. Report median and observed min/max; never infer or fabricate samples.
- Exclude pipeline/context initialization and input generation from timings. Record GPU upload, dispatch-to-completion, and readback phases separately.
- Use GPU timestamp queries only when the adapter supports them. Otherwise label dispatch-to-completion as host-observed and do not claim kernel-only speedup.
- A verification result is “Passed” only when verification ran and passed. Skipped verification is “Not checked.”
- Preserve old serialized result fields and interpret records without the new schema as legacy means. Never invent verification or timestamp provenance for legacy records.
- Keep sounds off by default, persist the user's choice, unlock playback only from a trusted gesture, and play cues only for completed outcomes. Honor reduced motion.
- Do not add three-ui, Kowalski, bencho, or other unrelated libraries. Use the existing shadcn/Motion stack; use Sileo and uisfx as approved.
- Keep `package-lock.json` and `bun.lock` synchronized. Do not commit: this workspace is not a Git repository.

## Interfaces

Version 2 `BenchmarkPoint` adds:

```text
schema_version = 2
sample_count
cpu_seq_median_ms / cpu_seq_min_ms / cpu_seq_max_ms
cpu_par_median_ms / cpu_par_min_ms / cpu_par_max_ms
gpu_compute_median_ms / gpu_compute_min_ms / gpu_compute_max_ms
gpu_compute_source = gpu_timestamp | host_observed
gpu_dispatch_host_median_ms / gpu_dispatch_host_min_ms / gpu_dispatch_host_max_ms
gpu_upload_median_ms / gpu_upload_min_ms / gpu_upload_max_ms
gpu_readback_median_ms / gpu_readback_min_ms / gpu_readback_max_ms
gpu_end_to_end_median_ms / gpu_end_to_end_min_ms / gpu_end_to_end_max_ms
cpu_par_speedup_total
cpu_par_speedup_compute (null unless gpu_compute_source is gpu_timestamp)
verification_performed
```

`cpu_par_speedup_total` is parallel-CPU median divided by GPU end-to-end median. `cpu_par_speedup_compute` is parallel-CPU median divided by GPU timestamp median. Keep existing mean-valued fields and their old semantics for API/record compatibility; new UI surfaces use v2 medians, while legacy surfaces use old means with an explicit “Legacy mean” label. Do not display a verification difference when verification did not run.

## Task 1: Add CPU Sample Summaries and Input Validation

**Files:** `engine/src/cpu_bench.rs`, `engine/src/pdc_extra.rs`, `engine/src/main.rs`

- [ ] Add failing tests for median/min/max summaries with odd and even sample counts, one sample, empty/non-finite samples, workload size bounds, and overflow-safe size validation.
- [ ] Run `cd engine && cargo test`; confirm the new tests fail for the missing summary/validation behavior.
- [ ] Add a `TimingSummary::from_samples` helper that rejects empty, negative, or non-finite samples and reports median/min/max.
- [ ] Add shared workload-size validation before allocation: minimum 1; caps of 10,000,000 elements for vector add/reduction, 1,024 for matrix multiply, and 2,048 for Sobel. Use checked arithmetic for derived lengths.
- [ ] Add a reusable CPU runner for sequential and parallel samples. Keep `run_cpu_benchmark` and its existing mean-valued fields compatible by deriving them from samples.
- [ ] Run `cd engine && cargo test`; confirm summary, validation, and existing CPU benchmark tests pass.

## Task 2: Measure GPU Samples and Version the Benchmark Result

**Files:** `engine/src/gpu_bench.rs`, `engine/src/pdc_extra.rs`, `engine/src/main.rs`

- [ ] Add failing tests for result serialization, timestamp-source selection, compute-speedup eligibility, skipped/passed/failed verification, null verification differences when skipped, and the five-repetition default.
- [ ] Run `cd engine && cargo test`; confirm the new contract tests fail before implementation.
- [ ] Add a reusable GPU runner that separates upload, host-observed dispatch-to-completion, readback, and end-to-end samples; exclude setup and input generation.
- [ ] Validate GPU buffer sizes against the adapter's buffer/storage-binding limits before allocation, in addition to shared workload caps.
- [ ] Request/query GPU timestamps only when supported. Use host-observed dispatch-to-completion otherwise, set `gpu_compute_source` accordingly, and leave compute-only speedup null for fallback timing.
- [ ] Update the combined benchmark to warm up once, collect five samples by default, alternate CPU/GPU execution order, and summarize each metric with median and range.
- [ ] Set `verification_performed` only when checking ran; set `verified` true only after a performed, successful comparison. Emit no verification difference when checking was skipped. Keep legacy mean-valued fields and semantics.
- [ ] Update GPU comparison and size-sweep paths to use the same validated runner and v2 medians. Keep CPU-only thread sweep separate.
- [ ] Set five measured repetitions as the CLI default for paired benchmark, GPU comparison, and workload-size sweep commands. Preserve explicit user-provided counts.
- [ ] Run `cd engine && cargo test`; confirm timing-source, verification, serialization, defaults, and existing engine tests pass.

## Task 3: Normalize Legacy Results and Correct Every Export

**Files:** `app/src/utils/benchmark.js`, `app/src/utils/benchmark.test.mjs`, `app/src/utils/export.js`, `app/src/utils/export.test.mjs`, `app/src/components/HistoryTab.jsx`, `app/src/components/CompareResults.jsx`, `app/src/components/SweepTab.jsx`, `app/src/App.jsx`

- [ ] Add failing Node tests for v2 median selection, legacy mean fallback, timestamp-source labels, and “Not checked” verification when verification did not run or is absent.
- [ ] Run `cd app && node --test src/utils/benchmark.test.mjs src/utils/export.test.mjs`; confirm new tests fail before implementation.
- [ ] Add a typed-by-contract normalization helper that returns displayed CPU/GPU values, statistic label, sample count, speedups, timing source, and verification state without fabricating missing data.
- [ ] Update history and saved-run comparisons to use the primary parallel-CPU vs GPU end-to-end metric and explicit labels. Keep compute-only speedup separate and only show it for timestamp-backed measurements.
- [ ] Update sweep crossover and charts to use v2 medians; label legacy records and retain CPU-only thread-sweep semantics.
- [ ] Update CSV and Markdown exports and PDF summaries to identify baseline, statistic, timing source, sample range, and verification state. Keep JSON export lossless.
- [ ] Run `cd app && node --test src/utils/benchmark.test.mjs src/utils/export.test.mjs`; confirm v2 and legacy cases pass.

## Task 4: Replace Sonner with Sileo and Add Opt-In Sound

**Files:** `app/package.json`, `app/package-lock.json`, `app/bun.lock`, `app/src/components/ui/toaster.jsx`, `app/src/components/ui/use-toast.js`, `app/src/lib/ui-sfx.js`, `app/src/App.jsx`, `app/src/components/BenchTab.jsx`, `app/src/components/SweepTab.jsx`, `app/src/components/StressTab.jsx`

- [ ] Add Sileo and uisfx, remove Sonner if no other usage remains, and synchronize both lockfiles using the project package managers.
- [ ] Replace the toaster with Sileo. Normalize the existing `toast(title, { description, type, duration })` call shape so descriptions and durations reach the toast.
- [ ] Add one shared uisfx instance with sounds disabled by default and a persistent preference. Unlock only from the user's sound-toggle gesture; do not play cues before unlock or when muted.
- [ ] Add an accessible, persistent sound toggle. Connect success/error cues only to completed benchmark outcomes; keep cancellation and pending states silent.
- [ ] Keep feedback non-blocking and honor reduced-motion preferences.
- [ ] Run the targeted frontend tests from Task 3 and `cd app && npm run build`; resolve any integration or lockfile errors.

## Task 5: Consolidate the App into One Minimal Workbench

**Files:** `app/src/App.jsx`, `app/src/components/BenchTab.jsx`, `app/src/components/CommandPalette.jsx`, `app/src/components/CpuGpuTab.jsx`, `app/src/components/SpeedMetricsCard.jsx`, `app/src/components/HardwareLeaderboard.jsx`, `app/src/components/MarketFeatures.jsx`

- [ ] Replace the duplicate benchmark navigation/routes with one “Benchmark” workbench. Map old command-palette benchmark actions to the single route.
- [ ] Redesign `BenchTab` around one selected workload, validated size controls, one primary run action, concise progress, and a result summary. Show no chart or sample values before a real run.
- [ ] Lead with parallel CPU vs GPU end-to-end; show compute comparison separately with timing provenance; retain sequential CPU as context.
- [ ] Show median, observed min/max, sample count, adapter/CPU information, and truthful verification state. Surface unavailable GPU/timestamp states without claiming success or kernel-only speedup.
- [ ] Preserve full-suite and multi-GPU comparison actions as secondary/advanced controls rather than removing functionality.
- [ ] Remove the duplicate `CpuGpuTab` and dashboard-only visual components after confirming they have no remaining callers.
- [ ] Run `cd app && npm run build`; fix React, route, and type integration errors.

## Task 6: Verify the Complete User Flow

**Files:** Existing files only; no new test framework.

- [ ] Run `cd engine && cargo test`.
- [ ] Run `cd app && node --test src/utils/benchmark.test.mjs src/utils/export.test.mjs`.
- [ ] Run `cd app && npm run build`.
- [ ] Exercise the workbench at narrow and desktop widths. Confirm empty state has no fabricated values, labels remain readable, keyboard controls work, and reduced-motion mode remains usable.
- [ ] Run one real paired benchmark when a GPU adapter is available. Confirm end-to-end includes transfer time, compute source matches adapter capability, and skipped verification never says “Passed.”
- [ ] Inspect the final diff and lockfiles for unrelated changes.

## Risks and Review Focus

- **Timestamp support varies by adapter.** Verify the explicit host-observed fallback and ensure it never enables a kernel-only speedup claim.
- **Legacy records lack provenance and verification state.** They must remain readable but must display legacy statistics and “Not checked.”
- **Sileo may install a separate Motion 12 copy** alongside the app's Motion 15 dependency. Check the resolved lockfile and build; do not upgrade or replace the app's existing Motion dependency speculatively.
- **GPU setup can fail on machines without a compatible adapter.** Preserve clear errors; never emit success sounds or completed-looking metrics after failure.
- **Size limits prevent invalid and dangerous allocations.** Validate before allocating CPU or GPU buffers and test boundary values.
