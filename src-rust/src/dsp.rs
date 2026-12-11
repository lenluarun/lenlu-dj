//! Pure-std stereo 10-Band Peaking Graphic EQ & Schroeder Stereo Reverb DSP Engine
//! Developed by Arunesh · Lenlu Groups

use std::f64::consts::PI;

pub const EQ_BAND_FREQS: [f64; 10] = [
    31.0, 62.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0,
];

#[derive(Clone, Copy, Debug)]
pub struct Biquad {
    b0: f64,
    b1: f64,
    b2: f64,
    a1: f64,
    a2: f64,
    z1_l: f64,
    z2_l: f64,
    z1_r: f64,
    z2_r: f64,
}

impl Biquad {
    pub fn peaking(sample_rate: f64, freq: f64, q: f64, gain_db: f64) -> Self {
        let mut s = Self {
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            a1: 0.0,
            a2: 0.0,
            z1_l: 0.0,
            z2_l: 0.0,
            z1_r: 0.0,
            z2_r: 0.0,
        };
        s.set_peaking(sample_rate, freq, q, gain_db);
        s
    }

    pub fn set_peaking(&mut self, sample_rate: f64, freq: f64, q: f64, gain_db: f64) {
        let clamped_db = gain_db.clamp(-12.0, 12.0);
        if clamped_db.abs() < 1e-4 {
            self.b0 = 1.0;
            self.b1 = 0.0;
            self.b2 = 0.0;
            self.a1 = 0.0;
            self.a2 = 0.0;
            return;
        }
        let a = 10.0_f64.powf(clamped_db / 40.0);
        let omega = 2.0 * PI * (freq.clamp(10.0, sample_rate * 0.45)) / sample_rate;
        let sin_w = omega.sin();
        let cos_w = omega.cos();
        let alpha = sin_w / (2.0 * q.max(0.25));

        let b0 = 1.0 + alpha * a;
        let b1 = -2.0 * cos_w;
        let b2 = 1.0 - alpha * a;
        let a0 = 1.0 + alpha / a;
        let a1 = -2.0 * cos_w;
        let a2 = 1.0 - alpha / a;

        self.b0 = b0 / a0;
        self.b1 = b1 / a0;
        self.b2 = b2 / a0;
        self.a1 = a1 / a0;
        self.a2 = a2 / a0;
    }

    #[inline]
    pub fn process_stereo(&mut self, in_l: f64, in_r: f64) -> (f64, f64) {
        let out_l = self.b0 * in_l + self.z1_l;
        self.z1_l = self.b1 * in_l - self.a1 * out_l + self.z2_l;
        self.z2_l = self.b2 * in_l - self.a2 * out_l;

        let out_r = self.b0 * in_r + self.z1_r;
        self.z1_r = self.b1 * in_r - self.a1 * out_r + self.z2_r;
        self.z2_r = self.b2 * in_r - self.a2 * out_r;

        (out_l, out_r)
    }

    pub fn reset_state(&mut self) {
        self.z1_l = 0.0;
        self.z2_l = 0.0;
        self.z1_r = 0.0;
        self.z2_r = 0.0;
    }
}

#[derive(Clone, Debug)]
pub struct TenBandEq {
    sample_rate: f64,
    pub enabled: bool,
    pub gains_db: [f64; 10],
    filters: [Biquad; 10],
}

impl TenBandEq {
    pub fn new(sample_rate: f64) -> Self {
        let sr = sample_rate.max(8000.0);
        let filters = std::array::from_fn(|i| Biquad::peaking(sr, EQ_BAND_FREQS[i], 1.4, 0.0));
        Self {
            sample_rate: sr,
            enabled: true,
            gains_db: [0.0; 10],
            filters,
        }
    }

    pub fn set_band(&mut self, index: usize, gain_db: f64) {
        if index >= 10 {
            return;
        }
        let g = gain_db.clamp(-12.0, 12.0);
        self.gains_db[index] = g;
        self.filters[index].set_peaking(self.sample_rate, EQ_BAND_FREQS[index], 1.4, g);
    }

    pub fn reset(&mut self) {
        for i in 0..10 {
            self.set_band(i, 0.0);
            self.filters[i].reset_state();
        }
    }

    #[inline]
    pub fn process_stereo(&mut self, mut l: f64, mut r: f64) -> (f64, f64) {
        if !self.enabled {
            return (l, r);
        }
        for filter in &mut self.filters {
            let (nl, nr) = filter.process_stereo(l, r);
            l = nl;
            r = nr;
        }
        (l, r)
    }
}

#[derive(Clone, Debug)]
struct Comb {
    buf: Vec<f64>,
    idx: usize,
    filter_store: f64,
}

