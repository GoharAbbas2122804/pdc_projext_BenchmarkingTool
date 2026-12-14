use crate::cpu_bench::{
    CpuBenchmarkRunner, TaskKind, TimingSummary, max_abs_diff, prepare_inputs,
    run_cpu_benchmark,
};
use crate::gpu_bench::{
    GpuBenchmarkRunner, GpuComputeSource, GpuRunResult, run_gpu_benchmark,
    summarize_gpu_samples,
};
use crate::telemetry::{TelemetryDto, snapshot_telemetry};
use rayon::prelude::*;
use serde::Serialize;
use std::collections::HashMap;
use std::env;
use std::io::{self, Read, Write};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};
use sysinfo::System;

pub fn emit_ndjson<T: Serialize>(msg: &T) {
    if let Ok(line) = serde_json::to_string(msg) {
        let mut out = io::stdout().lock();
        let _ = writeln!(out, "{line}");
        let _ = out.flush();
    }
}

#[derive(Serialize, Clone)]
pub struct SobelPreview {
    pub dim: usize,
    pub input: Vec<u8>,
    pub output: Vec<u8>,
}

#[derive(Serialize, Clone)]
pub struct BenchmarkPoint {
    pub task: String,
    pub size: usize,
    pub threads: usize,
    pub adapter_name: String,
    pub cpu_seq_ms: f64,
    pub cpu_par_ms: f64,
    pub gpu_upload_ms: f64,
    pub gpu_kernel_ms: f64,
    pub gpu_readback_ms: f64,
    pub gpu_total_ms: f64,
    pub cpu_speedup: f64,
    pub cpu_efficiency_pct: f64,
    pub gpu_speedup_total: f64,
    pub gpu_speedup_kernel: f64,
    pub gflops: f64,
    pub bandwidth_gb_s: f64,
    pub bottleneck: String,
    pub max_abs_diff: f32,
    pub verification_max_abs_diff: Option<f32>,
    pub verified: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview: Option<SobelPreview>,
    pub schema_version: u32,
    pub sample_count: usize,
    pub cpu_seq_median_ms: f64,
    pub cpu_seq_min_ms: f64,
    pub cpu_seq_max_ms: f64,
    pub cpu_par_median_ms: f64,
    pub cpu_par_min_ms: f64,
    pub cpu_par_max_ms: f64,
    pub gpu_compute_median_ms: f64,
    pub gpu_compute_min_ms: f64,
    pub gpu_compute_max_ms: f64,
    pub gpu_compute_source: GpuComputeSource,
    pub gpu_dispatch_host_median_ms: f64,
    pub gpu_dispatch_host_min_ms: f64,
    pub gpu_dispatch_host_max_ms: f64,
    pub gpu_upload_median_ms: f64,
    pub gpu_upload_min_ms: f64,
    pub gpu_upload_max_ms: f64,
    pub gpu_readback_median_ms: f64,
    pub gpu_readback_min_ms: f64,
    pub gpu_readback_max_ms: f64,
    pub gpu_end_to_end_median_ms: f64,
    pub gpu_end_to_end_min_ms: f64,
    pub gpu_end_to_end_max_ms: f64,
    pub cpu_par_speedup_total: f64,
    pub cpu_par_speedup_compute: Option<f64>,
    pub verification_performed: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct VerificationResult {
    performed: bool,
    verified: bool,
    max_abs_diff: Option<f32>,
}

fn verify_output(
    enabled: bool,
    expected: &[f32],
    actual: &[f32],
    tolerance: f32,
) -> VerificationResult {
    if !enabled {
        return VerificationResult {
            performed: false,
            verified: false,
            max_abs_diff: 0.0,
            verification_max_abs_diff: None,
        };
    }

    if expected.len() != actual.len()
        || !tolerance.is_finite()
        || tolerance < 0.0
        || expected.iter().chain(actual).any(|value| !value.is_finite())
    {
        return VerificationResult {
            performed: true,
            verified: false,
            max_abs_diff: None,
        };
    }

    let difference = max_abs_diff(expected, actual);
    if !difference.is_finite() {
        return VerificationResult {
            performed: true,
            verified: false,
            max_abs_diff: None,
        };
    }

    VerificationResult {
        performed: true,
        verified: difference <= tolerance,
        max_abs_diff: Some(difference),
    }
}

fn compute_only_speedup(
    cpu_parallel: TimingSummary,
    gpu_compute: TimingSummary,
    source: GpuComputeSource,
) -> Option<f64> {
    (source == GpuComputeSource::GpuTimestamp)
        .then(|| cpu_parallel.median_ms / gpu_compute.median_ms.max(1e-9))
}

fn benchmark_point_from_samples(
    task: TaskKind,
    size: usize,
    threads: usize,
    cpu_seq_samples: &[f64],
    cpu_par_samples: &[f64],
    cpu_reference: &[f32],
    gpu: GpuRunResult,
    verify: bool,
    inputs: &crate::cpu_bench::CpuBenchData,
) -> Result<BenchmarkPoint, String> {
    if cpu_seq_samples.len() != gpu.sample_count || cpu_par_samples.len() != gpu.sample_count {
        return Err("CPU and GPU sample counts do not match".to_string());
    }

    let cpu_seq_timing = TimingSummary::from_samples(cpu_seq_samples)?;
    let cpu_par_timing = TimingSummary::from_samples(cpu_par_samples)?;
    let verification = verify_output(
        verify,
        cpu_reference,
        &gpu.output,
        match task {
            TaskKind::Reduce => {
                cpu_reference.first().copied().unwrap_or(1.0).abs().max(1.0) * 5e-4
            }
            TaskKind::MatMul => (size as f32) * 1e-4 + 1e-2,
            _ => 1e-3,
        },
    );
    let mean = |samples: &[f64]| samples.iter().sum::<f64>() / gpu.sample_count as f64;
    let cpu_seq_ms = mean(cpu_seq_samples);
    let cpu_par_ms = mean(cpu_par_samples);
    let cpu_speedup = cpu_seq_ms / cpu_par_ms.max(1e-9);
    let cpu_efficiency_pct = (cpu_speedup / threads.max(1) as f64) * 100.0;
    let gpu_speedup_total = cpu_seq_ms / gpu.total_ms.max(1e-9);
    let gpu_speedup_kernel = cpu_seq_ms / gpu.kernel_ms.max(1e-9);
    let (gflops, bandwidth_gb_s, bottleneck) = compute_roofline(task, size, gpu.kernel_ms);
    let preview = if task == TaskKind::Sobel && !gpu.output.is_empty() {
        Some(SobelPreview {
            dim: 64,
            input: downsample_gray(&inputs.a, size, 64, 255.0),
            output: downsample_gray(&gpu.output, size, 64, 90.0),
        })
    } else {
        None
    };

    Ok(BenchmarkPoint {
        task: task.as_str().to_string(),
        size,
        threads,
        adapter_name: gpu.adapter_name,
        cpu_seq_ms,
        cpu_par_ms,
        gpu_upload_ms: gpu.upload_ms,
        gpu_kernel_ms: gpu.kernel_ms,
        gpu_readback_ms: gpu.readback_ms,
        gpu_total_ms: gpu.total_ms,
        cpu_speedup,
        cpu_efficiency_pct,
        gpu_speedup_total,
        gpu_speedup_kernel,
        gflops,
        bandwidth_gb_s,
        bottleneck,
        max_abs_diff: verification.max_abs_diff.unwrap_or(0.0),
        verification_max_abs_diff: verification.max_abs_diff,
        verified: verification.verified,
        preview,
        schema_version: 2,
        sample_count: gpu.sample_count,
        cpu_seq_median_ms: cpu_seq_timing.median_ms,
        cpu_seq_min_ms: cpu_seq_timing.min_ms,
        cpu_seq_max_ms: cpu_seq_timing.max_ms,
        cpu_par_median_ms: cpu_par_timing.median_ms,
        cpu_par_min_ms: cpu_par_timing.min_ms,
        cpu_par_max_ms: cpu_par_timing.max_ms,
        gpu_compute_median_ms: gpu.compute_timing.median_ms,
        gpu_compute_min_ms: gpu.compute_timing.min_ms,
        gpu_compute_max_ms: gpu.compute_timing.max_ms,
        gpu_compute_source: gpu.compute_source,
        gpu_dispatch_host_median_ms: gpu.dispatch_host_timing.median_ms,
        gpu_dispatch_host_min_ms: gpu.dispatch_host_timing.min_ms,
        gpu_dispatch_host_max_ms: gpu.dispatch_host_timing.max_ms,
        gpu_upload_median_ms: gpu.upload_timing.median_ms,
        gpu_upload_min_ms: gpu.upload_timing.min_ms,
        gpu_upload_max_ms: gpu.upload_timing.max_ms,
        gpu_readback_median_ms: gpu.readback_timing.median_ms,
        gpu_readback_min_ms: gpu.readback_timing.min_ms,
        gpu_readback_max_ms: gpu.readback_timing.max_ms,
        gpu_end_to_end_median_ms: gpu.end_to_end_timing.median_ms,
        gpu_end_to_end_min_ms: gpu.end_to_end_timing.min_ms,
        gpu_end_to_end_max_ms: gpu.end_to_end_timing.max_ms,
        cpu_par_speedup_total: cpu_par_timing.median_ms
            / gpu.end_to_end_timing.median_ms.max(1e-9),
        cpu_par_speedup_compute: compute_only_speedup(
            cpu_par_timing,
            gpu.compute_timing,
            gpu.compute_source,
        ),
        verification_performed: verification.performed,
    })
}

#[cfg(test)]
mod tests {
    use super::{
        BenchmarkPoint, VerificationResult, compute_only_speedup, run_compare_gpus,
        verify_output,
    };
    use crate::gpu_bench::GpuComputeSource;
    use crate::cpu_bench::{TaskKind, TimingSummary};

