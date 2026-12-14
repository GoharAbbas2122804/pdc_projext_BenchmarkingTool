use crate::cpu_bench::{
    CpuBenchData, TaskKind, TimingSummary, validate_benchmark_size,
};
use bytemuck::{Pod, Zeroable};
use serde::Serialize;
use std::sync::mpsc;
use std::time::Instant;

#[repr(C)]
#[derive(Copy, Clone, Pod, Zeroable)]
struct Uniforms {
    len_or_n: u32,
    _p0: u32,
    _p1: u32,
    _p2: u32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum GpuComputeSource {
    GpuTimestamp,
    HostObserved,
}

fn compute_timing_source(timestamp_queries_supported: bool) -> GpuComputeSource {
    if timestamp_queries_supported {
        GpuComputeSource::GpuTimestamp
    } else {
        GpuComputeSource::HostObserved
    }
}

pub struct GpuRunResult {
    pub adapter_name: String,
    pub upload_ms: f64,
    pub kernel_ms: f64,
    pub readback_ms: f64,
    pub total_ms: f64,
    pub sample_count: usize,
    pub upload_timing: TimingSummary,
    pub dispatch_host_timing: TimingSummary,
    pub readback_timing: TimingSummary,
    pub compute_timing: TimingSummary,
    pub end_to_end_timing: TimingSummary,
    pub compute_source: GpuComputeSource,
    pub output: Vec<f32>,
}

#[cfg(test)]
mod tests {
    use super::{
        GpuComputeSource, compute_timing_source, validate_gpu_buffer_limits,
        validate_gpu_input_lengths,
    };
    use crate::cpu_bench::{CpuBenchData, TaskKind};

    #[test]
    fn compute_timing_source_matches_adapter_support() {
        assert_eq!(
            compute_timing_source(true),
            GpuComputeSource::GpuTimestamp
        );
        assert_eq!(
            compute_timing_source(false),
            GpuComputeSource::HostObserved
        );
    }

    #[test]
    fn gpu_input_lengths_must_match_workload_and_size() {
        let valid_vec = CpuBenchData {
            a: vec![1.0; 4],
            b: vec![2.0; 4],
        };
        assert!(validate_gpu_input_lengths(TaskKind::VecAdd, 4, &valid_vec).is_ok());

        let short_vec = CpuBenchData {
            a: vec![1.0; 3],
            b: vec![2.0; 4],
        };
        assert!(validate_gpu_input_lengths(TaskKind::VecAdd, 4, &short_vec).is_err());

        let short_matrix = CpuBenchData {
            a: vec![1.0; 3],
            b: vec![2.0; 4],
        };
        assert!(validate_gpu_input_lengths(TaskKind::MatMul, 2, &short_matrix).is_err());

        let valid_sobel = CpuBenchData {
            a: vec![1.0; 4],
            b: Vec::new(),
        };
        assert!(validate_gpu_input_lengths(TaskKind::Sobel, 2, &valid_sobel).is_ok());
    }

