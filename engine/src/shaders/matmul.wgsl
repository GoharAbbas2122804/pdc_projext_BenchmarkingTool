struct Uniforms {
    n: u32,
    _p0: u32,
    _p1: u32,
    _p2: u32,
};

@group(0) @binding(0) var<uniform> params: Uniforms;
@group(0) @binding(1) var<storage, read> a: array<f32>;
@group(0) @binding(2) var<storage, read> b: array<f32>;
@group(0) @binding(3) var<storage, read_write> c: array<f32>;

var<workgroup> tile_a: array<f32, 256>;
var<workgroup> tile_b: array<f32, 256>;

@compute @workgroup_size(16, 16)
fn main(
    @builtin(global_invocation_id) gid: vec3<u32>,
    @builtin(local_invocation_id) lid: vec3<u32>,
) {
    let n = params.n;
    let row = gid.y;
    let col = gid.x;
    var acc: f32 = 0.0;
    let num_tiles = (n + 15u) / 16u;

    for (var t: u32 = 0u; t < num_tiles; t = t + 1u) {
        let tiled_col = t * 16u + lid.x;
        let tiled_row = t * 16u + lid.y;
        let local_idx = lid.y * 16u + lid.x;

        if (row < n && tiled_col < n) {
            tile_a[local_idx] = a[row * n + tiled_col];
        } else {
            tile_a[local_idx] = 0.0;
        }

        if (tiled_row < n && col < n) {
            tile_b[local_idx] = b[tiled_row * n + col];
        } else {
            tile_b[local_idx] = 0.0;
        }

        workgroupBarrier();

        for (var k: u32 = 0u; k < 16u; k = k + 1u) {
            acc = acc + tile_a[lid.y * 16u + k] * tile_b[k * 16u + lid.x];
        }

        workgroupBarrier();
    }

    if (row < n && col < n) {
        c[row * n + col] = acc;
    }
}
