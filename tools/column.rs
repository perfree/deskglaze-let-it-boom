// Standalone offline volume renderer. Camera coordinates are in screen heights.
// Positive Y goes up from the horizon. Rays travel from +Z towards -Z.
use std::{
    env, fs,
    io::Write,
    sync::atomic::{AtomicUsize, Ordering},
    thread,
};
type Color = [f32; 3];
fn sat(x: f32) -> f32 {
    x.clamp(0., 1.)
}
fn lerp(x: f32, y: f32, k: f32) -> f32 {
    x + k * (y - x)
}
fn smooth(x: f32) -> f32 {
    let k = sat(x);
    k * k * (3. - 2. * k)
}
fn sq(x: f32) -> f32 {
    x * x
}
fn len(x: f32, y: f32) -> f32 {
    (x * x + y * y).sqrt()
}
fn union(x: f32, y: f32, k: f32) -> f32 {
    x.min(y) - 0.25 * k * sq(sat(1. - (x - y).abs() / k))
}
fn add(c: &mut Color, b: Color, s: f32) {
    for i in 0..3 {
        c[i] += b[i] * s
    }
}
fn mix(a: Color, b: Color, s: f32) -> Color {
    std::array::from_fn(|i| lerp(a[i], b[i], s))
}
fn fract(x: f32) -> f32 {
    x - x.floor()
}

struct Grid(Vec<f32>);
impl Grid {
    fn new() -> Self {
        let mut seed = 98273u32;
        Grid(
            (0..64 * 64 * 64)
                .map(|_| {
                    seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                    seed as i32 as f32 / 2147483648.
                })
                .collect(),
        )
    }
    #[inline(always)]
    fn at(&self, x: f32, y: f32, z: f32) -> f32 {
        let (i, j, k) = (x.floor() as i32, y.floor() as i32, z.floor() as i32);
        let (u, v, w) = (
            smooth(x - i as f32),
            smooth(y - j as f32),
            smooth(z - k as f32),
        );
        let f = |a, b, c| self.0[(((a & 63) << 12) + ((b & 63) << 6) + (c & 63)) as usize];
        let plane = |k| {
            lerp(
                lerp(f(k, j, i), f(k, j, i + 1), u),
                lerp(f(k, j + 1, i), f(k, j + 1, i + 1), u),
                v,
            )
        };
        lerp(plane(k), plane(k + 1), w)
    }
    fn turbulence(&self, mut x: f32, mut y: f32, mut z: f32) -> f32 {
        let mut s = 0.;
        let mut a = 0.73;
        for _ in 0..6 {
            s += (0.30 - self.at(x, y, z).abs()) * a;
            (x, y, z) = (
                1.61 * y + 1.27 * z + 19.,
                1.27 * y - 1.61 * z + 7.5,
                2.05 * x + 5.,
            );
            a *= 0.55;
        }
        s
    }
}