    #[test]
    fn gpu_buffer_validation_obeys_adapter_limits() {
        let inputs = CpuBenchData {
            a: vec![1.0; 4],
            b: vec![2.0; 4],
        };
        assert!(validate_gpu_buffer_limits(TaskKind::VecAdd, 4, &inputs, 64, 64).is_ok());
        assert!(validate_gpu_buffer_limits(TaskKind::VecAdd, 4, &inputs, 15, 64).is_err());
        assert!(validate_gpu_buffer_limits(TaskKind::VecAdd, 4, &inputs, 64, 15).is_err());
    }
}

struct GpuContext {
    adapter_name: String,
    device: wgpu::Device,
    queue: wgpu::Queue,
    timestamp_queries: bool,
    timestamp_period_ns: f32,
    max_buffer_size: u64,
    max_storage_buffer_binding_size: u32,
}

fn init_gpu(adapter_index: Option<usize>) -> Result<GpuContext, String> {
    let instance = wgpu::Instance::default();
    let adapters = instance.enumerate_adapters(wgpu::Backends::VULKAN | wgpu::Backends::GL);
    if adapters.is_empty() {
        return Err("No wgpu GPU adapters found".to_string());
    }

    let selected_idx = match adapter_index {
        Some(idx) if idx < adapters.len() => idx,
        Some(idx) => {
            return Err(format!(
                "Adapter index {} out of range ({} available)",
                idx,
                adapters.len()
            ));
        }
        None => adapters
            .iter()
            .position(|a| a.get_info().device_type == wgpu::DeviceType::DiscreteGpu)
            .unwrap_or(0),
    };

    let adapter = adapters.into_iter().nth(selected_idx).unwrap();
    let adapter_name = adapter.get_info().name;
    let limits = adapter.limits();
    let timestamp_queries = adapter
        .features()
        .contains(wgpu::Features::TIMESTAMP_QUERY);
    let required_features = if timestamp_queries {
        wgpu::Features::TIMESTAMP_QUERY
    } else {
        wgpu::Features::empty()
    };

    let (device, queue) = pollster::block_on(adapter.request_device(
        &wgpu::DeviceDescriptor {
            label: Some("pdc-gpu-device"),
            required_features,
            required_limits: limits.clone(),
            memory_hints: wgpu::MemoryHints::Performance,
        },
        None,
    ))
    .map_err(|e| format!("Failed to create wgpu device: {e}"))?;
    let timestamp_period_ns = queue.get_timestamp_period();

    Ok(GpuContext {
        adapter_name,
        device,
        queue,
        timestamp_queries,
        timestamp_period_ns,
        max_buffer_size: limits.max_buffer_size,
        max_storage_buffer_binding_size: limits.max_storage_buffer_binding_size,
    })
}

fn create_pipeline(
    device: &wgpu::Device,
    wgsl: &str,
    has_second_input: bool,
) -> (wgpu::ComputePipeline, wgpu::BindGroupLayout) {
    let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("pdc-compute-shader"),
        source: wgpu::ShaderSource::Wgsl(wgsl.into()),
    });

    let mut entries = vec![
        wgpu::BindGroupLayoutEntry {
            binding: 0,
            visibility: wgpu::ShaderStages::COMPUTE,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        },
        wgpu::BindGroupLayoutEntry {
            binding: 1,
            visibility: wgpu::ShaderStages::COMPUTE,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Storage { read_only: true },
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        },
    ];

    if has_second_input {
        entries.push(wgpu::BindGroupLayoutEntry {
            binding: 2,
            visibility: wgpu::ShaderStages::COMPUTE,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Storage { read_only: true },
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        });
        entries.push(wgpu::BindGroupLayoutEntry {
            binding: 3,
            visibility: wgpu::ShaderStages::COMPUTE,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Storage { read_only: false },
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        });
    } else {
        entries.push(wgpu::BindGroupLayoutEntry {
            binding: 2,
            visibility: wgpu::ShaderStages::COMPUTE,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Storage { read_only: false },
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        });
    }

    let bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("pdc-bgl"),
        entries: &entries,
    });

    let pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("pdc-pl"),
        bind_group_layouts: &[&bgl],
        push_constant_ranges: &[],
    });

    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some("pdc-pipeline"),
        layout: Some(&pl),
        module: &shader,
        entry_point: Some("main"),
        compilation_options: wgpu::PipelineCompilationOptions::default(),
        cache: None,
    });

    (pipeline, bgl)
}

struct GpuTimestampResources {
    query_set: wgpu::QuerySet,
    resolve_buffer: wgpu::Buffer,
    staging_buffer: wgpu::Buffer,
}

