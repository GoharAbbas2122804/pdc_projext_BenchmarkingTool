use clap::ValueEnum;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::time::Instant;

#[derive(Copy, Clone, Debug, Eq, PartialEq, ValueEnum, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaskKind {
    VecAdd,
    MatMul,
    Reduce,
    Sobel,
}

impl TaskKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            TaskKind::VecAdd => "vec_add",
            TaskKind::MatMul => "matmul",
            TaskKind::Reduce => "reduce",
            TaskKind::Sobel => "sobel",
        }
    }
}

pub fn gen_vec(len: usize, seed: u32) -> Vec<f32> {
    (0..len)
        .map(|i| {
            let x = (i as u32).wrapping_mul(1664525).wrapping_add(seed);
            ((x % 1000) as f32) * 0.001
        })
        .collect()
}

pub fn gen_image(n: usize) -> Vec<f32> {
    let mut img = vec![0.0f32; n * n];
    let cx = (n as f32) * 0.5;
    let cy = (n as f32) * 0.5;
    let r = (n as f32) * 0.28;
    for row in 0..n {
        for col in 0..n {
            let dx = col as f32 - cx;
            let dy = row as f32 - cy;
            let inside_circle = (dx * dx + dy * dy) < (r * r);
            let checker = ((row / 16) + (col / 16)) % 2 == 0;
            img[row * n + col] = if inside_circle {
                0.95
            } else if checker {
                0.35
            } else {
                0.1
            };
        }
    }
    img
}

fn vec_add_seq(a: &[f32], b: &[f32]) -> Vec<f32> {
    a.iter().zip(b.iter()).map(|(&x, &y)| x + y).collect()
}

fn vec_add_par(pool: &rayon::ThreadPool, a: &[f32], b: &[f32]) -> Vec<f32> {
    pool.install(|| {
        a.par_iter()
            .zip(b.par_iter())
            .map(|(&x, &y)| x + y)
            .collect()
    })
}

fn matmul_seq(n: usize, a: &[f32], b: &[f32]) -> Vec<f32> {
    let mut c = vec![0.0f32; n * n];
    for i in 0..n {
        let a_row = &a[i * n..(i + 1) * n];
        let c_row = &mut c[i * n..(i + 1) * n];
        for k in 0..n {
            let aik = a_row[k];
            let b_row = &b[k * n..(k + 1) * n];
            for j in 0..n {
                c_row[j] += aik * b_row[j];
            }
        }
    }
    c
}

fn matmul_par(pool: &rayon::ThreadPool, n: usize, a: &[f32], b: &[f32]) -> Vec<f32> {
    let mut c = vec![0.0f32; n * n];
    pool.install(|| {
        c.par_chunks_mut(n).enumerate().for_each(|(i, c_row)| {
            let a_row = &a[i * n..(i + 1) * n];
            for k in 0..n {
                let aik = a_row[k];
                let b_row = &b[k * n..(k + 1) * n];
                for j in 0..n {
                    c_row[j] += aik * b_row[j];
                }
            }
        });
    });
    c
}

fn reduce_seq(a: &[f32], b: &[f32]) -> f32 {
    a.iter().zip(b.iter()).map(|(&x, &y)| x * y).sum()
}

fn reduce_par(pool: &rayon::ThreadPool, a: &[f32], b: &[f32]) -> f32 {
    pool.install(|| a.par_iter().zip(b.par_iter()).map(|(&x, &y)| x * y).sum())
}

#[inline]
fn sobel_pixel(img: &[f32], n: usize, r: usize, c: usize) -> f32 {
    let sample = |rr: isize, cc: isize| -> f32 {
        let cr = rr.clamp(0, (n as isize) - 1) as usize;
        let cc = cc.clamp(0, (n as isize) - 1) as usize;
        img[cr * n + cc]
    };
    let r = r as isize;
    let c = c as isize;
    let p00 = sample(r - 1, c - 1);
    let p01 = sample(r - 1, c);
    let p02 = sample(r - 1, c + 1);
    let p10 = sample(r, c - 1);
    let p12 = sample(r, c + 1);
    let p20 = sample(r + 1, c - 1);
    let p21 = sample(r + 1, c);
    let p22 = sample(r + 1, c + 1);

    let gx = -p00 + p02 - 2.0 * p10 + 2.0 * p12 - p20 + p22;
    let gy = -p00 - 2.0 * p01 - p02 + p20 + 2.0 * p21 + p22;
    (gx * gx + gy * gy).sqrt()
}