    fn sample_point() -> BenchmarkPoint {
        BenchmarkPoint {
            task: "vec_add".to_string(),
            size: 16,
            threads: 4,
            adapter_name: "test adapter".to_string(),
            cpu_seq_ms: 9.0,
            cpu_par_ms: 4.0,
            gpu_upload_ms: 1.0,
            gpu_kernel_ms: 3.0,
            gpu_readback_ms: 1.0,
            gpu_total_ms: 5.0,
            cpu_speedup: 2.25,
            cpu_efficiency_pct: 56.25,
            gpu_speedup_total: 1.8,
            gpu_speedup_kernel: 3.0,
            gflops: 0.0,
            bandwidth_gb_s: 0.0,
            bottleneck: "Memory-Bound".to_string(),
            max_abs_diff: 0.0,
            verification_max_abs_diff: None,
            verified: false,
            preview: None,
            schema_version: 2,
            sample_count: 5,
            cpu_seq_median_ms: 9.0,
            cpu_seq_min_ms: 8.0,
            cpu_seq_max_ms: 10.0,
            cpu_par_median_ms: 4.0,
            cpu_par_min_ms: 3.0,
            cpu_par_max_ms: 5.0,
            gpu_compute_median_ms: 3.0,
            gpu_compute_min_ms: 2.0,
            gpu_compute_max_ms: 4.0,
            gpu_compute_source: GpuComputeSource::HostObserved,
            gpu_dispatch_host_median_ms: 3.0,
            gpu_dispatch_host_min_ms: 2.0,
            gpu_dispatch_host_max_ms: 4.0,
            gpu_upload_median_ms: 1.0,
            gpu_upload_min_ms: 0.8,
            gpu_upload_max_ms: 1.2,
            gpu_readback_median_ms: 1.0,
            gpu_readback_min_ms: 0.8,
            gpu_readback_max_ms: 1.2,
            gpu_end_to_end_median_ms: 6.0,
            gpu_end_to_end_min_ms: 5.0,
            gpu_end_to_end_max_ms: 7.0,
            cpu_par_speedup_total: 4.0 / 6.0,
            cpu_par_speedup_compute: None,
            verification_performed: false,
        }
    }