// A hot rising core feeds an expanding toroidal vortex. Sample material by
// backtracking the rotation through each cross-section of the ring.
struct Shot<'a> {
    noise: &'a Grid,
    t: f32,
    radius: f32,
    height: f32,
    thick: f32,
    split: f32,
    stem: f32,
    front: f32,
    glow: f32,
    cooling: f32,
}
impl<'a> Shot<'a> {
    fn new(noise: &'a Grid, t: f32) -> Self {
        let rise = 1. - (-1.11 * t).exp();
        Self {
            noise,
            t,
            radius: 0.035 + 0.155 * (1. - (-10. * t).exp()) + 0.54 * (1. - (-0.64 * t).exp()),
            height: 0.015 + 0.48 * rise + 0.012 * t,
            thick: 0.028 + 0.102 * (1. - (-13. * t).exp()) + 0.053 * rise,
            split: smooth((t - 0.16) / 0.78),
            stem: 0.074 + 0.043 * rise,
            front: 0.045 + 0.98 * (1. - (-1.26 * t).exp()) + 0.088 * t,
            glow: 0.97 + 2.0 * (-5.8 * t).exp() - 0.86 * smooth((t - 0.95) / 2.6),
            cooling: 0.20 * smooth(t / 0.81) + 0.39 * smooth((t - 1.2) / 2.5),
        }
    }
    fn atmosphere(&self, x: f32, y: f32) -> Color {
        let n = self.noise;
        let t = self.t;
        let ground = y < 0.;
        let sky = if ground {
            [0.024, 0.013, 0.022]
        } else {
            [0.018, 0.031, 0.061]
        };
        let r = len(x, y * 1.35);
        let rib = n.turbulence(x * 2.5 + 37., y * 5. - t * 0.065, 4.13);
        let haze = (0.61 + rib).max(0.15);
        let mut color = sky;
        let fire = [1., 0.19, 0.016];
        add(
            &mut color,
            [0.11, 0.14, 0.18],
            haze * (1. - smooth(y.abs() * 1.3)) * 0.39,
        );
        add(
            &mut color,
            fire,
            self.glow * (0.075 + haze * 0.45) * (-2.3 * r).exp(),
        );
        // Lateral light and turbulent dust reflected in the foreground.
        let near = if ground { (-y * 3.9).min(1.) } else { 0. };
        let rough = n.turbulence(x * 10. + 27., y * 85. + 13., t * 0.24 + 8.);
        if ground {
            let ripples = n.turbulence(x * 54., y * 365., 7.4);
            let glint = (0.45 + rough * 0.91 + ripples * 0.78).max(0.);
            add(
                &mut color,
                [1.0, 0.22, 0.031],
                glint * self.glow * (1.1 + 1.2 * (-sq(x * 4.)).exp()) * (-near * 2.).exp(),
            );
        }
        let horizon = 0.003 + n.at(21. + x * 11., 2.2, 1.4) * 0.007 + rough * 0.005;
        let flash = (-12. * t).exp();
        let band = (-((y - horizon).abs() / (0.018 + 0.015 * flash))).exp();
        add(
            &mut color,
            [1.0, 0.32, 0.036],
            band * self.glow * (1.4 + flash * 4.) * (1.0 + rough * 0.64),
        );
        add(
            &mut color,
            [1., 0.45, 0.085],
            flash * 5. * (-2.15 * r).exp(),
        );
        color
    }
    // Return signed distance (negative inside), then material temperature and
    // lighting for samples near the surface. The clear volume takes large steps.
    fn sample(&self, x: f32, y: f32, z: f32) -> (f32, f32, f32) {
        let n = self.noise;
        let t = self.t;
        let r = len(x, z);
        let dy = y - self.height;
        let rr = r / self.radius;
        let py = dy / self.thick;
        let ring = len((rr - 0.655) / 0.355, (py + 0.03) / 0.76) - 1.;
        let core = len(
            rr / (0.93 - self.split * 0.12),
            (py - self.split * 0.27) / (1.04 - 0.15 * self.split),
        ) - 1.;
        let cap = lerp(core, union(core, ring, 0.38), self.split) * self.thick;
        let bend = self.stem * (1. + 0.14 * (y * 22. - t * 6.).sin());
        let column_r = bend + 0.117 * sq(sat(1. - y / 0.21)) + 0.095 * sq(sat(1. + dy / 0.19));
        let stem = (r - column_r).max(dy).max(-y - 0.025);
        let main = union(stem, cap, 0.064).max(-y - 0.015);
        // Dust travels over the ground towards the camera and out to the sides.
        let wall_y = y + z * 0.207;
        let wall_h =
            (0.012 + 0.106 * (1. - (-1.55 * t).exp())) * (0.87 + 0.13 * (x * 15. - t).cos());
        let wall = union(
            len((r - self.front) * 0.65, wall_y - 0.004) - wall_h,
            (wall_y.abs() - wall_h * 0.21).max((r - self.front) * 0.53),
            0.042,
        )
        .max(-z * 0.66 - 0.004)
        .max(-wall_y - 0.009);
        let distance = wall.min(main);
        if distance > 0.124 {
            return (distance, 0., 0.);
        }
        let (mut a, mut b, mut c, k, base, light, grain) = if wall < main {
            let shift = r - self.front;
            let (s, co) = (3.4 * t + 6. * shift).sin_cos();
            let f = (shift * co - wall_y * s - shift) * 0.75;
            let radial = 1. + f / r.max(0.02) * sat(1. + shift * 3.1);
            (
                x * radial * 9.2,
                lerp(
                    wall_y - t * 0.21,
                    shift * s + wall_y * co,
                    smooth(1. + shift * 3.1),
                ) * 9.6
                    + 9.,
                z * radial * 9.2,
                wall_h * 0.79,
                0.73 - 0.135 * t - 0.16 * sat(z * 1.6) + 0.13 * sat(-shift * 6.),
                0.52 - 0.31 * z,
                0.24,
            )
        } else if stem < cap {
            let angle = y * 4. - t * 1.3;
            let (s, co) = angle.sin_cos();
            (
                (x * co - z * s) * 11.5,
                (y - 0.54 * t) * 7.8 + 10.,
                (x * s + z * co) * 11.5,
                0.12,
                1.13 - self.cooling - r * 1.09 + 0.22 * sat(1. - y * 4.0),
                0.78,
                0.43,
            )
        } else {
            let px = (rr - 0.59) * 1.94;
            let angle = (0.78 * t + 0.18) * (1.0 - 0.32 * sat(len(px, py))) * self.split;
            let (s, co) = angle.sin_cos();
            let back = 0.59 + (px * co - py * s) / 1.94;
            let radial = lerp(1., back / rr.max(0.04), smooth(rr * 3.0));
            let drift = 0.82 + 0.18 * self.split;
            (
                x * (0.4 + 0.60 * radial) * 8.4 * drift + 6.,
                (px * s * 1.31 + py * co) * self.thick * 8.6 + 21.,
                z * (0.4 + 0.60 * radial) * 8.4 * drift + 13.,
                self.thick * 0.67,
                0.95 - self.cooling - 0.103 * py - 0.065 * rr,
                0.57 - 0.23 * py - 0.13 * rr,
                0.20,
            )
        };
        let bulge = n.at(
            x * 7.8 - t * 0.15,
            (y - self.height) * 8.3 - t * 0.29,
            z * 7.8 + 6.,
        );
        let curl = n.at(x * 15.4 + 25., y * 14.1 - t * 1.14, z * 13.9 + 8.);
        a += 0.47 * bulge;
        b += 0.39 * curl;
        c += 0.45 * bulge;
        let warp = n.at(a * 0.58, b * 0.58, c * 0.58);
        a += 0.53 * warp + t * 0.12;
        b += 0.61 * warp;
        c += 0.22 * warp;
        let lumps = n.at(a, b, c);
        let texture = n.turbulence(a * 1.91, b * 1.91, c * 1.91 + t * grain);
        let eddies = n.turbulence(
            x * 32. + bulge * 2. + 5.,
            (y - self.height) * 31. - t * 1.7 + warp * 1.8,
            z * 32. + 6.,
        );
        let d = distance
            - k * (lumps * 0.47
                + texture * 0.46
                + warp * 0.20
                + bulge * 0.54
                + curl * 0.23
                + eddies * 0.39);
        let heat = base - 0.31 * lumps - 0.62 * texture - 0.57 * eddies + 0.21 * warp
            - 0.21 * bulge
            - 0.06 * curl
            + 0.23 * sat(-d * 17.)
            + 0.28 * n.at(a * 2.4 + 29., b * 2.4, c * 2.4)
            + 0.15 * n.at(a * 6.2, b * 6.2 + t, c * 6.2);
        (
            d,
            heat,
            light + texture * 0.42 - 0.61 * eddies - 0.11 * lumps,
        )
    }
    fn pixel(&self, x: f32, y: f32) -> Color {
        let bg = self.atmosphere(x, y);
        let mut color = [0.; 3];
        let mut trans = 1.;
        let far = (self.front + 0.29).min(1.61);
        let mut z = if y > 0.242 { self.radius + 0.27 } else { far };
        let stop = -z;
        let step = 0.0047f32;
        let jitter = fract((x * 1618.3 + y * 522.9).sin() * 1663.2);
        z -= jitter * step;
        while z > stop && trans > 0.012 {
            let (d, temp, light) = self.sample(x, y, z);
            if d > 0.124 {
                z -= (d - 0.087).min(0.22) * 0.67;
                continue;
            }
            if d > 0.011 {
                z -= step.max(d * 0.36);
                continue;
            }
            let f = smooth((0.012 - d) / 0.027);
            let density = f * 0.55;
            // Hot gases glow through a cooler skin. Darker outflow retains an
            // orange bounce from below and a blue rim on its upper surfaces.
            let flame = thermal(temp);
            let mut gas = flame;
            let lighting = light.max(0.) * self.glow;
            add(&mut gas, [0.14, 0.026, 0.003], lighting * lighting);
            add(
                &mut gas,
                [0.046, 0.048, 0.057],
                (1. - light + temp * 0.23 + 0.05).max(0.) * 1.13,
            );
            add(&mut color, gas, trans * density);
            trans *= 1. - density;
            z -= step;
        }
        add(&mut color, bg, trans);
        let r = len(x, y * 1.25);
        let flare = self.glow * (0.72 + 4.6 * (-self.t * 4.).exp());
        let row = (-y.abs() * 148. - self.t * 4.5).exp();
        let dust = (-sq((y + self.front * 0.208) * 24.)).exp();
        add(
            &mut color,
            [1., 0.18, 0.012],
            flare * ((-5.9 * r).exp() + row * 1.8 + dust * 0.34 * (-self.t * 0.65).exp()),
        );
        let vignette = 1. - 0.35 * sat(0.58 * x * x + 1.35 * sq(y - 0.29));
        for v in &mut color {
            *v *= vignette
        }
        color
    }
}
fn thermal(t: f32) -> Color {
    let p = [
        [0.006, 0.004, 0.009],
        [0.031, 0.01, 0.009],
        [0.23, 0.021, 0.002],
        [1.16, 0.082, 0.004],
        [2.8, 0.345, 0.016],
        [5.0, 1.22, 0.108],
        [6.1, 3.61, 0.96],
        [8.1, 6., 3.9],
    ];
    let f = (t * 6.45 - 1.6).clamp(0., 6.999);
    mix(p[f as usize], p[f as usize + 1], fract(f))
}