fn sobel_seq(n: usize, img: &[f32]) -> Vec<f32> {
    let mut out = vec![0.0f32; n * n];
    for r in 0..n {
        for c in 0..n {
            out[r * n + c] = sobel_pixel(img, n, r, c);
        }
    }
    out
}

fn sobel_par(pool: &rayon::ThreadPool, n: usize, img: &[f32]) -> Vec<f32> {
    let mut out = vec![0.0f32; n * n];
    pool.install(|| {
        out.par_chunks_mut(n).enumerate().for_each(|(r, out_row)| {
            for c in 0..n {
                out_row[c] = sobel_pixel(img, n, r, c);
            }
        });
    });
    out
}

pub fn max_abs_diff(a: &[f32], b: &[f32]) -> f32 {
    a.iter()
        .zip(b.iter())
        .map(|(&x, &y)| (x - y).abs())
        .fold(0.0f32, f32::max)
}

pub struct CpuBenchData {
    pub a: Vec<f32>,
    pub b: Vec<f32>,
}

pub const MAX_VECTOR_ELEMENTS: usize = 10_000_000;
pub const MAX_MATMUL_DIMENSION: usize = 1_024;
pub const MAX_SOBEL_DIMENSION: usize = 2_048;

pub fn validate_benchmark_size(task: TaskKind, size: usize) -> Result<(), String> {
    let (maximum, unit) = match task {
        TaskKind::VecAdd | TaskKind::Reduce => (MAX_VECTOR_ELEMENTS, "elements"),
        TaskKind::MatMul => (MAX_MATMUL_DIMENSION, "dimension"),
        TaskKind::Sobel => (MAX_SOBEL_DIMENSION, "dimension"),
    };

    if size == 0 {
        return Err(format!("{} size must be at least 1", task.as_str()));
    }
    if size > maximum {
        return Err(format!(
            "{} size {size} exceeds the maximum {maximum} {unit}",
            task.as_str()
        ));
    }
    if matches!(task, TaskKind::MatMul | TaskKind::Sobel) {
        size.checked_mul(size)
            .ok_or_else(|| format!("{} size overflows allocation length", task.as_str()))?;
    }

    Ok(())
}

pub fn prepare_inputs(task: TaskKind, size: usize) -> Result<CpuBenchData, String> {
    validate_benchmark_size(task, size)?;
    let square_len = size
        .checked_mul(size)
        .ok_or_else(|| format!("{} size overflows allocation length", task.as_str()))?;

    Ok(match task {
        TaskKind::VecAdd | TaskKind::Reduce => CpuBenchData {
            a: gen_vec(size, 1013904223),
            b: gen_vec(size, 22695477),
        },
        TaskKind::MatMul => CpuBenchData {
            a: gen_vec(square_len, 1013904223),
            b: gen_vec(square_len, 22695477),
        },
        TaskKind::Sobel => CpuBenchData {
            a: gen_image(size),
            b: Vec::new(),
        },
    })
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TimingSummary {
    pub median_ms: f64,
    pub min_ms: f64,
    pub max_ms: f64,
}

impl TimingSummary {
    pub fn from_samples(samples: &[f64]) -> Result<Self, String> {
        if samples.is_empty() {
            return Err("Cannot summarize an empty timing sample".to_string());
        }
        if samples
            .iter()
            .any(|sample| !sample.is_finite() || *sample < 0.0)
        {
            return Err("Timing samples must be finite and non-negative".to_string());
        }

        let mut sorted = samples.to_vec();
        sorted.sort_by(f64::total_cmp);
        let middle = sorted.len() / 2;
        let median_ms = if sorted.len() % 2 == 0 {
            sorted[middle - 1] / 2.0 + sorted[middle] / 2.0
        } else {
            sorted[middle]
        };

        Ok(Self {
            median_ms,
            min_ms: sorted[0],
            max_ms: sorted[sorted.len() - 1],
        })
    }
}

pub struct CpuSample {
    pub elapsed_ms: f64,
    pub output: Vec<f32>,
}

pub struct CpuBenchmarkRunner<'a> {
    task: TaskKind,
    size: usize,
    inputs: &'a CpuBenchData,
    pool: rayon::ThreadPool,
}

