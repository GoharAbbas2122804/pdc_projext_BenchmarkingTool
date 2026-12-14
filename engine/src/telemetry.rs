use serde::Serialize;
use std::fs;
use std::process::Command;
use std::thread;
use sysinfo::{MINIMUM_CPU_UPDATE_INTERVAL, System};

#[derive(Serialize, Clone)]
pub struct AdapterInfoDto {
    pub index: usize,
    pub name: String,
    pub backend: String,
    pub device_type: String,
    pub vendor: u32,
    pub device: u32,
    pub driver: String,
    pub driver_info: String,
    pub max_workgroup_size_x: u32,
    pub max_workgroups_per_dim: u32,
    pub max_compute_invocations: u32,
    pub max_buffer_mb: u64,
}

#[derive(Serialize, Clone)]
pub struct SystemInfoDto {
    pub cpu_brand: String,
    pub cpu_vendor: String,
    pub arch: String,
    pub physical_cores: usize,
    pub logical_threads: usize,
    pub base_frequency_mhz: u64,
    pub l2_cache_kb: u64,
    pub l3_cache_kb: u64,
    pub isa_flags: Vec<String>,
    pub os_name: String,
    pub kernel_version: String,
    pub host_name: String,
    pub board_vendor: String,
    pub board_name: String,
    pub total_memory_mb: u64,
    pub total_swap_mb: u64,
    pub adapters: Vec<AdapterInfoDto>,
}

#[derive(Serialize, Clone)]
pub struct GpuTelemetryDto {
    pub name: String,
    pub utilization_pct: f32,
    pub memory_used_mb: f32,
    pub memory_total_mb: f32,
    pub temperature_c: f32,
}

#[derive(Serialize, Clone)]
pub struct TelemetryDto {
    pub cpu_usage_pct: f32,
    pub per_core_pct: Vec<f32>,
    pub per_core_freq_mhz: Vec<u64>,
    pub avg_freq_mhz: u64,
    pub memory_used_mb: u64,
    pub memory_total_mb: u64,
    pub swap_used_mb: u64,
    pub uptime_secs: u64,
    pub gpu: Option<GpuTelemetryDto>,
}

fn read_trimmed(path: &str) -> Option<String> {
    fs::read_to_string(path)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn parse_cache_size_kb(raw: &str) -> u64 {
    let s = raw.trim();
    if let Some(num) = s.strip_suffix('K') {
        num.trim().parse().unwrap_or(0)
    } else if let Some(num) = s.strip_suffix('M') {
        num.trim().parse::<u64>().unwrap_or(0) * 1024
    } else {
        s.parse().unwrap_or(0)
    }
}

fn read_linux_caches_kb() -> (u64, u64) {
    let mut l2 = 0u64;
    let mut l3 = 0u64;
    for idx in 0..8 {
        let base = format!("/sys/devices/system/cpu/cpu0/cache/index{idx}");
        let level = read_trimmed(&format!("{base}/level")).unwrap_or_default();
        let ctype = read_trimmed(&format!("{base}/type")).unwrap_or_default();
        let size = read_trimmed(&format!("{base}/size"))
            .map(|s| parse_cache_size_kb(&s))
            .unwrap_or(0);
        if level == "2" && (ctype == "Unified" || ctype == "Data" || ctype.is_empty()) {
            l2 = l2.max(size);
        } else if level == "3" {
            l3 = l3.max(size);
        }
    }
    (l2, l3)
}

fn detect_isa_flags() -> Vec<String> {
    let mut flags = Vec::new();
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if std::is_x86_feature_detected!("sse4.2") {
            flags.push("SSE4.2".to_string());
        }
        if std::is_x86_feature_detected!("avx") {
            flags.push("AVX".to_string());
        }
        if std::is_x86_feature_detected!("avx2") {
            flags.push("AVX2".to_string());
        }
        if std::is_x86_feature_detected!("fma") {
            flags.push("FMA".to_string());
        }
        if std::is_x86_feature_detected!("aes") {
            flags.push("AES-NI".to_string());
        }
        if std::is_x86_feature_detected!("sha") {
            flags.push("SHA".to_string());
        }
    }
    #[cfg(target_arch = "aarch64")]
    {
        flags.push("NEON".to_string());
    }
    flags
}