impl GpuTimestampResources {
    fn new(device: &wgpu::Device) -> Self {
        let query_set = device.create_query_set(&wgpu::QuerySetDescriptor {
            label: Some("pdc-timestamp-query-set"),
            ty: wgpu::QueryType::Timestamp,
            count: 2,
        });
        let resolve_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("pdc-timestamp-resolve"),
            size: 2 * std::mem::size_of::<u64>() as u64,
            usage: wgpu::BufferUsages::QUERY_RESOLVE | wgpu::BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        });
        let staging_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("pdc-timestamp-readback"),
            size: 2 * std::mem::size_of::<u64>() as u64,
            usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        Self {
            query_set,
            resolve_buffer,
            staging_buffer,
        }
    }
}

pub struct GpuSample {
    pub upload_ms: f64,
    pub dispatch_host_ms: f64,
    pub readback_ms: f64,
    pub compute_ms: f64,
    pub end_to_end_ms: f64,
    pub output: Vec<f32>,
}

pub struct GpuBenchmarkRunner<'a> {
    task: TaskKind,
    size: usize,
    inputs: &'a CpuBenchData,
    ctx: GpuContext,
    pipeline: wgpu::ComputePipeline,
    bind_group_layout: wgpu::BindGroupLayout,
    timestamp_resources: Option<GpuTimestampResources>,
    compute_source: GpuComputeSource,
}

impl<'a> GpuBenchmarkRunner<'a> {
    pub fn new(
        task: TaskKind,
        size: usize,
        adapter_index: Option<usize>,
        inputs: &'a CpuBenchData,
    ) -> Result<Self, String> {
        validate_benchmark_size(task, size)?;
        validate_gpu_input_lengths(task, size, inputs)?;
        let ctx = init_gpu(adapter_index)?;
        validate_gpu_buffer_sizes(task, size, inputs, &ctx)?;

        let (wgsl, has_second_input) = match task {
            TaskKind::VecAdd => (include_str!("shaders/vec_add.wgsl"), true),
            TaskKind::MatMul => (include_str!("shaders/matmul.wgsl"), true),
            TaskKind::Reduce => (include_str!("shaders/reduce.wgsl"), true),
            TaskKind::Sobel => (include_str!("shaders/sobel.wgsl"), false),
        };
        let (pipeline, bind_group_layout) =
            create_pipeline(&ctx.device, wgsl, has_second_input);
        let timestamp_resources = ctx
            .timestamp_queries
            .then(|| GpuTimestampResources::new(&ctx.device));
        let compute_source = compute_timing_source(ctx.timestamp_queries);

        Ok(Self {
            task,
            size,
            inputs,
            ctx,
            pipeline,
            bind_group_layout,
            timestamp_resources,
            compute_source,
        })
    }

    pub fn run_sample(&self) -> Result<GpuSample, String> {
        run_single_gpu_pass(
            &self.ctx,
            &self.pipeline,
            &self.bind_group_layout,
            self.task,
            self.size,
            self.inputs,
            self.timestamp_resources.as_ref(),
        )
    }

    pub fn adapter_name(&self) -> &str {
        &self.ctx.adapter_name
    }

    pub fn compute_source(&self) -> GpuComputeSource {
        self.compute_source
    }
}

fn validate_gpu_input_lengths(
    task: TaskKind,
    size: usize,
    inputs: &CpuBenchData,
) -> Result<(), String> {
    validate_benchmark_size(task, size)?;
    let expected_len = if matches!(task, TaskKind::MatMul | TaskKind::Sobel) {
        size.checked_mul(size)
            .ok_or_else(|| format!("{} input size overflows", task.as_str()))?
    } else {
        size
    };
    let has_second_input = matches!(task, TaskKind::VecAdd | TaskKind::Reduce | TaskKind::MatMul);

    if inputs.a.len() != expected_len
        || (has_second_input && inputs.b.len() != expected_len)
    {
        return Err(format!(
            "Input lengths do not match {} size {size}",
            task.as_str()
        ));
    }

    Ok(())
}

fn validate_gpu_buffer_sizes(
    task: TaskKind,
    size: usize,
    inputs: &CpuBenchData,
    ctx: &GpuContext,
) -> Result<(), String> {
    validate_gpu_buffer_limits(
        task,
        size,
        inputs,
        ctx.max_buffer_size,
        ctx.max_storage_buffer_binding_size,
    )
}

