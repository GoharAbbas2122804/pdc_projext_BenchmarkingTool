# CPU/GPU Benchmark Workbench Design

**Status:** Approved  
**Date:** 2026-12-11

## Intent

Turn Vectra into a clear desktop workbench for comparing CPU and GPU performance in a PDC course project. Keep the existing Electron/React shell and Rust/wgpu engine. Make the measured result understandable to first-time users without hiding the timing details needed to inspect it. Use concise toast notifications and optional, muted-by-default sound cues for benchmark outcomes.

The user selected a focused workbench, all four existing matched workloads, both end-to-end and compute-only comparisons, and the balanced benchmark approach. The main verdict compares parallel CPU execution with GPU end-to-end time. The secondary comparison uses parallel CPU time and GPU compute time.

## Current State

- The Electron app uses React and Vite. Its Rust engine uses Rayon for CPU work and wgpu 24 for GPU compute.
- Matrix multiplication, vector addition, reduction, and Sobel filtering have both CPU and GPU implementations. Sort, scheduling, MapReduce, and CPU-Z features are CPU-only and remain separate.
- Benchmark results include CPU sequential/parallel time and GPU upload, dispatch, readback, and summed total time. The engine verifies output against a CPU reference when verification is enabled.
- Timings are currently arithmetic means. CPU work runs before GPU work. GPU `kernel_ms` uses host wall time around dispatch and a blocking device wait, not a GPU timestamp.
- If verification is disabled, the engine currently emits `verified: true`. Different screens also use different CPU baselines, and the dashboard displays sample chart values before any run.
- Local UI research matched Minimalism & Swiss Style to a desktop tool. Its generic hero/CTA layout did not fit this task-first workbench. The React search found keyboard-focus and accessible-query guidance after one narrower retry.
- The app uses locally composed shadcn components, Motion, GSAP, and a Sonner toast wrapper. A 21st.dev catalog search was blocked by CLI authentication; the user chose not to sign in and approved reusing existing components.

## Goals

- Consolidate the dashboard and CPU/GPU comparison into one focused workbench.
- Let users select one of the four matched workloads, choose a size preset, run it, and understand the result without reading benchmark jargon.
- Lead with parallel CPU versus GPU end-to-end time, including transfers and readback.
- Show parallel CPU versus GPU compute-only time separately. Keep sequential CPU time as useful context, not as the primary verdict.
- Report repeated measurements with a median and observed range. Identify timing methods and whether correctness verification ran.
- Remove fabricated chart and leaderboard values. Show real hardware information or a clear empty state.
- Replace the Sonner wrapper with Sileo for toasts. Add uisfx outcome sounds only when the user explicitly enables sound; persist the preference.
- Preserve existing history and CPU-only PDC features.

## Non-Goals

- Add GPU implementations for CPU-only workloads.
- Replace Electron, React, Rust, Rayon, or wgpu.
- Add a benchmark framework or a new general-purpose component library.
- Automatically change CPU governors, process priority, power settings, or other system configuration.
- Build a reference-lab feature set with raw sample storage, load detection, or multi-session analysis.
- Add sound on hover, continuous work loops, or any audio-only status feedback.

## Approaches

1. **UI-only cleanup — rejected.** It is the smallest change, but would leave misleading timing labels, unstable averages, and the verification-status bug.
2. **Balanced suite — selected.** Keep the four existing CPU/GPU workload pairs. Correct the result contract and measurement summaries, label GPU timing sources, and unify the benchmark UI. Use Sileo for the existing notification role and uisfx for optional semantic outcome sounds. Add no benchmark framework or general-purpose component library.
3. **Reference-grade harness — deferred.** Add raw sample distributions, system-load warnings, and richer run diagnostics. It offers deeper analysis but adds code, longer runs, and UI complexity that the user did not request.

## Measurement Design

- Use the same pre-generated inputs for CPU and GPU. Exclude input generation, GPU adapter/device creation, and pipeline creation from timed execution. State that results represent warmed execution, not cold-start latency.
- Keep one warm-up run and use five measured repetitions by default. Preserve the existing advanced repeat control. Alternate the order of parallel CPU and GPU runs across repetitions to reduce simple order bias.
- Use `Instant` for CPU wall time. Report the median and minimum/maximum observed time for sequential CPU, parallel CPU, GPU end-to-end, and GPU compute.
- Measure GPU end-to-end directly around buffer preparation, upload, dispatch, synchronization, and readback. Do not derive it by summing component medians.
- Use wgpu timestamp queries for GPU compute time when the adapter supports them. If unsupported, report host-observed dispatch-to-completion time with that exact label. Do not present fallback host time as a pure GPU-kernel measurement or use it for a kernel-only speedup claim.
- Compute the headline speedup as median parallel CPU time divided by median GPU end-to-end time. Compute the secondary speedup from median parallel CPU time divided by GPU compute time only when a GPU timestamp is available.
- Run output verification outside the timed interval. Add an explicit `verification_performed` field. When verification is skipped, set `verified` false and show “Not checked,” not “Passed.”
- Add a measurement schema/version and explicit speedup fields for the parallel-CPU baselines. Preserve existing legacy speedup fields rather than silently changing their meaning.
- Keep old local history. Treat records without the new schema or verification metadata as legacy; do not claim their timing statistic or verification status is known.
- Keep the measured sample count and observed range visible. Explain that background activity, clock changes, and temperature can affect results; do not attempt to control them.
- Use `uisfx` semantic success/error cues only for completed benchmark outcomes. Sound is off by default, starts only after an explicit user gesture, and uses the library's persisted preference setting. Sound never replaces visible result, error, or progress feedback.