pub fn collect_system_info() -> SystemInfoDto {
    let mut sys = System::new_all();
    sys.refresh_cpu_all();
    sys.refresh_memory();

    let first_cpu = sys.cpus().first();
    let cpu_brand = first_cpu
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Unknown CPU".to_string());
    let cpu_vendor = first_cpu
        .map(|c| c.vendor_id().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Unknown".to_string());
    let base_frequency_mhz = first_cpu.map(|c| c.frequency()).unwrap_or(0);

    let (l2_cache_kb, l3_cache_kb) = read_linux_caches_kb();

    let instance = wgpu::Instance::default();
    let adapters = instance
        .enumerate_adapters(wgpu::Backends::VULKAN | wgpu::Backends::GL)
        .into_iter()
        .enumerate()
        .map(|(index, adapter)| {
            let info = adapter.get_info();
            let limits = adapter.limits();
            AdapterInfoDto {
                index,
                name: info.name,
                backend: format!("{:?}", info.backend),
                device_type: format!("{:?}", info.device_type),
                vendor: info.vendor,
                device: info.device,
                driver: info.driver,
                driver_info: info.driver_info,
                max_workgroup_size_x: limits.max_compute_workgroup_size_x,
                max_workgroups_per_dim: limits.max_compute_workgroups_per_dimension,
                max_compute_invocations: limits.max_compute_invocations_per_workgroup,
                max_buffer_mb: limits.max_storage_buffer_binding_size as u64 / (1024 * 1024),
            }
        })
        .collect();

    SystemInfoDto {
        cpu_brand,
        cpu_vendor,
        arch: std::env::consts::ARCH.to_string(),
        physical_cores: sys.physical_core_count().unwrap_or(1),
        logical_threads: sys.cpus().len(),
        base_frequency_mhz,
        l2_cache_kb,
        l3_cache_kb,
        isa_flags: detect_isa_flags(),
        os_name: System::long_os_version().unwrap_or_else(|| std::env::consts::OS.to_string()),
        kernel_version: System::kernel_version().unwrap_or_else(|| "Unknown".to_string()),
        host_name: System::host_name().unwrap_or_else(|| "localhost".to_string()),
        board_vendor: read_trimmed("/sys/devices/virtual/dmi/id/board_vendor")
            .or_else(|| read_trimmed("/sys/devices/virtual/dmi/id/sys_vendor"))
            .unwrap_or_else(|| "Generic".to_string()),
        board_name: read_trimmed("/sys/devices/virtual/dmi/id/board_name")
            .or_else(|| read_trimmed("/sys/devices/virtual/dmi/id/product_name"))
            .unwrap_or_else(|| "Workstation".to_string()),
        total_memory_mb: sys.total_memory() / (1024 * 1024),
        total_swap_mb: sys.total_swap() / (1024 * 1024),
        adapters,
    }
}

pub fn query_nvidia_smi() -> Option<GpuTelemetryDto> {
    let output = Command::new("nvidia-smi")
        .args([
            "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu",
            "--format=csv,noheader,nounits",
        ])
        .output()
        .ok()?;

    if !output.status.success() {
        return None;
    }

    let text = String::from_utf8_lossy(&output.stdout);
    let line = text.lines().next()?.trim();
    let parts: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
    if parts.len() < 5 {
        return None;
    }

    Some(GpuTelemetryDto {
        name: parts[0].to_string(),
        utilization_pct: parts[1].parse().unwrap_or(0.0),
        memory_used_mb: parts[2].parse().unwrap_or(0.0),
        memory_total_mb: parts[3].parse().unwrap_or(0.0),
        temperature_c: parts[4].parse().unwrap_or(0.0),
    })
}

pub fn snapshot_telemetry(sys: &mut System) -> TelemetryDto {
    sys.refresh_cpu_all();
    sys.refresh_memory();

    let per_core_pct: Vec<f32> = sys.cpus().iter().map(|c| c.cpu_usage()).collect();
    let per_core_freq_mhz: Vec<u64> = sys.cpus().iter().map(|c| c.frequency()).collect();
    let cpu_usage_pct = if per_core_pct.is_empty() {
        0.0
    } else {
        per_core_pct.iter().sum::<f32>() / per_core_pct.len() as f32
    };
    let avg_freq_mhz = if per_core_freq_mhz.is_empty() {
        0
    } else {
        per_core_freq_mhz.iter().sum::<u64>() / per_core_freq_mhz.len() as u64
    };

    TelemetryDto {
        cpu_usage_pct,
        per_core_pct,
        per_core_freq_mhz,
        avg_freq_mhz,
        memory_used_mb: sys.used_memory() / (1024 * 1024),
        memory_total_mb: sys.total_memory() / (1024 * 1024),
        swap_used_mb: sys.used_swap() / (1024 * 1024),
        uptime_secs: System::uptime(),
        gpu: query_nvidia_smi(),
    }
}

pub fn collect_telemetry() -> TelemetryDto {
    let mut sys = System::new_all();
    sys.refresh_cpu_usage();
    thread::sleep(MINIMUM_CPU_UPDATE_INTERVAL);
    snapshot_telemetry(&mut sys)
}