    #[test]
    fn compute_only_speedup_requires_gpu_timestamps() {
        let cpu = TimingSummary {
            median_ms: 5.0,
            min_ms: 4.0,
            max_ms: 6.0,
        };
        let gpu = TimingSummary {
            median_ms: 2.0,
            min_ms: 1.0,
            max_ms: 3.0,
        };

        assert_eq!(
            compute_only_speedup(cpu, gpu, GpuComputeSource::HostObserved),
            None
        );
        assert_eq!(
            compute_only_speedup(cpu, gpu, GpuComputeSource::GpuTimestamp),
            Some(2.5)
        );
    }

    #[test]
    fn output_verification_distinguishes_skipped_passed_and_failed() {
        let skipped = verify_output(false, &[1.0], &[2.0], 0.1);
        assert_eq!(
            skipped,
            VerificationResult {
                performed: false,
                verified: false,
                max_abs_diff: None,
            }
        );

        let passed = verify_output(true, &[1.0], &[1.05], 0.1);
        assert_eq!(passed.performed, true);
        assert_eq!(passed.verified, true);
        assert!((passed.max_abs_diff.unwrap() - 0.05).abs() < 1e-6);

        let failed = verify_output(true, &[1.0], &[1.5], 0.1);
        assert_eq!(failed.performed, true);
        assert_eq!(failed.verified, false);
        assert_eq!(failed.max_abs_diff, Some(0.5));

        let invalid = verify_output(true, &[1.0], &[f32::NAN], 0.1);
        assert_eq!(invalid.performed, true);
        assert_eq!(invalid.verified, false);
        assert_eq!(invalid.max_abs_diff, None);

        let overflow = verify_output(true, &[f32::MAX], &[-f32::MAX], 0.1);
        assert_eq!(overflow.performed, true);
        assert_eq!(overflow.verified, false);
        assert_eq!(overflow.max_abs_diff, None);
    }

    #[test]
    fn v2_result_serializes_provenance_without_changing_legacy_speedups() {
        let point = sample_point();
        let value = serde_json::to_value(point).unwrap();
        assert_eq!(value["schema_version"], 2);
        assert_eq!(value["sample_count"], 5);
        assert_eq!(value["gpu_compute_source"], "host_observed");
        assert!(value["cpu_par_speedup_compute"].is_null());
        assert_eq!(value["cpu_par_speedup_total"], 4.0 / 6.0);
        assert_eq!(value["gpu_speedup_total"], 1.8);
        assert_eq!(value["verification_performed"], false);
        assert_eq!(value["verified"], false);
        assert_eq!(value["max_abs_diff"], 0.0);
        assert!(value["verification_max_abs_diff"].is_null());
    }