// Scattered light at three spatial scales, before tone mapping.
fn bloom(pixels: &mut [Color], w: usize, h: usize) {
    let mut a: Vec<Color> = pixels
        .iter()
        .map(|c| {
            let k = sat((c[0] + c[1] * 0.42 - 0.85) * 0.43);
            [c[0] * k, c[1] * k, c[2] * k]
        })
        .collect();
    let mut b = a.clone();
    for (span, gain) in [(0.008, 0.17), (0.029, 0.14), (0.094, 0.135)] {
        let radius = (span * h as f32).ceil() as usize;
        for _ in 0..2 {
            for (stride, count, rows, pitch) in [(1, w, h, w), (w, h, w, 1)] {
                for j in 0..rows {
                    let off = j * pitch;
                    let mut sum = [0.; 3];
                    for i in 0..count + radius {
                        if i < count {
                            add(&mut sum, a[off + i * stride], 1.);
                        }
                        if i > 2 * radius {
                            add(&mut sum, a[off + (i - 2 * radius - 1) * stride], -1.);
                        }
                        if i >= radius {
                            let div = ((i + 1).min(count) - (i.saturating_sub(2 * radius))) as f32;
                            b[off + (i - radius) * stride] = sum.map(|v| v / div);
                        }
                    }
                }
                std::mem::swap(&mut a, &mut b);
            }
        }
        for (p, glow) in pixels.iter_mut().zip(&a) {
            add(p, *glow, gain);
        }
    }
}
fn render(grid: &Grid, frame: usize, width: usize) {
    let h = width / 2;
    let shot = Shot::new(grid, 0.009 + frame as f32 / 24.);
    let mut pixels = Vec::with_capacity(width * h);
    for y in 0..h {
        for x in 0..width {
            pixels.push(shot.pixel(
                (x as f32 - width as f32 * 0.394) / h as f32,
                0.747 - y as f32 / h as f32,
            ));
        }
    }
    bloom(&mut pixels, width, h);
    let mut data = Vec::with_capacity(pixels.len() * 3);
    for p in pixels {
        for v in p {
            let y = (v - 0.012).max(0.);
            data.push((255. * sat(1. - (-y * 1.14).exp()).powf(0.63)) as u8);
        }
    }
    let mut f = fs::File::create(format!("dist/bake/f{frame:03}.ppm")).unwrap();
    write!(f, "P6\n{width} {h}\n255\n").unwrap();
    f.write_all(&data).unwrap();
}
fn main() {
    let grid = Grid::new();
    let args: Vec<usize> = env::args().skip(1).map(|s| s.parse().unwrap()).collect();
    let width = args.first().copied().unwrap_or(1024);
    let frames = if args.len() > 1 {
        args[1..].to_vec()
    } else {
        (0..88).collect()
    };
    fs::create_dir_all("dist/bake").unwrap();
    let next = AtomicUsize::new(0);
    let total = frames.len();
    let clock = std::time::Instant::now();
    thread::scope(|scope| {
        for _ in 0..thread::available_parallelism().unwrap().get().min(10) {
            scope.spawn(|| loop {
                let n = next.fetch_add(1, Ordering::Relaxed);
                if n >= total {
                    break;
                }
                render(&grid, frames[n], width);
                if n % 8 == 0 {
                    println!(
                        "frame {} of {total}: {:.2}s",
                        n + 1,
                        clock.elapsed().as_secs_f32()
                    );
                }
            });
        }
    });
}
