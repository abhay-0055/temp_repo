/**
 * FR-07 — FFmpeg Pipeline Service
 *
 * processVideo(rawVideoPath, eventConfig) runs two-pass FFmpeg processing:
 *   1. Normalise to 1080 px height
 *   2. Apply slow-motion via setpts multiplier (video) + atempo chain (audio)
 *   3. Composite up to 3 PNG logo overlays at event-configured x/y/w/h positions
 *   4. Mix background music MP3 via amix
 *   5. Two-pass H.264 encode to stay within WhatsApp's 16 MB file-size cap
 *
 * FFmpeg is invoked as a child_process (spawn). A configurable timeout kills
 * the process on hang; the promise rejects so the session can be marked failed
 * while the app continues accepting new sessions.
 *
 * All filter parameters are derived exclusively from eventConfig — zero
 * hardcoded filter values.
 */

import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { logger } from './logger';
import type { Event } from '../../shared/types';

const MODULE = 'FFmpeg';
const FFMPEG_CMD = 'ffmpeg';
const FFPROBE_CMD = 'ffprobe';

/** WhatsApp video file size limit enforced by Meta. */
const WHATSAPP_MAX_BYTES = 16 * 1024 * 1024;
/** Target 95% of the cap to leave headroom for container overhead. */
const TARGET_SIZE_BYTES = Math.floor(WHATSAPP_MAX_BYTES * 0.95);
/** Audio bitrate reserved when computing video target bitrate (bps). */
const AUDIO_BITRATE_BPS = 128_000;
/** Minimum acceptable video bitrate to avoid unusable quality (bps). */
const MIN_VIDEO_BITRATE_BPS = 200_000;
/** Default per-pass FFmpeg timeout: 5 minutes. */
export const DEFAULT_FFMPEG_TIMEOUT_MS = 5 * 60 * 1000;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Build an atempo filter chain that achieves the target slow-motion factor.
 * The atempo filter only accepts values in [0.5, 2.0], so extreme factors
 * are achieved by chaining multiple atempo filters whose product equals the
 * target factor.
 *
 * Examples:
 *   factor=0.5  → "atempo=0.500000"
 *   factor=0.25 → "atempo=0.5,atempo=0.500000"
 *   factor=1.0  → "atempo=1.0"  (no-op, always emitted for consistent graph)
 */
function buildAtempoChain(slowMotionFactor: number): string {
  if (Math.abs(slowMotionFactor - 1.0) < 1e-9) return 'atempo=1.0';

  const filters: string[] = [];
  let remaining = slowMotionFactor;

  if (remaining < 1.0) {
    // Slowing down — atempo floor is 0.5
    while (remaining < 0.5) {
      filters.push('atempo=0.5');
      remaining = remaining / 0.5; // equivalent to remaining * 2
    }
  } else {
    // Speeding up — atempo ceiling is 2.0
    while (remaining > 2.0) {
      filters.push('atempo=2.0');
      remaining = remaining / 2.0;
    }
  }
  filters.push(`atempo=${remaining.toFixed(6)}`);
  return filters.join(',');
}

interface FilterGraph {
  /** Value for the FFmpeg -filter_complex argument. */
  filterComplex: string;
  /** Output stream label for the final video to -map. */
  videoOutLabel: string;
  /** Output stream label for the final audio to -map. */
  audioOutLabel: string;
  /** Additional input file paths (logos + music), in index order. */
  extraInputs: string[];
}

/**
 * Build the complete FFmpeg filter_complex string and associated metadata.
 * Input 0 is always the raw video. Logos and music are assigned sequential
 * indices starting at 1.
 */
