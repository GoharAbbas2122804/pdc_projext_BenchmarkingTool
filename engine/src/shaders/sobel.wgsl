struct Uniforms {
    n: u32,
    _p0: u32,
    _p1: u32,
    _p2: u32,
};

@group(0) @binding(0) var<uniform> params: Uniforms;
@group(0) @binding(1) var<storage, read> img: array<f32>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;

fn sample(r: i32, c: i32, n: i32) -> f32 {
    let cr = clamp(r, 0, n - 1);
    let cc = clamp(c, 0, n - 1);
    return img[u32(cr * n + cc)];
}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let n_u = params.n;
    if (gid.x >= n_u || gid.y >= n_u) {
        return;
    }
    let n = i32(n_u);
    let r = i32(gid.y);
    let c = i32(gid.x);

    let p00 = sample(r - 1, c - 1, n);
    let p01 = sample(r - 1, c,     n);
    let p02 = sample(r - 1, c + 1, n);
    let p10 = sample(r,     c - 1, n);
    let p12 = sample(r,     c + 1, n);
    let p20 = sample(r + 1, c - 1, n);
    let p21 = sample(r + 1, c,     n);
    let p22 = sample(r + 1, c + 1, n);

    let gx = -p00 + p02 - 2.0 * p10 + 2.0 * p12 - p20 + p22;
    let gy = -p00 - 2.0 * p01 - p02 + p20 + 2.0 * p21 + p22;
    out[gid.y * n_u + gid.x] = sqrt(gx * gx + gy * gy);
}
