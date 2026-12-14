mod cpu_bench;
mod gpu_bench;
mod pdc_extra;
mod telemetry;

use clap::{Parser, Subcommand};
use cpu_bench::TaskKind;
use pdc_extra::{
    emit_ndjson, run_combined_benchmark, run_compare_gpus, run_cpuz_bench, run_map_worker,
    run_mapreduce, run_schedule, run_sort, run_stress_stream, run_sweep, run_thread_sweep,
};
use serde::Serialize;
use std::process;
use telemetry::{collect_system_info, collect_telemetry};

#[derive(Parser)]
#[command(name = "pdc-engine", about = "CS-424 Parallel & Distributed Computing Engine")]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Inspect CPU cores, memory, and wgpu GPU adapters
    Info,
    /// Live CPU/RAM/GPU telemetry snapshot
    Telemetry,
    /// Run a single CPU vs GPU benchmark
    Bench {
        #[arg(long, value_enum)]
        task: TaskKind,
        #[arg(long)]
        size: usize,
        #[arg(long, default_value_t = 4)]
        threads: usize,
        #[arg(long, default_value_t = 1)]
        warmup: usize,
        #[arg(long, default_value_t = 5)]
        iterations: usize,
        #[arg(long)]
        adapter: Option<usize>,
        #[arg(long, default_value_t = true, action = clap::ArgAction::Set)]
        verify: bool,
    },
    /// Sweep multiple input sizes and stream NDJSON progress
    Sweep {
        #[arg(long, value_enum)]
        task: TaskKind,
        #[arg(long, value_delimiter = ',')]
        sizes: Vec<usize>,
        #[arg(long, default_value_t = 8)]
        threads: usize,
        #[arg(long, default_value_t = 1)]
        warmup: usize,
        #[arg(long, default_value_t = 5)]
        iterations: usize,
        #[arg(long)]
        adapter: Option<usize>,
    },
    /// Sweep CPU thread count 1..=max_threads and stream NDJSON progress
    ThreadSweep {
        #[arg(long, value_enum)]
        task: TaskKind,
        #[arg(long)]
        size: usize,
        #[arg(long, default_value_t = 8)]
        max_threads: usize,
        #[arg(long, default_value_t = 1)]
        warmup: usize,
        #[arg(long, default_value_t = 3)]
        iterations: usize,
    },
    /// Parallel Merge Sort benchmark
    Sort {
        #[arg(long, default_value_t = 2_000_000)]
        size: usize,
        #[arg(long, default_value_t = 8)]
        threads: usize,
    },
    /// Static vs Dynamic work-stealing task scheduling benchmark
    Schedule {
        #[arg(long, default_value_t = 4096)]
        tasks: usize,
        #[arg(long, default_value_t = 8)]
        threads: usize,
    },
    /// Compare two GPU adapters (e.g. Intel UHD 620 vs NVIDIA MX250) on the same workload
    CompareGpus {
        #[arg(long, value_enum)]
        task: TaskKind,
        #[arg(long)]
        size: usize,
        #[arg(long, default_value_t = 8)]
        threads: usize,
        #[arg(long, default_value_t = 1)]
        warmup: usize,
        #[arg(long, default_value_t = 5)]
        iterations: usize,
        #[arg(long, value_delimiter = ',')]
        adapters: Vec<usize>,
    },
    /// Multi-process MapReduce word-count benchmark using OS worker processes
    Mapreduce {
        #[arg(long, default_value_t = 16)]
        size_mb: usize,
        #[arg(long, default_value_t = 4)]
        workers: usize,
    },
    /// CPU-Z style single-thread and multi-thread CPU score benchmark
    Cpuz {
        #[arg(long, default_value_t = 8)]
        threads: usize,
    },
    /// Sustained CPU/GPU stress test streaming live NDJSON telemetry
    Stress {
        #[arg(long, default_value = "cpu")]
        target: String,
        #[arg(long, default_value_t = 10)]
        duration_secs: u64,
        #[arg(long, default_value_t = 8)]
        threads: usize,
        #[arg(long)]
        adapter: Option<usize>,
    },
    /// Internal stdin->stdout MapReduce worker process
    #[command(hide = true)]
    MapWorker,
}

