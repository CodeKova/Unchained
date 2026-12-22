export interface QuantizedInt8Vector {
  readonly data: Int8Array;
  readonly scale: number;
  readonly dimensions: number;
}

/**
 * Truncates a vector to at most `dimensions` elements (Matryoshka prefix)
 * and L2-normalizes it to unit length. Zero or non-finite vectors safely
 * produce an all-zero Float32Array without NaN.
 */
export function truncateAndNormalizeL2(
  vec: readonly number[] | Float32Array,
  dimensions: number,
): Float32Array {
  const targetLen = Math.max(0, Math.min(vec.length, Math.floor(dimensions)));
  const out = new Float32Array(targetLen);
  if (targetLen === 0) {
    return out;
  }

  let sumSq = 0;
  for (let i = 0; i < targetLen; i++) {
    const raw = vec[i] ?? 0;
    const val = Number.isFinite(raw) ? raw : 0;
    out[i] = val;
    sumSq += val * val;
  }

  const norm = Math.sqrt(sumSq);
  if (norm === 0 || !Number.isFinite(norm)) {
    out.fill(0);
    return out;
  }

  const invNorm = 1 / norm;
  for (let i = 0; i < targetLen; i++) {
    out[i] = (out[i] ?? 0) * invNorm;
  }
  return out;
}

/**
 * Symmetric Int8 quantization: `scale = max(|v|) / 127`, storing each value
 * clamped to `[-127, 127]`. Footprint is `dimensions` bytes (`Int8Array`) +
 * 4 bytes (`Float32` scale) = `dimensions + 4` bytes (772 bytes for 768 dims).
 */
export function quantizeInt8Symmetric(
  unitVec: readonly number[] | Float32Array,
): QuantizedInt8Vector {
  const dimensions = unitVec.length;
  const data = new Int8Array(dimensions);
  if (dimensions === 0) {
    return { data, scale: 0, dimensions: 0 };
  }

  let maxAbs = 0;
  for (let i = 0; i < dimensions; i++) {
    const raw = unitVec[i] ?? 0;
    if (!Number.isFinite(raw)) {
      continue;
    }
    const abs = Math.abs(raw);
    if (abs > maxAbs) {
      maxAbs = abs;
    }
  }

  if (maxAbs === 0) {
    return { data, scale: 0, dimensions };
  }

  const scale = maxAbs / 127;
  const invScale = 1 / scale;
  for (let i = 0; i < dimensions; i++) {
    const raw = unitVec[i] ?? 0;
    if (!Number.isFinite(raw)) {
      data[i] = 0;
      continue;
    }
    const q = Math.round(raw * invScale);
    data[i] = q > 127 ? 127 : q < -127 ? -127 : q;
  }

  return { data, scale, dimensions };
}

/**
 * Reconstructs an approximate Float32 vector from symmetric Int8 + scale.
 */
export function dequantizeInt8Symmetric(
  q: Int8Array,
  scale: number,
): Float32Array {
  const out = new Float32Array(q.length);
  if (scale === 0 || !Number.isFinite(scale)) {
    return out;
  }
  for (let i = 0; i < q.length; i++) {
    out[i] = (q[i] ?? 0) * scale;
  }
  return out;
}

/**
 * Approximate cosine similarity between two unit-normalized vectors stored in
 * symmetric Int8 + scale form using an integer dot product loop in V8.
 */
export function cosineInt8Scaled(
  qA: Int8Array,
  scaleA: number,
  qB: Int8Array,
  scaleB: number,
): number {
  if (scaleA === 0 || scaleB === 0 || !Number.isFinite(scaleA) || !Number.isFinite(scaleB)) {
    return 0;
  }
  const len = Math.min(qA.length, qB.length);
  if (len === 0) {
    return 0;
  }
  let dot = 0;
  for (let i = 0; i < len; i++) {
    dot += (qA[i] ?? 0) * (qB[i] ?? 0);
  }
  return dot * scaleA * scaleB;
}

/**
 * Returns the stored payload footprint in bytes (`Int8Array` + `Float32` scale).
 */
export function quantizedByteSize(dimensions: number): number {
  return Math.max(0, Math.floor(dimensions)) + 4;
}