impl Comb {
    fn new(delay_samples: usize) -> Self {
        Self {
            buf: vec![0.0; delay_samples.max(1)],
            idx: 0,
            filter_store: 0.0,
        }
    }

    #[inline]
    fn process(&mut self, input: f64, feedback: f64, damp: f64) -> f64 {
        let output = self.buf[self.idx];
        self.filter_store = output * (1.0 - damp) + self.filter_store * damp;
        self.buf[self.idx] = input + self.filter_store * feedback;
        self.idx += 1;
        if self.idx >= self.buf.len() {
            self.idx = 0;
        }
        output
    }

    fn clear(&mut self) {
        self.buf.fill(0.0);
        self.filter_store = 0.0;
    }
}

#[derive(Clone, Debug)]
struct Allpass {
    buf: Vec<f64>,
    idx: usize,
}

impl Allpass {
    fn new(delay_samples: usize) -> Self {
        Self {
            buf: vec![0.0; delay_samples.max(1)],
            idx: 0,
        }
    }

    #[inline]
    fn process(&mut self, input: f64) -> f64 {
        let buffered = self.buf[self.idx];
        let output = -input + buffered;
        self.buf[self.idx] = input + buffered * 0.5;
        self.idx += 1;
        if self.idx >= self.buf.len() {
            self.idx = 0;
        }
        output
    }

    fn clear(&mut self) {
        self.buf.fill(0.0);
    }
}

#[derive(Clone, Debug)]
pub struct StereoReverb {
    sample_rate: f64,
    pub enabled: bool,
    pub wet_mix: f64,
    pub decay_sec: f64,
    pub pre_delay_ms: f64,
    pub damping_hz: f64,
    pre_buf_l: Vec<f64>,
    pre_buf_r: Vec<f64>,
    pre_idx: usize,
    combs_l: Vec<Comb>,
    combs_r: Vec<Comb>,
    allpass_l: Vec<Allpass>,
    allpass_r: Vec<Allpass>,
}

impl StereoReverb {
    pub fn new(sample_rate: f64) -> Self {
        let sr = sample_rate.max(8000.0);
        let scale = sr / 44100.0;
        let comb_tunings = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
        let ap_tunings = [556, 441, 341, 225];
        let max_pre = ((0.15 * sr) as usize).max(64);
        Self {
            sample_rate: sr,
            enabled: true,
            wet_mix: 0.0,
            decay_sec: 1.35,
            pre_delay_ms: 18.0,
            damping_hz: 5400.0,
            pre_buf_l: vec![0.0; max_pre],
            pre_buf_r: vec![0.0; max_pre],
            pre_idx: 0,
            combs_l: comb_tunings
                .iter()
                .map(|t| Comb::new((*t as f64 * scale) as usize))
                .collect(),
            combs_r: comb_tunings
                .iter()
                .map(|t| Comb::new(((*t + 23) as f64 * scale) as usize))
                .collect(),
            allpass_l: ap_tunings
                .iter()
                .map(|t| Allpass::new((*t as f64 * scale) as usize))
                .collect(),
            allpass_r: ap_tunings
                .iter()
                .map(|t| Allpass::new(((*t + 23) as f64 * scale) as usize))
                .collect(),
        }
    }

    pub fn reset(&mut self) {
        self.wet_mix = 0.0;
        self.decay_sec = 1.35;
        self.pre_delay_ms = 18.0;
        self.damping_hz = 5400.0;
        self.enabled = true;
        self.pre_buf_l.fill(0.0);
        self.pre_buf_r.fill(0.0);
        for c in &mut self.combs_l {
            c.clear();
        }
        for c in &mut self.combs_r {
            c.clear();
        }
        for a in &mut self.allpass_l {
            a.clear();
        }
        for a in &mut self.allpass_r {
            a.clear();
        }
    }