impl<'a> CpuBenchmarkRunner<'a> {
    pub fn new(
        task: TaskKind,
        size: usize,
        threads: usize,
        inputs: &'a CpuBenchData,
    ) -> Result<Self, String> {
        validate_benchmark_size(task, size)?;
        let expected_len = if matches!(task, TaskKind::MatMul | TaskKind::Sobel) {
            size.checked_mul(size)
                .ok_or_else(|| format!("{} size overflows allocation length", task.as_str()))?
        } else {
            size
        };
        let has_second_input =
            matches!(task, TaskKind::VecAdd | TaskKind::Reduce | TaskKind::MatMul);
        if inputs.a.len() != expected_len || (has_second_input && inputs.b.len() != expected_len) {
            return Err(format!(
                "Input lengths do not match {} size {size}",
                task.as_str()
            ));
        }

        let pool = rayon::ThreadPoolBuilder::new()
            .num_threads(threads.max(1))
            .build()
            .map_err(|error| format!("Failed to build rayon threadpool: {error}"))?;

        Ok(Self {
            task,
            size,
            inputs,
            pool,
        })
    }

    fn run_sequential_workload(&self) -> Vec<f32> {
        match self.task {
            TaskKind::VecAdd => vec_add_seq(&self.inputs.a, &self.inputs.b),
            TaskKind::MatMul => matmul_seq(self.size, &self.inputs.a, &self.inputs.b),
            TaskKind::Reduce => vec![reduce_seq(&self.inputs.a, &self.inputs.b)],
            TaskKind::Sobel => sobel_seq(self.size, &self.inputs.a),
        }
    }

    fn run_parallel_workload(&self) -> Vec<f32> {
        match self.task {
            TaskKind::VecAdd => vec_add_par(&self.pool, &self.inputs.a, &self.inputs.b),
            TaskKind::MatMul => matmul_par(&self.pool, self.size, &self.inputs.a, &self.inputs.b),
            TaskKind::Reduce => vec![reduce_par(&self.pool, &self.inputs.a, &self.inputs.b)],
            TaskKind::Sobel => sobel_par(&self.pool, self.size, &self.inputs.a),
        }
    }

    pub fn run_sequential(&self) -> CpuSample {
        let started = Instant::now();
        let output = self.run_sequential_workload();
        let elapsed_ms = started.elapsed().as_secs_f64() * 1000.0;
        CpuSample { elapsed_ms, output }
    }

    pub fn run_parallel(&self) -> CpuSample {
        let started = Instant::now();
        let output = self.run_parallel_workload();
        let elapsed_ms = started.elapsed().as_secs_f64() * 1000.0;
        CpuSample { elapsed_ms, output }
    }
}

pub struct CpuRunResult {
    pub seq_ms: f64,
    pub par_ms: f64,
}