    #[test]
    fn gpu_comparison_rejects_empty_adapter_selection() {
        assert!(run_compare_gpus(TaskKind::VecAdd, 0, 1, 0, 1, Vec::new()).is_err());
    }
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum NdjsonEvent<T: Serialize> {
    Progress {
        current: usize,
        total: usize,
        message: String,
        point: Option<BenchmarkPoint>,
    },
    Result {
        data: T,
    },
}

fn downsample_gray(buf: &[f32], n: usize, target: usize, scale: f32) -> Vec<u8> {
    let mut out = Vec::with_capacity(target * target);
    for r in 0..target {
        let sr = (r * n) / target;
        for c in 0..target {
            let sc = (c * n) / target;
            let v = (buf[sr * n + sc] * scale).clamp(0.0, 255.0) as u8;
            out.push(v);
        }
    }
    out
}

fn compute_roofline(task: TaskKind, size: usize, kernel_ms: f64) -> (f64, f64, String) {
    let sec = (kernel_ms / 1000.0).max(1e-9);
    let n = size as f64;
    let (ops, bytes, bottleneck) = match task {
        TaskKind::VecAdd => (n, 12.0 * n, "Memory-Bound"),
        TaskKind::Reduce => (2.0 * n, 8.0 * n, "Memory-Bound"),
        TaskKind::MatMul => (2.0 * n * n * n, 12.0 * n * n, "Compute-Bound"),
        TaskKind::Sobel => (18.0 * n * n, 8.0 * n * n, "Memory-Bound"),
    };
    (ops / (sec * 1e9), bytes / (sec * 1e9), bottleneck.to_string())
}

pub fn run_combined_benchmark(
    task: TaskKind,
    size: usize,
    threads: usize,
    warmup: usize,
    iterations: usize,
    adapter_index: Option<usize>,
    verify: bool,
) -> Result<BenchmarkPoint, String> {
    let inputs = prepare_inputs(task, size)?;
    let cpu_runner = CpuBenchmarkRunner::new(task, size, threads, &inputs)?;
    let gpu_runner = GpuBenchmarkRunner::new(task, size, adapter_index, &inputs)?;

    for _ in 0..warmup {
        let _ = cpu_runner.run_sequential();
        let _ = cpu_runner.run_parallel();
        let _ = gpu_runner.run_sample()?;
    }

    let sample_count = iterations.max(1);
    let mut cpu_seq_samples = Vec::with_capacity(sample_count);
    let mut cpu_par_samples = Vec::with_capacity(sample_count);
    let mut cpu_reference = Vec::new();
    let mut gpu_samples = Vec::with_capacity(sample_count);

    for index in 0..sample_count {
        if index % 2 == 0 {
            let sequential = cpu_runner.run_sequential();
            cpu_seq_samples.push(sequential.elapsed_ms);
            if index == 0 {
                cpu_reference = sequential.output;
            }

            let parallel = cpu_runner.run_parallel();
            cpu_par_samples.push(parallel.elapsed_ms);
            gpu_samples.push(gpu_runner.run_sample()?);
        } else {
            gpu_samples.push(gpu_runner.run_sample()?);
            let sequential = cpu_runner.run_sequential();
            cpu_seq_samples.push(sequential.elapsed_ms);
            let parallel = cpu_runner.run_parallel();
            cpu_par_samples.push(parallel.elapsed_ms);
        }
    }

    let gpu = summarize_gpu_samples(
        gpu_runner.adapter_name().to_string(),
        gpu_runner.compute_source(),
        gpu_samples,
    )?;
    benchmark_point_from_samples(
        task,
        size,
        threads,
        &cpu_seq_samples,
        &cpu_par_samples,
        &cpu_reference,
        gpu,
        verify,
        &inputs,
    )
}

pub fn run_compare_gpus(
    task: TaskKind,
    size: usize,
    threads: usize,
    warmup: usize,
    iterations: usize,
    adapters: Vec<usize>,
) -> Result<Vec<BenchmarkPoint>, String> {
    if adapters.is_empty() {
        return Err("At least one GPU adapter must be selected".to_string());
    }

    let inputs = prepare_inputs(task, size)?;
    let cpu_runner = CpuBenchmarkRunner::new(task, size, threads, &inputs)?;
    let gpu_runners = adapters
        .into_iter()
        .map(|adapter| GpuBenchmarkRunner::new(task, size, Some(adapter), &inputs))
        .collect::<Result<Vec<_>, _>>()?;

    for _ in 0..warmup {
        let _ = cpu_runner.run_sequential();
        let _ = cpu_runner.run_parallel();
        for runner in &gpu_runners {
            let _ = runner.run_sample()?;
        }
    }

    let sample_count = iterations.max(1);
    let mut cpu_seq_samples = Vec::with_capacity(sample_count);
    let mut cpu_par_samples = Vec::with_capacity(sample_count);
    let mut cpu_reference = Vec::new();
    let mut gpu_samples = (0..gpu_runners.len())
        .map(|_| Vec::with_capacity(sample_count))
        .collect::<Vec<_>>();
    let mut capture_cpu_sample = || {
        let sequential = cpu_runner.run_sequential();
        cpu_seq_samples.push(sequential.elapsed_ms);
        if cpu_reference.is_empty() {
            cpu_reference = sequential.output;
        }

        let parallel = cpu_runner.run_parallel();
        cpu_par_samples.push(parallel.elapsed_ms);
    };

    for index in 0..sample_count {
        if index % 2 == 0 {
            capture_cpu_sample();
            for (runner, samples) in gpu_runners.iter().zip(&mut gpu_samples) {
                samples.push(runner.run_sample()?);
            }
        } else {
            for (runner, samples) in gpu_runners.iter().zip(&mut gpu_samples) {
                samples.push(runner.run_sample()?);
            }
            capture_cpu_sample();
        }
    }

    let mut results = Vec::with_capacity(gpu_runners.len());
    for (runner, samples) in gpu_runners.into_iter().zip(gpu_samples) {
        let gpu = summarize_gpu_samples(
            runner.adapter_name().to_string(),
            runner.compute_source(),
            samples,
        )?;
        let mut point = benchmark_point_from_samples(
            task,
            size,
            threads,
            &cpu_seq_samples,
            &cpu_par_samples,
            &cpu_reference,
            gpu,
            true,
            &inputs,
        )?;
        point.preview = None;
        results.push(point);
    }
    Ok(results)
}

#[derive(Serialize)]
pub struct SweepResult {
    pub task: String,
    pub threads: usize,
    pub crossover_size: Option<usize>,
    pub points: Vec<BenchmarkPoint>,
}

pub fn default_sizes_for(task: TaskKind) -> Vec<usize> {
    match task {
        TaskKind::VecAdd | TaskKind::Reduce => {
            vec![10_000, 100_000, 500_000, 1_000_000, 5_000_000, 10_000_000]
        }
        TaskKind::MatMul => vec![64, 128, 256, 512, 768, 1024],
        TaskKind::Sobel => vec![128, 256, 512, 1024, 2048],
    }
}

pub fn run_sweep(
    task: TaskKind,
    sizes: Vec<usize>,
    threads: usize,
    warmup: usize,
    iterations: usize,
    adapter_index: Option<usize>,
) -> Result<(), String> {
    let sizes = if sizes.is_empty() {
        default_sizes_for(task)
    } else {
        sizes
    };
    let total = sizes.len();
    let mut points = Vec::with_capacity(total);
    let mut crossover_size = None;

    for (idx, &size) in sizes.iter().enumerate() {
        let pt = run_combined_benchmark(task, size, threads, warmup, iterations, adapter_index, true)?;
        if crossover_size.is_none()
            && pt.gpu_end_to_end_median_ms < pt.cpu_par_median_ms
        {
            crossover_size = Some(size);
        }
        emit_ndjson(&NdjsonEvent::<SweepResult>::Progress {
            current: idx + 1,
            total,
            message: format!("Completed {} size={}", task.as_str(), size),
            point: Some(pt.clone()),
        });
        points.push(pt);
    }

    emit_ndjson(&NdjsonEvent::Result {
        data: SweepResult {
            task: task.as_str().to_string(),
            threads,
            crossover_size,
            points,
        },
    });
    Ok(())
}

#[derive(Serialize)]
pub struct ThreadScalePoint {
    pub threads: usize,
    pub seq_ms: f64,
    pub par_ms: f64,
    pub speedup: f64,
    pub efficiency_pct: f64,
}

#[derive(Serialize)]
pub struct ThreadSweepResult {
    pub task: String,
    pub size: usize,
    pub points: Vec<ThreadScalePoint>,
}

pub fn run_thread_sweep(
    task: TaskKind,
    size: usize,
    max_threads: usize,
    warmup: usize,
    iterations: usize,
) -> Result<(), String> {
    let inputs = prepare_inputs(task, size)?;
    let max_t = max_threads.max(1);
    let mut points = Vec::with_capacity(max_t);
    let mut seq_baseline: Option<f64> = None;

    for t in 1..=max_t {
        let res = run_cpu_benchmark(task, size, t, warmup, iterations, &inputs)?;
        let seq_ms = *seq_baseline.get_or_insert(res.seq_ms);
        let speedup = seq_ms / res.par_ms.max(1e-9);
        let efficiency_pct = (speedup / t as f64) * 100.0;
        emit_ndjson(&NdjsonEvent::<ThreadSweepResult>::Progress {
            current: t,
            total: max_t,
            message: format!("Completed {t}/{max_t} threads"),
            point: None,
        });
        points.push(ThreadScalePoint {
            threads: t,
            seq_ms,
            par_ms: res.par_ms,
            speedup,
            efficiency_pct,
        });
    }

    emit_ndjson(&NdjsonEvent::Result {
        data: ThreadSweepResult {
            task: task.as_str().to_string(),
            size,
            points,
        },
    });
    Ok(())
}

fn merge_sort_seq(slice: &mut [u32]) {
    if slice.len() <= 32 {
        slice.sort_unstable();
        return;
    }
    let mid = slice.len() / 2;
    let (left, right) = slice.split_at_mut(mid);
    merge_sort_seq(left);
    merge_sort_seq(right);
    let merged = merge_halves(left, right);
    slice.copy_from_slice(&merged);
}

fn merge_sort_par(slice: &mut [u32]) {
    if slice.len() <= 8192 {
        merge_sort_seq(slice);
        return;
    }
    let mid = slice.len() / 2;
    let (left, right) = slice.split_at_mut(mid);
    rayon::join(|| merge_sort_par(left), || merge_sort_par(right));
    let merged = merge_halves(left, right);
    slice.copy_from_slice(&merged);
}

fn merge_halves(left: &[u32], right: &[u32]) -> Vec<u32> {
    let mut out = Vec::with_capacity(left.len() + right.len());
    let (mut i, mut j) = (0, 0);
    while i < left.len() && j < right.len() {
        if left[i] <= right[j] {
            out.push(left[i]);
            i += 1;
        } else {
            out.push(right[j]);
            j += 1;
        }
    }
    out.extend_from_slice(&left[i..]);
    out.extend_from_slice(&right[j..]);
    out
}

#[derive(Serialize)]
pub struct SortResult {
    pub size: usize,
    pub threads: usize,
    pub seq_ms: f64,
    pub par_ms: f64,
    pub speedup: f64,
    pub efficiency_pct: f64,
    pub seq_throughput_melems_s: f64,
    pub par_throughput_melems_s: f64,
    pub verified: bool,
}

pub fn run_sort(size: usize, threads: usize) -> SortResult {
    let data: Vec<u32> = (0..size)
        .map(|i| (i as u32).wrapping_mul(1664525).wrapping_add(1013904223))
        .collect();

    let mut seq_buf = data.clone();
    let t0 = Instant::now();
    merge_sort_seq(&mut seq_buf);
    let seq_ms = t0.elapsed().as_secs_f64() * 1000.0;

    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(threads.max(1))
        .build()
        .expect("build sort pool");
    let mut par_buf = data;
    let t1 = Instant::now();
    pool.install(|| merge_sort_par(&mut par_buf));
    let par_ms = t1.elapsed().as_secs_f64() * 1000.0;

    let verified = seq_buf == par_buf && par_buf.windows(2).all(|w| w[0] <= w[1]);
    let speedup = seq_ms / par_ms.max(1e-9);
    let efficiency_pct = (speedup / threads.max(1) as f64) * 100.0;
    let elems_m = size as f64 / 1_000_000.0;

    SortResult {
        size,
        threads,
        seq_ms,
        par_ms,
        speedup,
        efficiency_pct,
        seq_throughput_melems_s: elems_m / (seq_ms / 1000.0).max(1e-9),
        par_throughput_melems_s: elems_m / (par_ms / 1000.0).max(1e-9),
        verified,
    }
}

#[inline]
fn uneven_work(task_id: usize) -> u64 {
    // Heavily skewed workload: every 8th task is ~20x heavier (simulates irregular PDC jobs)
    let iters = if task_id % 8 == 0 { 160_000 } else { 8_000 };
    let mut acc = (task_id as u64).wrapping_add(1);
    for k in 0..iters {
        acc = acc
            .wrapping_mul(6364136223846793005)
            .wrapping_add(k as u64 + 1);
    }
    acc
}

#[derive(Serialize)]
pub struct ScheduleResult {
    pub num_tasks: usize,
    pub threads: usize,
    pub static_ms: f64,
    pub dynamic_ms: f64,
    pub speedup: f64,
    pub static_per_thread_ms: Vec<f64>,
    pub dynamic_per_thread_ms: Vec<f64>,
    pub static_imbalance_ratio: f64,
    pub dynamic_imbalance_ratio: f64,
}

fn imbalance(times: &[f64]) -> f64 {
    if times.is_empty() {
        return 1.0;
    }
    let avg = times.iter().sum::<f64>() / times.len() as f64;
    let max = times.iter().copied().fold(0.0f64, f64::max);
    max / avg.max(1e-9)
}

pub fn run_schedule(num_tasks: usize, threads: usize) -> ScheduleResult {
    let t_count = threads.max(1);
    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(t_count)
        .build()
        .expect("build schedule pool");

    // 1. Static contiguous chunking (stride-8 skew hits thread 0/mod-8 disproportionately)
    let static_ns: Vec<AtomicU64> = (0..t_count).map(|_| AtomicU64::new(0)).collect();
    let chunk_size = num_tasks.div_ceil(t_count).max(1);
    let t0 = Instant::now();
    pool.install(|| {
        (0..t_count).into_par_iter().for_each(|tid| {
            let start = tid * chunk_size;
            let end = (start + chunk_size).min(num_tasks);
            let lt = Instant::now();
            let mut sum = 0u64;
            for id in start..end {
                sum ^= uneven_work(id);
            }
            std::hint::black_box(sum);
            static_ns[tid].store(lt.elapsed().as_nanos() as u64, Ordering::Relaxed);
        });
    });
    let static_ms = t0.elapsed().as_secs_f64() * 1000.0;

    // 2. Dynamic work-stealing via Rayon parallel iterator
    let dyn_ns: Vec<AtomicU64> = (0..t_count).map(|_| AtomicU64::new(0)).collect();
    let t1 = Instant::now();
    pool.install(|| {
        (0..num_tasks).into_par_iter().for_each(|id| {
            let tid = rayon::current_thread_index().unwrap_or(0) % t_count;
            let lt = Instant::now();
            std::hint::black_box(uneven_work(id));
            dyn_ns[tid].fetch_add(lt.elapsed().as_nanos() as u64, Ordering::Relaxed);
        });
    });
    let dynamic_ms = t1.elapsed().as_secs_f64() * 1000.0;

    let static_per_thread_ms: Vec<f64> = static_ns
        .iter()
        .map(|a| a.load(Ordering::Relaxed) as f64 / 1_000_000.0)
        .collect();
    let dynamic_per_thread_ms: Vec<f64> = dyn_ns
        .iter()
        .map(|a| a.load(Ordering::Relaxed) as f64 / 1_000_000.0)
        .collect();

    ScheduleResult {
        num_tasks,
        threads: t_count,
        static_ms,
        dynamic_ms,
        speedup: static_ms / dynamic_ms.max(1e-9),
        static_imbalance_ratio: imbalance(&static_per_thread_ms),
        dynamic_imbalance_ratio: imbalance(&dynamic_per_thread_ms),
        static_per_thread_ms,
        dynamic_per_thread_ms,
    }
}

fn count_words(text: &str) -> HashMap<String, u64> {
    let mut map = HashMap::new();
    for word in text.split_whitespace() {
        *map.entry(word.to_string()).or_insert(0) += 1;
    }
    map
}

pub fn run_map_worker() -> Result<(), String> {
    let mut buf = String::new();
    io::stdin()
        .read_to_string(&mut buf)
        .map_err(|e| format!("worker stdin read: {e}"))?;
    let counts = count_words(&buf);
    let json = serde_json::to_string(&counts).map_err(|e| format!("worker json: {e}"))?;
    println!("{json}");
    Ok(())
}

#[derive(Serialize)]
pub struct WordCountEntry {
    pub word: String,
    pub count: u64,
}

#[derive(Serialize)]
pub struct MapReduceResult {
    pub size_mb: usize,
    pub workers: usize,
    pub total_words: u64,
    pub unique_words: usize,
    pub seq_ms: f64,
    pub par_ms: f64,
    pub speedup: f64,
    pub efficiency_pct: f64,
    pub throughput_mb_s: f64,
    pub verified: bool,
    pub top_words: Vec<WordCountEntry>,
}

fn generate_corpus(size_mb: usize) -> String {
    const VOCAB: [&str; 16] = [
        "parallel", "distributed", "kernel", "thread", "mutex", "pipeline",
        "vulkan", "compute", "shader", "matrix", "vector", "reduce",
        "mapreduce", "worker", "cluster", "latency",
    ];
    let target_bytes = size_mb.max(1) * 1024 * 1024;
    let mut out = String::with_capacity(target_bytes + 64);
    let mut idx = 0usize;
    while out.len() < target_bytes {
        let w = VOCAB[(idx * 7 + (idx >> 3)) % VOCAB.len()];
        out.push_str(w);
        out.push(if idx % 12 == 11 { '\n' } else { ' ' });
        idx += 1;
    }
    out
}

pub fn run_mapreduce(size_mb: usize, workers: usize) -> Result<MapReduceResult, String> {
    let corpus = generate_corpus(size_mb);
    let w_count = workers.max(1);

    let t_seq = Instant::now();
    let seq_map = count_words(&corpus);
    let seq_ms = t_seq.elapsed().as_secs_f64() * 1000.0;

    let exe = env::current_exe().map_err(|e| format!("current_exe: {e}"))?;
    let mut chunks: Vec<&str> = Vec::with_capacity(w_count);
    let approx = corpus.len() / w_count;
    let mut start = 0;
    for i in 0..w_count {
        if i == w_count - 1 {
            chunks.push(&corpus[start..]);
        } else {
            let mut end = (start + approx).min(corpus.len());
            while end < corpus.len() && !corpus.as_bytes()[end].is_ascii_whitespace() {
                end += 1;
            }
            chunks.push(&corpus[start..end]);
            start = end;
        }
    }

    let t_par = Instant::now();
    let mut children = Vec::with_capacity(w_count);
    for chunk in &chunks {
        let mut child = Command::new(&exe)
            .arg("map-worker")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|e| format!("spawn map-worker: {e}"))?;
        if let Some(mut stdin) = child.stdin.take() {
            stdin
                .write_all(chunk.as_bytes())
                .map_err(|e| format!("write worker stdin: {e}"))?;
        }
        children.push(child);
    }