    pub fn process_stereo(&mut self, dry_l: f64, dry_r: f64) -> (f64, f64) {
        if !self.enabled || self.wet_mix <= 0.0001 {
            return (dry_l, dry_r);
        }
        let wet = self.wet_mix.clamp(0.0, 1.0);
        let pre_samples = (((self.pre_delay_ms.clamp(0.0, 120.0) / 1000.0) * self.sample_rate)
            as usize)
            .min(self.pre_buf_l.len().saturating_sub(1));
        let read_idx = (self.pre_idx + self.pre_buf_l.len() - pre_samples) % self.pre_buf_l.len();
        self.pre_buf_l[self.pre_idx] = dry_l;
        self.pre_buf_r[self.pre_idx] = dry_r;
        let delayed_l = self.pre_buf_l[read_idx];
        let delayed_r = self.pre_buf_r[read_idx];
        self.pre_idx = (self.pre_idx + 1) % self.pre_buf_l.len();

        let mono_in = (delayed_l + delayed_r) * 0.015;
        let feedback = (0.72 + (self.decay_sec.clamp(0.2, 4.5) - 0.2) / 4.3 * 0.24).min(0.96);
        let damp = (1.0 - (self.damping_hz.clamp(1200.0, 12000.0) - 1200.0) / 10800.0 * 0.65)
            .clamp(0.15, 0.85);

        let mut acc_l = 0.0;
        let mut acc_r = 0.0;
        for c in &mut self.combs_l {
            acc_l += c.process(mono_in, feedback, damp);
        }
        for c in &mut self.combs_r {
            acc_r += c.process(mono_in, feedback, damp);
        }
        for a in &mut self.allpass_l {
            acc_l = a.process(acc_l);
        }
        for a in &mut self.allpass_r {
            acc_r = a.process(acc_r);
        }

        let out_l = dry_l * (1.0 - wet * 0.35) + acc_l * wet;
        let out_r = dry_r * (1.0 - wet * 0.35) + acc_r * wet;
        (out_l, out_r)
    }
}

pub struct DualDeckEngine {
    pub deck_a_eq: TenBandEq,
    pub deck_b_eq: TenBandEq,
    pub deck_a_rev: StereoReverb,
    pub deck_b_rev: StereoReverb,
}

impl DualDeckEngine {
    pub fn new(sample_rate: f64) -> Self {
        Self {
            deck_a_eq: TenBandEq::new(sample_rate),
            deck_b_eq: TenBandEq::new(sample_rate),
            deck_a_rev: StereoReverb::new(sample_rate),
            deck_b_rev: StereoReverb::new(sample_rate),
        }
    }

    pub fn process_deck(&mut self, deck: usize, l: f64, r: f64) -> (f64, f64) {
        if deck == 0 {
            let (el, er) = self.deck_a_eq.process_stereo(l, r);
            self.deck_a_rev.process_stereo(el, er)
        } else {
            let (el, er) = self.deck_b_eq.process_stereo(l, r);
            self.deck_b_rev.process_stereo(el, er)
        }
    }
}

pub fn run_selftest() -> Result<(), String> {
    let mut eng = DualDeckEngine::new(48000.0);
    // Flat pass-through check
    let (ol, or) = eng.process_deck(0, 0.5, -0.5);
    if (ol - 0.5).abs() > 1e-9 || (or + 0.5).abs() > 1e-9 {
        return Err("Flat EQ + dry reverb failed unity check".into());
    }
    // EQ boost & Reverb wet tail check
    eng.deck_a_eq.set_band(2, 6.0);
    eng.deck_a_rev.wet_mix = 0.5;
    eng.deck_a_rev.pre_delay_ms = 0.0;
    let mut tail_energy = 0.0;
    for i in 0..8000 {
        let s = if i == 0 { 1.0 } else { 0.0 };
        let (l, r) = eng.process_deck(0, s, s);
        if i > 1000 {
            tail_energy += l * l + r * r;
        }
    }
    if tail_energy <= 1e-5 {
        return Err("Reverb tail failed to produce energy".into());
    }
    eng.deck_a_eq.reset();
    eng.deck_a_rev.reset();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn selftest_passes() {
        assert!(run_selftest().is_ok());
    }

    #[test]
    fn eq_bypass_preserves_signal() {
        let mut eq = TenBandEq::new(44100.0);
        eq.set_band(0, 12.0);
        eq.enabled = false;
        let (l, r) = eq.process_stereo(0.25, -0.75);
        assert!((l - 0.25).abs() < 1e-12);
        assert!((r + 0.75).abs() < 1e-12);
    }

    #[test]
    fn eq_boost_increases_rms() {
        let mut eq = TenBandEq::new(48000.0);
        eq.set_band(5, 9.0); // 1kHz boost
        let mut rms_in = 0.0;
        let mut rms_out = 0.0;
        for i in 0..1000 {
            let x = (2.0 * PI * 1000.0 * (i as f64) / 48000.0).sin() * 0.2;
            let (y, _) = eq.process_stereo(x, x);
            rms_in += x * x;
            rms_out += y * y;
        }
        assert!(rms_out > rms_in * 2.0);
    }

    #[test]
    fn reverb_reset_restores_dry() {
        let mut rev = StereoReverb::new(48000.0);
        rev.wet_mix = 0.8;
        rev.process_stereo(1.0, 1.0);
        rev.reset();
        let (l, r) = rev.process_stereo(0.3, -0.4);
        assert!((l - 0.3).abs() < 1e-12);
        assert!((r + 0.4).abs() < 1e-12);
    }
}