#[derive(Serialize)]
struct ErrorDto {
    #[serde(rename = "type")]
    kind: &'static str,
    message: String,
}

fn fail(msg: String) -> ! {
    emit_ndjson(&ErrorDto {
        kind: "error",
        message: msg,
    });
    process::exit(1);
}

fn main() {
    let cli = Cli::parse();
    match cli.command {
        Commands::Info => {
            println!(
                "{}",
                serde_json::to_string_pretty(&collect_system_info()).expect("serialize info")
            );
        }
        Commands::Telemetry => {
            println!(
                "{}",
                serde_json::to_string(&collect_telemetry()).expect("serialize telemetry")
            );
        }
        Commands::Bench {
            task,
            size,
            threads,
            warmup,
            iterations,
            adapter,
            verify,
        } => match run_combined_benchmark(task, size, threads, warmup, iterations, adapter, verify)
        {
            Ok(res) => println!("{}", serde_json::to_string(&res).expect("serialize bench")),
            Err(e) => fail(e),
        },
        Commands::Sweep {
            task,
            sizes,
            threads,
            warmup,
            iterations,
            adapter,
        } => {
            if let Err(e) = run_sweep(task, sizes, threads, warmup, iterations, adapter) {
                fail(e);
            }
        }
        Commands::ThreadSweep {
            task,
            size,
            max_threads,
            warmup,
            iterations,
        } => {
            if let Err(e) = run_thread_sweep(task, size, max_threads, warmup, iterations) {
                fail(e);
            }
        }
        Commands::Sort { size, threads } => {
            let res = run_sort(size, threads);
            println!("{}", serde_json::to_string(&res).expect("serialize sort"));
        }
        Commands::Schedule { tasks, threads } => {
            let res = run_schedule(tasks, threads);
            println!(
                "{}",
                serde_json::to_string(&res).expect("serialize schedule")
            );
        }
        Commands::CompareGpus {
            task,
            size,
            threads,
            warmup,
            iterations,
            adapters,
        } => match run_compare_gpus(task, size, threads, warmup, iterations, adapters) {
            Ok(res) => println!(
                "{}",
                serde_json::to_string(&res).expect("serialize compare-gpus")
            ),
            Err(e) => fail(e),
        },
        Commands::Mapreduce { size_mb, workers } => match run_mapreduce(size_mb, workers) {
            Ok(res) => println!(
                "{}",
                serde_json::to_string(&res).expect("serialize mapreduce")
            ),
            Err(e) => fail(e),
        },
        Commands::Cpuz { threads } => {
            let res = run_cpuz_bench(threads);
            println!(
                "{}",
                serde_json::to_string(&res).expect("serialize cpuz")
            );
        }
        Commands::Stress {
            target,
            duration_secs,
            threads,
            adapter,
        } => {
            if let Err(e) = run_stress_stream(&target, duration_secs, threads, adapter) {
                fail(e);
            }
        }
        Commands::MapWorker => {
            if let Err(e) = run_map_worker() {
                eprintln!("{e}");
                process::exit(1);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cli_parses_bench_with_verify_true_and_false() {
        let cli_true = Cli::try_parse_from([
            "pdc-engine",
            "bench",
            "--task",
            "mat-mul",
            "--size",
            "128",
            "--threads",
            "4",
            "--verify",
            "true",
        ])
        .expect("parse --verify true");
        match cli_true.command {
            Commands::Bench { verify, size, threads, .. } => {
                assert!(verify);
                assert_eq!(size, 128);
                assert_eq!(threads, 4);
            }
            _ => panic!("expected Bench"),
        }

        let cli_false = Cli::try_parse_from([
            "pdc-engine",
            "bench",
            "--task",
            "vec-add",
            "--size",
            "1024",
            "--verify",
            "false",
        ])
        .expect("parse --verify false");
        match cli_false.command {
            Commands::Bench { verify, .. } => assert!(!verify),
            _ => panic!("expected Bench"),
        }
    }

    #[test]
    fn paired_benchmark_commands_default_to_five_repetitions() {
        let bench = Cli::try_parse_from([
            "pdc-engine",
            "bench",
            "--task",
            "vec-add",
            "--size",
            "16",
        ])
        .expect("parse bench");
        assert!(matches!(bench.command, Commands::Bench { iterations: 5, .. }));

        let sweep = Cli::try_parse_from(["pdc-engine", "sweep", "--task", "vec-add"])
            .expect("parse sweep");
        assert!(matches!(sweep.command, Commands::Sweep { iterations: 5, .. }));

        let compare = Cli::try_parse_from([
            "pdc-engine",
            "compare-gpus",
            "--task",
            "vec-add",
            "--size",
            "16",
        ])
        .expect("parse compare-gpus");
        assert!(matches!(
            compare.command,
            Commands::CompareGpus { iterations: 5, .. }
        ));

        let thread_sweep = Cli::try_parse_from([
            "pdc-engine",
            "thread-sweep",
            "--task",
            "vec-add",
            "--size",
            "16",
        ])
        .expect("parse thread-sweep");
        assert!(matches!(
            thread_sweep.command,
            Commands::ThreadSweep { iterations: 3, .. }
        ));
    }

    #[test]
    fn cli_parses_all_subcommands() {
        assert!(Cli::try_parse_from(["pdc-engine", "info"]).is_ok());
        assert!(Cli::try_parse_from(["pdc-engine", "telemetry"]).is_ok());
        assert!(Cli::try_parse_from(["pdc-engine", "sweep", "--task", "sobel", "--threads", "4"]).is_ok());
        assert!(Cli::try_parse_from(["pdc-engine", "thread-sweep", "--task", "reduce", "--size", "10000", "--max-threads", "4"]).is_ok());
        assert!(Cli::try_parse_from(["pdc-engine", "sort", "--size", "50000", "--threads", "2"]).is_ok());
        assert!(Cli::try_parse_from(["pdc-engine", "schedule", "--tasks", "256", "--threads", "2"]).is_ok());
        assert!(Cli::try_parse_from(["pdc-engine", "compare-gpus", "--task", "mat-mul", "--size", "64", "--adapters", "0,1"]).is_ok());
        assert!(Cli::try_parse_from(["pdc-engine", "mapreduce", "--size-mb", "2", "--workers", "2"]).is_ok());
        assert!(Cli::try_parse_from(["pdc-engine", "cpuz", "--threads", "4"]).is_ok());
        assert!(Cli::try_parse_from(["pdc-engine", "stress", "--target", "gpu", "--duration-secs", "5", "--threads", "4", "--adapter", "1"]).is_ok());
    }

    #[test]
    fn cpuz_bench_and_telemetry_work() {
        let cpuz = run_cpuz_bench(2);
        assert!(cpuz.verified);
        assert!(cpuz.single_score > 0);
        assert!(cpuz.multi_score > 0);

        let info = collect_system_info();
        assert!(info.logical_threads >= 1);
        assert!(info.total_memory_mb > 0);

        let telem = collect_telemetry();
        assert_eq!(telem.per_core_pct.len(), info.logical_threads);
    }

    #[test]
    fn sort_and_schedule_produce_valid_metrics() {
        let sort_res = run_sort(50_000, 2);
        assert!(sort_res.verified);
        assert!(sort_res.seq_ms > 0.0);
        assert!(sort_res.par_ms > 0.0);

        let sched_res = run_schedule(256, 2);
        assert_eq!(sched_res.static_per_thread_ms.len(), 2);
        assert_eq!(sched_res.dynamic_per_thread_ms.len(), 2);
        assert!(sched_res.static_ms > 0.0);
        assert!(sched_res.dynamic_ms > 0.0);
    }
}