## UI Design

- Merge the benchmark dashboard and CPU-vs-GPU arena into one task-first workbench. Keep scaling, stress, CPU-only tests, hardware inspection, and saved history as separate tools.
- Use a quiet neutral surface, strong type hierarchy, a restrained navy/blue/green palette, and a consistent grid. Reuse the current font setup and Lucide icons; add no UI dependency.
- Put workload, size, CPU thread count, repeat count, GPU adapter, and the primary run action together. Keep repeat count and verification controls in an advanced section.
- Show the primary CPU-parallel and GPU end-to-end result side by side, with the verdict and speedup labelled with their exact baselines. Put GPU compute timing, CPU sequential timing, transfer breakdown, sample range, and verification state in secondary details.
- Show progress and errors while a benchmark runs. When no result exists, show instructions and no chart values. Display detected hardware as facts, not rankings or estimated gauges.
- Use Sileo in place of Sonner for outcome and error toasts; keep wording short and avoid duplicate notifications. Use the existing UI primitives and Motion/GSAP rather than importing another component system or animation framework.
- Add a persistent, accessible sound toggle. Use uisfx's `minimal` sound pack, explicit `unlock()` on the first trusted user interaction, and no hover or background-loop cues.
- Keep light/dark themes, visible keyboard focus, semantic labels, and reduced-motion behavior. Preserve readable contrast and do not use color as the only winner indicator.

## Integration and Compatibility

- The Rust result DTO and benchmark orchestration are the source of truth for timing and verification.
- Sileo becomes the single toast implementation. uisfx owns only user-enabled outcome sound feedback and preference persistence.
- Update the dashboard/arena consumers and shared metric components to use the explicit parallel-CPU speedup fields.
- Update saved-result, run-comparison, sweep, CSV/JSON/Markdown, and PDF views to label baselines and timing methods consistently.
- Keep the old result fields so existing exports and saved records remain readable. New result fields are additive. Handle legacy saved records without inventing measurement or verification metadata.
- Do not remove the CPU-only screens or alter their measurements.

## Success Criteria

- Each selected workload compares the same algorithm and inputs on both devices.
- The primary verdict uses parallel CPU versus GPU end-to-end medians and names both baselines.
- GPU compute is labeled as a hardware timestamp or host-observed fallback. Fallback timing never appears as a pure kernel claim.
- Verification can only show “Passed” after a check ran and passed; skipped checks show “Not checked.”
- No sample result appears before a real run. Existing saved history remains available and is identified as legacy when needed.
- The focused workbench works at the app's supported desktop window sizes and remains keyboard-usable.
- Sound remains off until enabled and unlocked by an explicit user gesture. Toasts and result feedback remain understandable with sound muted.
- Rust tests cover summary statistics and verification states. Existing export tests cover the updated result shape. Build and test using the project's existing commands.

## Constraints and Risks

- GPU timestamp support varies by adapter and backend. The fallback must remain explicit and cannot support a kernel-only speedup claim.
- Benchmark results remain sensitive to system load, clock behavior, and temperature. Repeated samples reduce some noise but do not make results laboratory-grade.
- Historical results lack enough metadata to reconstruct their statistic, timing method, or whether verification ran. Preserve them and label unknown details as legacy.
- Sound can be disruptive in a desktop benchmarking tool. Keep it disabled by default, limit it to completion/error, and expose an accessible persistent control.
- Sileo and uisfx are the only new runtime packages. Do not add three-ui, Kowalski, or Animos dependencies.
- The project directory is not a Git repository, so this design cannot be committed here.

## Research

- Google Benchmark documents separate warm-up and repetition controls: <https://github.com/google/benchmark/blob/main/docs/user_guide.md#timing-and-repetition-control>
- Google Benchmark documents common variance sources, including CPU scaling, scheduling, SMT, caches, and NUMA: <https://github.com/google/benchmark/blob/main/docs/reducing_variance.md>
- The wgpu 24 `ComputePassDescriptor` documents compute-pass timestamp writes and the `TIMESTAMP_QUERY` feature requirement: <https://docs.rs/wgpu/24.0.0/wgpu/struct.ComputePassDescriptor.html>
- Sileo's React setup and toast API: <https://sileo.aaryan.design/docs> and <https://github.com/hiaaryan/sileo>
- uisfx's semantic cues, unlock requirement, persisted preference API, and accessibility rules: <https://uisfx.com> and <https://github.com/romainsimon/uisfx>
- Bencho is a CLI marker-based process benchmark, not an in-app Rust benchmark runtime: <https://www.npmjs.com/package/bencho>
- `three-ui` requires React 16 and Material UI 4; `kowalski` is a React 16-era analytics/table bundle. Neither matches this app's React 19/shadcn stack.
- Animos is a showcase-template site, not a component/animation package: <https://animos.app>
- The 21st.dev search command returned HTTP 401. The user chose to proceed with current shadcn/Motion components without catalog login.

## Builder Decisions

- Choose exact result field names and preserve compatibility with old local history.
- Choose supported maximum sizes and validate invalid or unsafe custom inputs.
- Implement timestamp query capability checks for the installed wgpu version and label fallback measurements.
- Keep the existing CPU-only test suite and add focused tests for the changed result contract.
- Adapt the existing `useToast` call shape to Sileo without duplicating toast state or notifications.
- Initialize and clean up one uisfx player, use its Electron-compatible storage adapter if needed, and connect only benchmark success/failure actions.
- Reuse current shadcn components; do not install three-ui, Bencho, or Kowalski. Treat Animos as a reference site only.