fn validate_gpu_buffer_limits(
    task: TaskKind,
    size: usize,
    inputs: &CpuBenchData,
    max_buffer_size: u64,
    max_storage_buffer_binding_size: u32,
) -> Result<(), String> {
    validate_gpu_input_lengths(task, size, inputs)?;
    let output_len = match task {
        TaskKind::VecAdd => size,
        TaskKind::MatMul | TaskKind::Sobel => size
            .checked_mul(size)
            .ok_or_else(|| format!("{} output size overflows", task.as_str()))?,
        TaskKind::Reduce => size.div_ceil(256),
    };
    let byte_len = |elements: usize, label: &str| {
        elements
            .checked_mul(std::mem::size_of::<f32>())
            .and_then(|bytes| u64::try_from(bytes).ok())
            .ok_or_else(|| format!("{label} buffer size overflows"))
    };

    let mut storage_buffers = vec![("input A", byte_len(inputs.a.len(), "Input A")?)];
    if !inputs.b.is_empty() {
        storage_buffers.push(("input B", byte_len(inputs.b.len(), "Input B")?));
    }
    storage_buffers.push(("output", byte_len(output_len, "Output")?));

    let storage_limit = u64::from(max_storage_buffer_binding_size);
    for (label, bytes) in storage_buffers {
        if bytes > max_buffer_size {
            return Err(format!(
                "{label} requires {bytes} bytes, above adapter buffer limit {}",
                max_buffer_size
            ));
        }
        if bytes > storage_limit {
            return Err(format!(
                "{label} requires {bytes} bytes, above adapter storage-buffer limit {storage_limit}"
            ));
        }
    }

    let output_bytes = byte_len(output_len, "Output")?;
    if output_bytes > max_buffer_size {
        return Err(format!(
            "Readback requires {output_bytes} bytes, above adapter buffer limit {}",
            max_buffer_size
        ));
    }
    Ok(())
}