pub fn run_cpu_benchmark(
    task: TaskKind,
    size: usize,
    threads: usize,
    warmup: usize,
    iterations: usize,
    inputs: &CpuBenchData,
) -> Result<CpuRunResult, String> {
    let runner = CpuBenchmarkRunner::new(task, size, threads, inputs)?;

    for _ in 0..warmup {
        let _ = runner.run_sequential();
        let _ = runner.run_parallel();
    }

    let sample_count = iterations.max(1);
    let mut seq_samples = Vec::with_capacity(sample_count);
    for _ in 0..sample_count {
        let sample = runner.run_sequential();
        seq_samples.push(sample.elapsed_ms);
    }

    let mut par_samples = Vec::with_capacity(sample_count);
    for _ in 0..sample_count {
        par_samples.push(runner.run_parallel().elapsed_ms);
    }

    let iters = sample_count as f64;
    Ok(CpuRunResult {
        seq_ms: seq_samples.iter().sum::<f64>() / iters,
        par_ms: par_samples.iter().sum::<f64>() / iters,
    })
}

#[cfg(test)]
mod tests {
    use super::{
        CpuBenchData, CpuBenchmarkRunner, TaskKind, TimingSummary, prepare_inputs,
        validate_benchmark_size,
    };

    #[test]
    fn timing_summary_reports_median_and_observed_range() {
        let odd = TimingSummary::from_samples(&[8.0, 2.0, 4.0]).unwrap();
        assert_eq!(odd.median_ms, 4.0);
        assert_eq!(odd.min_ms, 2.0);
        assert_eq!(odd.max_ms, 8.0);

        let even = TimingSummary::from_samples(&[9.0, 1.0, 5.0, 7.0]).unwrap();
        assert_eq!(even.median_ms, 6.0);
        assert_eq!(even.min_ms, 1.0);
        assert_eq!(even.max_ms, 9.0);

        let single = TimingSummary::from_samples(&[3.25]).unwrap();
        assert_eq!(single.median_ms, 3.25);
        assert_eq!(single.min_ms, 3.25);
        assert_eq!(single.max_ms, 3.25);
    }

    #[test]
    fn timing_summary_rejects_empty_negative_and_non_finite_samples() {
        assert!(TimingSummary::from_samples(&[]).is_err());
        assert!(TimingSummary::from_samples(&[-1.0]).is_err());
        assert!(TimingSummary::from_samples(&[f64::NAN]).is_err());
        assert!(TimingSummary::from_samples(&[f64::INFINITY]).is_err());
    }

    #[test]
    fn workload_size_validation_enforces_each_workload_boundary() {
        assert!(validate_benchmark_size(TaskKind::VecAdd, 1).is_ok());
        assert!(validate_benchmark_size(TaskKind::VecAdd, 10_000_000).is_ok());
        assert!(validate_benchmark_size(TaskKind::VecAdd, 10_000_001).is_err());
        assert!(validate_benchmark_size(TaskKind::Reduce, 10_000_000).is_ok());
        assert!(validate_benchmark_size(TaskKind::MatMul, 1_024).is_ok());
        assert!(validate_benchmark_size(TaskKind::MatMul, 1_025).is_err());
        assert!(validate_benchmark_size(TaskKind::Sobel, 2_048).is_ok());
        assert!(validate_benchmark_size(TaskKind::Sobel, 2_049).is_err());
        assert!(validate_benchmark_size(TaskKind::Sobel, 0).is_err());
        assert!(validate_benchmark_size(TaskKind::MatMul, usize::MAX).is_err());
    }

    #[test]
    fn cpu_runner_returns_matching_sequential_and_parallel_outputs() {
        let inputs = CpuBenchData {
            a: vec![1.0, 2.0, 3.0],
            b: vec![4.0, 5.0, 6.0],
        };
        let runner = CpuBenchmarkRunner::new(TaskKind::VecAdd, 3, 2, &inputs).unwrap();

        let sequential = runner.run_sequential();
        let parallel = runner.run_parallel();

        assert_eq!(sequential.output, vec![5.0, 7.0, 9.0]);
        assert_eq!(parallel.output, sequential.output);
        assert!(sequential.elapsed_ms.is_finite());
        assert!(parallel.elapsed_ms.is_finite());
    }

    #[test]
    fn input_preparation_rejects_invalid_sizes_before_allocation() {
        assert!(prepare_inputs(TaskKind::VecAdd, 0).is_err());
        assert!(prepare_inputs(TaskKind::MatMul, usize::MAX).is_err());
    }
}