    let mut reduced: HashMap<String, u64> = HashMap::new();
    for child in children {
        let output = child
            .wait_with_output()
            .map_err(|e| format!("wait map-worker: {e}"))?;
        if !output.status.success() {
            return Err("map-worker exited with non-zero status".to_string());
        }
        let partial: HashMap<String, u64> = serde_json::from_slice(&output.stdout)
            .map_err(|e| format!("parse map-worker output: {e}"))?;
        for (k, v) in partial {
            *reduced.entry(k).or_insert(0) += v;
        }
    }
    let par_ms = t_par.elapsed().as_secs_f64() * 1000.0;

    let verified = reduced == seq_map;
    let total_words: u64 = reduced.values().sum();
    let unique_words = reduced.len();
    let mut sorted: Vec<(String, u64)> = reduced.into_iter().collect();
    sorted.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let top_words = sorted
        .into_iter()
        .take(8)
        .map(|(word, count)| WordCountEntry { word, count })
        .collect();

    let speedup = seq_ms / par_ms.max(1e-9);
    let efficiency_pct = (speedup / w_count as f64) * 100.0;
    let throughput_mb_s = (size_mb.max(1) as f64) / (par_ms / 1000.0).max(1e-9);

    Ok(MapReduceResult {
        size_mb: size_mb.max(1),
        workers: w_count,
        total_words,
        unique_words,
        seq_ms,
        par_ms,
        speedup,
        efficiency_pct,
        throughput_mb_s,
        verified,
        top_words,
    })
}

#[derive(Serialize)]
pub struct CpuzBenchResult {
    pub threads: usize,
    pub single_ms: f64,
    pub multi_ms: f64,
    pub single_score: u64,
    pub multi_score: u64,
    pub multi_ratio: f64,
    pub verified: bool,
}

fn cpuz_kernel_unit(seed: u64) -> f64 {
    let mut x = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15).wrapping_add(1);
    let mut acc = 1.0f64;
    for i in 0..4_096u64 {
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        let v = ((x & 0xFFFF) as f64) * 0.0001 + (i as f64) * 1e-5;
        acc = acc.mul_add(0.999991, v);
    }
    acc
}