function buildFilterGraph(event: Event): FilterGraph {
  const parts: string[] = [];
  const extraInputs: string[] = [];
  let nextInputIdx = 1;

  // Collect only logos that are fully configured (path + all four dimensions).
  const logos = (
    [
      { path: event.logo1Path, x: event.logo1X, y: event.logo1Y, w: event.logo1W, h: event.logo1H },
      { path: event.logo2Path, x: event.logo2X, y: event.logo2Y, w: event.logo2W, h: event.logo2H },
      { path: event.logo3Path, x: event.logo3X, y: event.logo3Y, w: event.logo3W, h: event.logo3H },
    ] as Array<{ path: string | null; x: number | null; y: number | null; w: number | null; h: number | null }>
  ).filter(
    (l): l is { path: string; x: number; y: number; w: number; h: number } =>
      l.path !== null && l.x !== null && l.y !== null && l.w !== null && l.h !== null,
  );

  const logoInputIndices: number[] = logos.map(() => nextInputIdx++);
  const musicInputIdx: number | null = event.musicPath !== null ? nextInputIdx++ : null;

  logos.forEach((l) => extraInputs.push(l.path));
  if (event.musicPath !== null) extraInputs.push(event.musicPath);

  // ── Video chain ──────────────────────────────────────────────────────────

  // 1. Normalise to 1080 px height; -2 keeps width divisible by 2.
  parts.push(`[0:v]scale=-2:1080[v_norm]`);

  // 2. Slow motion: multiply PTS by 1/factor (e.g. factor=0.5 → PTS*2 = half speed).
  const ptsFactor = (1.0 / event.slowMotionFactor).toFixed(6);
  parts.push(`[v_norm]setpts=${ptsFactor}*PTS[v_slow]`);

  // 3. Logo overlays: scale each PNG to configured dimensions, then overlay.
  let currentVideoLabel = 'v_slow';
  logos.forEach((logo, i) => {
    const scaledLabel = `ls${i + 1}`;
    const overlaidLabel = `v_logo${i + 1}`;
    parts.push(`[${logoInputIndices[i]}:v]scale=${logo.w}:${logo.h}[${scaledLabel}]`);
    parts.push(`[${currentVideoLabel}][${scaledLabel}]overlay=${logo.x}:${logo.y}[${overlaidLabel}]`);
    currentVideoLabel = overlaidLabel;
  });

  // ── Audio chain ──────────────────────────────────────────────────────────

  // 4. Slow motion on audio via atempo chain.
  const atempoChain = buildAtempoChain(event.slowMotionFactor);
  parts.push(`[0:a]${atempoChain}[a_slow]`);

  // 5. Mix background music (duration=first: audio ends when slowed video ends).
  let audioOutLabel: string;
  if (musicInputIdx !== null) {
    parts.push(`[a_slow][${musicInputIdx}:a]amix=inputs=2:duration=first[a_mixed]`);
    audioOutLabel = 'a_mixed';
  } else {
    audioOutLabel = 'a_slow';
  }

  return {
    filterComplex: parts.join(';'),
    videoOutLabel: currentVideoLabel,
    audioOutLabel,
    extraInputs,
  };
}

/**
 * Compute the target video bitrate (bps) needed to produce an output file
 * close to TARGET_SIZE_BYTES for the given duration.
 */
function computeVideoBitrateBps(outputDurationS: number): number {
  const totalBits = TARGET_SIZE_BYTES * 8;
  const audioBits = AUDIO_BITRATE_BPS * outputDurationS;
  const bitrate = Math.floor((totalBits - audioBits) / outputDurationS);
  return Math.max(bitrate, MIN_VIDEO_BITRATE_BPS);
}

/** Get video duration in seconds via ffprobe. */
function probeDurationS(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFPROBE_CMD, [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath,
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    const out: Buffer[] = [];
    const err: Buffer[] = [];
    proc.stdout.on('data', (c: Buffer) => out.push(c));
    proc.stderr.on('data', (c: Buffer) => err.push(c));

    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error('ffprobe timed out'));
    }, 30_000);

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`ffprobe exited ${code}: ${Buffer.concat(err).toString().trim()}`));
        return;
      }
      const dur = parseFloat(Buffer.concat(out).toString().trim());
      if (!isFinite(dur) || dur <= 0) {
        reject(new Error(`ffprobe returned invalid duration: "${dur}"`));
        return;
      }
      resolve(dur);
    });

    proc.on('error', (e) => { clearTimeout(timer); reject(e); });
  });
}

/**
 * Spawn an FFmpeg process and wait for it to complete.
 * Rejects if the process exits non-zero or the timeout elapses.
 */
function runFfmpegPass(args: string[], timeoutMs: number, passLabel: string): Promise<void> {
  return new Promise((resolve, reject) => {
    logger.info(MODULE, `FFmpeg ${passLabel} starting`);

    const proc = spawn(FFMPEG_CMD, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const stderrChunks: Buffer[] = [];
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill('SIGKILL');
      reject(new Error(`FFmpeg ${passLabel} timed out after ${timeoutMs} ms`));
    }, timeoutMs);

    proc.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) return;
      if (code === 0) {
        logger.success(MODULE, `FFmpeg ${passLabel} completed`);
        resolve();
      } else {
        // Capture last 2 000 chars of stderr for the error message
        const stderr = Buffer.concat(stderrChunks).toString('utf8');
        const snippet = stderr.slice(-2000).trim();
        reject(new Error(`FFmpeg ${passLabel} exited with code ${code}: ${snippet}`));
      }
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      if (!timedOut) reject(err);
    });
  });
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Process a raw video through the full FFmpeg pipeline (FR-07).
 *
 * @param rawVideoPath - Absolute path to the raw video pulled from ADB.
 * @param eventConfig  - Active event configuration; every FFmpeg parameter is
 *                       derived from this — zero hardcoded filter values.
 * @param timeoutMs    - Per-pass timeout override (ms).  Defaults to
 *                       DEFAULT_FFMPEG_TIMEOUT_MS (5 min).  On timeout the
 *                       promise rejects so the caller can mark the session
 *                       failed; the app continues running normally.
 * @returns            Absolute path to the processed output file.
 * @throws             On FFmpeg failure, probe failure, or timeout.
 */