fn run_single_gpu_pass(
    ctx: &GpuContext,
    pipeline: &wgpu::ComputePipeline,
    bgl: &wgpu::BindGroupLayout,
    task: TaskKind,
    size: usize,
    inputs: &CpuBenchData,
    timestamps: Option<&GpuTimestampResources>,
) -> Result<GpuSample, String> {
    let end_to_end_start = Instant::now();
    let device = &ctx.device;
    let queue = &ctx.queue;

    let (workgroups_x, workgroups_y, out_len) = match task {
        TaskKind::VecAdd => (size.div_ceil(256) as u32, 1, size),
        TaskKind::MatMul => {
            let workgroups = size.div_ceil(16) as u32;
            (workgroups, workgroups, size * size)
        }
        TaskKind::Reduce => {
            let workgroups = size.div_ceil(256);
            (workgroups as u32, 1, workgroups)
        }
        TaskKind::Sobel => {
            let workgroups = size.div_ceil(16) as u32;
            (workgroups, workgroups, size * size)
        }
    };

    let uniform_data = Uniforms {
        len_or_n: size as u32,
        _p0: 0,
        _p1: 0,
        _p2: 0,
    };

    let upload_start = Instant::now();
    let uniform_buf = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("uniform-buf"),
        size: std::mem::size_of::<Uniforms>() as u64,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    queue.write_buffer(&uniform_buf, 0, bytemuck::bytes_of(&uniform_data));

    let a_bytes = bytemuck::cast_slice(&inputs.a);
    let a_buf = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("a-buf"),
        size: a_bytes.len() as u64,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    queue.write_buffer(&a_buf, 0, a_bytes);

    let b_buf = if inputs.b.is_empty() {
        None
    } else {
        let b_bytes = bytemuck::cast_slice(&inputs.b);
        let buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("b-buf"),
            size: b_bytes.len() as u64,
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        queue.write_buffer(&buffer, 0, b_bytes);
        Some(buffer)
    };

    let out_byte_size = (out_len * std::mem::size_of::<f32>()) as u64;
    let out_buf = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("out-buf"),
        size: out_byte_size,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
        mapped_at_creation: false,
    });
    let staging_buf = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("staging-buf"),
        size: out_byte_size,
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });

    let mut bg_entries = vec![
        wgpu::BindGroupEntry {
            binding: 0,
            resource: uniform_buf.as_entire_binding(),
        },
        wgpu::BindGroupEntry {
            binding: 1,
            resource: a_buf.as_entire_binding(),
        },
    ];
    if let Some(ref b) = b_buf {
        bg_entries.push(wgpu::BindGroupEntry {
            binding: 2,
            resource: b.as_entire_binding(),
        });
        bg_entries.push(wgpu::BindGroupEntry {
            binding: 3,
            resource: out_buf.as_entire_binding(),
        });
    } else {
        bg_entries.push(wgpu::BindGroupEntry {
            binding: 2,
            resource: out_buf.as_entire_binding(),
        });
    }

    let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("pdc-bg"),
        layout: bgl,
        entries: &bg_entries,
    });

    queue.submit([]);
    device.poll(wgpu::Maintain::Wait);
    let upload_ms = upload_start.elapsed().as_secs_f64() * 1000.0;

    let dispatch_start = Instant::now();
    let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
        label: Some("kernel-encoder"),
    });
    {
        let mut cpass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: Some("pdc-compute-pass"),
            timestamp_writes: timestamps.map(|resources| wgpu::ComputePassTimestampWrites {
                query_set: &resources.query_set,
                beginning_of_pass_write_index: Some(0),
                end_of_pass_write_index: Some(1),
            }),
        });
        cpass.set_pipeline(pipeline);
        cpass.set_bind_group(0, &bind_group, &[]);
        cpass.dispatch_workgroups(workgroups_x, workgroups_y, 1);
    }
    queue.submit(Some(encoder.finish()));
    device.poll(wgpu::Maintain::Wait);
    let dispatch_host_ms = dispatch_start.elapsed().as_secs_f64() * 1000.0;

    let readback_start = Instant::now();
    let mut copy_encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
        label: Some("readback-encoder"),
    });
    copy_encoder.copy_buffer_to_buffer(&out_buf, 0, &staging_buf, 0, out_byte_size);
    queue.submit(Some(copy_encoder.finish()));

    let output_slice = staging_buf.slice(..);
    let (output_tx, output_rx) = mpsc::channel();
    output_slice.map_async(wgpu::MapMode::Read, move |result| {
        let _ = output_tx.send(result);
    });
    device.poll(wgpu::Maintain::Wait);
    output_rx
        .recv()
        .map_err(|error| format!("Output map channel error: {error}"))?
        .map_err(|error| format!("Output buffer map error: {error}"))?;

    let data = output_slice.get_mapped_range();
    let raw_floats: &[f32] = bytemuck::cast_slice(&data);
    let output = match task {
        TaskKind::Reduce => vec![raw_floats.iter().copied().sum()],
        _ => raw_floats.to_vec(),
    };
    drop(data);
    staging_buf.unmap();

    let readback_ms = readback_start.elapsed().as_secs_f64() * 1000.0;
    let end_to_end_ms = end_to_end_start.elapsed().as_secs_f64() * 1000.0;
    let gpu_compute_ms = if let Some(resources) = timestamps {
        let mut query_encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
            label: Some("timestamp-resolve-encoder"),
        });
        query_encoder.resolve_query_set(&resources.query_set, 0..2, &resources.resolve_buffer, 0);
        query_encoder.copy_buffer_to_buffer(
            &resources.resolve_buffer,
            0,
            &resources.staging_buffer,
            0,
            2 * std::mem::size_of::<u64>() as u64,
        );
        queue.submit(Some(query_encoder.finish()));

        let query_slice = resources.staging_buffer.slice(..);
        let (tx, rx) = mpsc::channel();
        query_slice.map_async(wgpu::MapMode::Read, move |result| {
            let _ = tx.send(result);
        });
        device.poll(wgpu::Maintain::Wait);
        rx.recv()
            .map_err(|error| format!("Timestamp map channel error: {error}"))?
            .map_err(|error| format!("Timestamp buffer map error: {error}"))?;
        let query_data = query_slice.get_mapped_range();
        let query_values: &[u64] = bytemuck::cast_slice(&query_data);
        if query_values.len() != 2 {
            return Err("GPU timestamp query returned an invalid sample".to_string());
        }
        let elapsed_ticks = query_values[1]
            .checked_sub(query_values[0])
            .ok_or_else(|| "GPU timestamp query returned reversed timestamps".to_string())?;
        let elapsed_ms = elapsed_ticks as f64 * ctx.timestamp_period_ns as f64 / 1_000_000.0;
        drop(query_data);
        resources.staging_buffer.unmap();
        elapsed_ms
    } else {
        dispatch_host_ms
    };

    Ok(GpuSample {
        upload_ms,
        dispatch_host_ms,
        readback_ms,
        compute_ms: gpu_compute_ms,
        end_to_end_ms,
        output,
    })
}