pub fn run_cpuz_bench(threads: usize) -> CpuzBenchResult {
    let t_count = threads.max(1);
    let units = 1_024u64;

    let t_seq = Instant::now();
    let seq_sum: f64 = (0..units).map(cpuz_kernel_unit).sum();
    let single_ms = t_seq.elapsed().as_secs_f64() * 1000.0;

    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(t_count)
        .build()
        .expect("cpuz rayon pool");

    // Multiply total work in multi-core mode by thread count for sustained scaling accuracy,
    // then normalize per-work-unit throughput so score reflects total multi-core capacity.
    let multi_units = units * (t_count as u64);
    let t_par = Instant::now();
    let par_sum: f64 = pool.install(|| (0..multi_units).into_par_iter().map(|i| cpuz_kernel_unit(i % units)).sum());
    let multi_ms_total = t_par.elapsed().as_secs_f64() * 1000.0;
    let multi_ms_equiv = multi_ms_total / (t_count as f64);

    let single_score = ((50_000.0 / single_ms.max(0.05)).round() as u64).max(1);
    let multi_score = ((50_000.0 / multi_ms_equiv.max(0.02)).round() as u64).max(1);
    let multi_ratio = (multi_score as f64) / (single_score.max(1) as f64);
    let verified = seq_sum.is_finite() && par_sum.is_finite() && (par_sum - seq_sum * (t_count as f64)).abs() < 1e-2;

    CpuzBenchResult {
        threads: t_count,
        single_ms,
        multi_ms: multi_ms_equiv,
        single_score,
        multi_score,
        multi_ratio,
        verified,
    }
}