export async function processVideo(
  rawVideoPath: string,
  eventConfig: Event,
  timeoutMs: number = DEFAULT_FFMPEG_TIMEOUT_MS,
): Promise<string> {
  const outputPath = rawVideoPath.replace(/(\.\w+)$/, '_processed.mp4');
  // Two-pass log base — FFmpeg appends "-0.log" and "-0.log.mbtree"
  const passLogBase = path.join(os.tmpdir(), `vb_ffpass_${Date.now()}`);

  const logoCount = [eventConfig.logo1Path, eventConfig.logo2Path, eventConfig.logo3Path].filter(Boolean).length;

  logger.info(MODULE, 'FFmpeg pipeline started', {
    rawVideoPath,
    outputPath,
    slowMotionFactor: eventConfig.slowMotionFactor,
    logoCount,
    hasMusic: eventConfig.musicPath !== null,
    timeoutMs,
  });

  // ── Probe input duration for bitrate targeting ────────────────────────────
  const inputDurationS = await probeDurationS(rawVideoPath);
  // setpts stretches the video by 1/factor, so output is longer when < 1.0
  const outputDurationS = inputDurationS / eventConfig.slowMotionFactor;
  const videoBitrateBps = computeVideoBitrateBps(outputDurationS);
  const videoBitrateK = Math.floor(videoBitrateBps / 1000);

  logger.info(MODULE, 'Encoding parameters computed', {
    inputDurationS: inputDurationS.toFixed(2),
    outputDurationS: outputDurationS.toFixed(2),
    videoBitrateK,
    targetSizeMb: (TARGET_SIZE_BYTES / 1024 / 1024).toFixed(1),
  });

  const { filterComplex, videoOutLabel, audioOutLabel, extraInputs } = buildFilterGraph(eventConfig);

  const inputArgs = ['-i', rawVideoPath, ...extraInputs.flatMap((p) => ['-i', p])];
  const nullSink = process.platform === 'win32' ? 'NUL' : '/dev/null';

  // ── Pass 1: video analysis (audio discarded, output to null) ─────────────
  const pass1Args = [
    '-y',
    ...inputArgs,
    '-filter_complex', filterComplex,
    '-map', `[${videoOutLabel}]`,
    '-an',
    '-c:v', 'libx264',
    '-b:v', `${videoBitrateK}k`,
    '-pass', '1',
    '-passlogfile', passLogBase,
    '-f', 'null', nullSink,
  ];

  // ── Pass 2: full encode with audio ───────────────────────────────────────
  const pass2Args = [
    '-y',
    ...inputArgs,
    '-filter_complex', filterComplex,
    '-map', `[${videoOutLabel}]`,
    '-map', `[${audioOutLabel}]`,
    '-c:v', 'libx264',
    '-b:v', `${videoBitrateK}k`,
    '-maxrate', `${Math.floor(videoBitrateK * 1.5)}k`,
    '-bufsize', `${videoBitrateK * 2}k`,
    '-pass', '2',
    '-passlogfile', passLogBase,
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    outputPath,
  ];

  try {
    await runFfmpegPass(pass1Args, timeoutMs, 'pass 1');
    await runFfmpegPass(pass2Args, timeoutMs, 'pass 2');

    if (!fs.existsSync(outputPath)) {
      throw new Error('FFmpeg reported success but output file was not created');
    }

    const outputSizeBytes = fs.statSync(outputPath).size;

    logger.success(MODULE, 'FFmpeg pipeline completed', {
      outputPath,
      outputSizeMb: (outputSizeBytes / 1024 / 1024).toFixed(2),
      underWhatsAppCap: outputSizeBytes <= WHATSAPP_MAX_BYTES,
    });

    if (outputSizeBytes > WHATSAPP_MAX_BYTES) {
      logger.warn(MODULE, 'Output exceeds WhatsApp size cap — delivery may fail', {
        outputSizeBytes,
        capBytes: WHATSAPP_MAX_BYTES,
      });
    }

    return outputPath;
  } catch (err) {
    logger.error(MODULE, 'FFmpeg pipeline failed', {
      error: err instanceof Error ? err.message : String(err),
      rawVideoPath,
    });
    throw err;
  } finally {
    // Clean up two-pass stat files regardless of outcome
    for (const suffix of ['-0.log', '-0.log.mbtree']) {
      const logFile = `${passLogBase}${suffix}`;
      try {
        if (fs.existsSync(logFile)) fs.unlinkSync(logFile);
      } catch {
        // Non-fatal — leftover temp files don't affect the session result
      }
    }
  }
}