pub fn run_gpu_benchmark(
    task: TaskKind,
    size: usize,
    warmup: usize,
    iterations: usize,
    adapter_index: Option<usize>,
    inputs: &CpuBenchData,
) -> Result<GpuRunResult, String> {
    let runner = GpuBenchmarkRunner::new(task, size, adapter_index, inputs)?;
    for _ in 0..warmup {
        let _ = runner.run_sample()?;
    }

    let sample_count = iterations.max(1);
    let samples = (0..sample_count)
        .map(|_| runner.run_sample())
        .collect::<Result<Vec<_>, _>>()?;
    summarize_gpu_samples(
        runner.adapter_name().to_string(),
        runner.compute_source(),
        samples,
    )
}

pub fn summarize_gpu_samples(
    adapter_name: String,
    compute_source: GpuComputeSource,
    samples: Vec<GpuSample>,
) -> Result<GpuRunResult, String> {
    if samples.is_empty() {
        return Err("Cannot summarize an empty GPU sample set".to_string());
    }

    let sample_count = samples.len();
    let mut upload_samples = Vec::with_capacity(sample_count);
    let mut dispatch_host_samples = Vec::with_capacity(sample_count);
    let mut readback_samples = Vec::with_capacity(sample_count);
    let mut compute_samples = Vec::with_capacity(sample_count);
    let mut end_to_end_samples = Vec::with_capacity(sample_count);
    let mut output = Vec::new();

    for (index, sample) in samples.into_iter().enumerate() {
        upload_samples.push(sample.upload_ms);
        dispatch_host_samples.push(sample.dispatch_host_ms);
        readback_samples.push(sample.readback_ms);
        compute_samples.push(sample.compute_ms);
        end_to_end_samples.push(sample.end_to_end_ms);
        if index == 0 {
            output = sample.output;
        }
    }

    let upload_timing = TimingSummary::from_samples(&upload_samples)?;
    let dispatch_host_timing = TimingSummary::from_samples(&dispatch_host_samples)?;
    let readback_timing = TimingSummary::from_samples(&readback_samples)?;
    let compute_timing = TimingSummary::from_samples(&compute_samples)?;
    let end_to_end_timing = TimingSummary::from_samples(&end_to_end_samples)?;
    let mean = |values: &[f64]| values.iter().sum::<f64>() / sample_count as f64;

    Ok(GpuRunResult {
        adapter_name,
        upload_ms: mean(&upload_samples),
        kernel_ms: mean(&dispatch_host_samples),
        readback_ms: mean(&readback_samples),
        total_ms: mean(&upload_samples) + mean(&dispatch_host_samples) + mean(&readback_samples),
        sample_count,
        upload_timing,
        dispatch_host_timing,
        readback_timing,
        compute_timing,
        end_to_end_timing,
        compute_source,
        output,
    })
}