#[derive(Serialize)]
struct StressTickEvent {
    #[serde(rename = "type")]
    kind: &'static str,
    target: String,
    elapsed_secs: f64,
    duration_secs: u64,
    iterations: u64,
    gflops: f64,
    telemetry: TelemetryDto,
}

#[derive(Serialize)]
pub struct StressSummary {
    pub target: String,
    pub duration_secs: f64,
    pub total_iterations: u64,
    pub avg_gflops: f64,
    pub peak_cpu_pct: f32,
    pub peak_gpu_pct: f32,
    pub peak_gpu_temp_c: f32,
}

pub fn run_stress_stream(
    target: &str,
    duration_secs: u64,
    threads: usize,
    adapter_index: Option<usize>,
) -> Result<StressSummary, String> {
    let dur = duration_secs.clamp(2, 120);
    let t_count = threads.max(1);
    let normalized_target = match target {
        "cpu" | "gpu" | "both" => target.to_string(),
        other => return Err(format!("Unsupported stress target '{other}'. Use cpu, gpu, or both.")),
    };

    let cpu_size = 256usize;
    let gpu_size = 512usize;
    let cpu_inputs = prepare_inputs(TaskKind::MatMul, cpu_size)?;
    let gpu_inputs = prepare_inputs(TaskKind::MatMul, gpu_size)?;

    let mut sys = System::new_all();
    sys.refresh_cpu_usage();

    let started = Instant::now();
    let mut last_emit = Instant::now();
    let mut total_iterations = 0u64;
    let mut total_flops = 0.0f64;
    let mut window_flops = 0.0f64;
    let mut peak_cpu_pct = 0.0f32;
    let mut peak_gpu_pct = 0.0f32;
    let mut peak_gpu_temp_c = 0.0f32;

    while started.elapsed() < Duration::from_secs(dur) {
        if normalized_target == "cpu" || normalized_target == "both" {
            let cpu_res =
                run_cpu_benchmark(TaskKind::MatMul, cpu_size, t_count, 0, 1, &cpu_inputs)?;
            let _ = cpu_res.par_ms;
            let ops = 2.0 * (cpu_size as f64).powi(3);
            total_flops += ops;
            window_flops += ops;
            total_iterations += 1;
        }

        if normalized_target == "gpu" || normalized_target == "both" {
            let gpu_res = run_gpu_benchmark(TaskKind::MatMul, gpu_size, 0, 2, adapter_index, &gpu_inputs)?;
            let _ = gpu_res.kernel_ms;
            let ops = 4.0 * (gpu_size as f64).powi(3);
            total_flops += ops;
            window_flops += ops;
            total_iterations += 2;
        }

        if last_emit.elapsed() >= Duration::from_millis(450) {
            let dt = last_emit.elapsed().as_secs_f64().max(1e-6);
            let gflops = window_flops / (dt * 1e9);
            let telem = snapshot_telemetry(&mut sys);
            peak_cpu_pct = peak_cpu_pct.max(telem.cpu_usage_pct);
            if let Some(ref g) = telem.gpu {
                peak_gpu_pct = peak_gpu_pct.max(g.utilization_pct);
                peak_gpu_temp_c = peak_gpu_temp_c.max(g.temperature_c);
            }
            emit_ndjson(&StressTickEvent {
                kind: "stress_tick",
                target: normalized_target.clone(),
                elapsed_secs: started.elapsed().as_secs_f64(),
                duration_secs: dur,
                iterations: total_iterations,
                gflops,
                telemetry: telem,
            });
            window_flops = 0.0;
            last_emit = Instant::now();
        }
    }

    let elapsed = started.elapsed().as_secs_f64().max(1e-6);
    let summary = StressSummary {
        target: normalized_target,
        duration_secs: elapsed,
        total_iterations,
        avg_gflops: total_flops / (elapsed * 1e9),
        peak_cpu_pct,
        peak_gpu_pct,
        peak_gpu_temp_c,
    };

    emit_ndjson(&NdjsonEvent::Result { data: &summary });
    Ok(summary)
}
