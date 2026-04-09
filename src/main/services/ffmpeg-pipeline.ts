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
import { app } from 'electron';
import { logger } from './logger';
import type { Event } from '../../shared/types';

const MODULE = 'FFmpeg';
const FFMPEG_CMD = 'ffmpeg';
const FFPROBE_CMD = 'ffprobe';

/** WhatsApp video file size limit enforced by Meta. */
const WHATSAPP_MAX_BYTES = 16 * 1024 * 1024;
/**
 * Target 88% of the cap.  Two-pass libx264 + MP4 container overhead typically
 * overshoots the average-bitrate target by 3–8%, and very short clips (< 15 s)
 * overshoot more.  88% leaves ~1.9 MB of headroom on a 16 MB budget.
 */
const TARGET_SIZE_BYTES = Math.floor(WHATSAPP_MAX_BYTES * 0.88);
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
  /**
   * Output label for the final audio stream.
   * - string ending in ':a' → direct input specifier, map without brackets
   * - other string → filter output label, map with brackets [label]
   * - null → no audio (omit audio map and use -an in pass 2)
   */
  audioOutLabel: string | null;
  /** Additional input file paths (logos + music), in index order. */
  extraInputs: string[];
}

/**
 * Build the FFmpeg filter_complex string and associated metadata.
 *
 * @param event          Active event configuration.
 * @param hasSourceAudio True if the raw video file has an audio stream.
 *                       screenrecord often produces video-only files.
 * @param includeAudio   False for pass 1 (audio discarded by -an anyway) so
 *                       we never reference a missing [0:a] stream.
 *
 * Input 0 is always the raw video. Logos and music are assigned sequential
 * indices starting at 1.
 */
function buildFilterGraph(event: Event, hasSourceAudio: boolean, includeAudio: boolean): FilterGraph {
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

  logos.forEach((l) => extraInputs.push(resolveAssetPath(l.path)));
  if (event.musicPath !== null) extraInputs.push(resolveAssetPath(event.musicPath));

  // ── Video chain ──────────────────────────────────────────────────────────

  // 1. Normalise to 1080×1920 portrait (9:16) — the same coordinate space
  //    used by the settings canvas logo-placement editor.  Using explicit
  //    dimensions ensures logo x/y/w/h values from the DB map 1:1 to the
  //    output frame.  force_original_aspect_ratio + pad prevents distortion
  //    for source videos that are not exactly 9:16 (adds black bars instead).
  parts.push(
    `[0:v]scale=1080:1920:force_original_aspect_ratio=decrease,` +
    `pad=1080:1920:(ow-iw)/2:(oh-ih)/2[v_norm]`,
  );

  // 2. Slow motion: multiply PTS by 1/factor (e.g. factor=0.5 → PTS*2 = half speed).
  const ptsFactor = (1.0 / event.slowMotionFactor).toFixed(6);
  parts.push(`[v_norm]setpts=${ptsFactor}*PTS[v_slow]`);

  // 2b. Normalise to a constant 30 fps.
  // screenrecord outputs a 90 000/s time base with variable timestamps; without
  // this step the MB-tree stats written in pass 1 have a different frame count
  // than pass 2 expects, causing "Incomplete MB-tree stats file" and a failed encode.
  parts.push(`[v_slow]fps=30[v_fps]`);

  // 3. Logo overlays: scale each PNG to configured dimensions, then overlay.
  let currentVideoLabel = 'v_fps';
  logos.forEach((logo, i) => {
    const scaledLabel = `ls${i + 1}`;
    const overlaidLabel = `v_logo${i + 1}`;
    parts.push(`[${logoInputIndices[i]}:v]scale=${logo.w}:${logo.h}[${scaledLabel}]`);
    parts.push(`[${currentVideoLabel}][${scaledLabel}]overlay=${logo.x}:${logo.y}[${overlaidLabel}]`);
    currentVideoLabel = overlaidLabel;
  });

  // ── Audio chain ──────────────────────────────────────────────────────────
  // Skipped entirely in pass 1 (includeAudio=false) — avoids [0:a] reference
  // errors when screenrecord produces a video-only file.

  let audioOutLabel: string | null = null;

  if (includeAudio) {
    if (hasSourceAudio) {
      // Source has audio: apply atempo slow-motion, then optionally mix with music.
      const atempoChain = buildAtempoChain(event.slowMotionFactor);
      parts.push(`[0:a]${atempoChain}[a_slow]`);

      if (musicInputIdx !== null) {
        parts.push(`[a_slow][${musicInputIdx}:a]amix=inputs=2:duration=first[a_mixed]`);
        audioOutLabel = 'a_mixed';
      } else {
        audioOutLabel = 'a_slow';
      }
    } else if (musicInputIdx !== null) {
      // No source audio: use the background music track directly (not via filter).
      // Convention: a label ending in ':a' is a direct input specifier, not a
      // filter output — the caller maps it without wrapping in [].
      audioOutLabel = `${musicInputIdx}:a`;
    }
    // else: no source audio AND no music → audioOutLabel stays null (no audio output)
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

/**
 * Converts an asset:// scheme URL (used by the Electron renderer) to an
 * absolute filesystem path that FFmpeg can open.
 * asset://logos/foo.png → {userData}/assets/logos/foo.png
 * Non-asset URLs are returned unchanged.
 */
function resolveAssetPath(url: string): string {
  if (!url.startsWith('asset://')) return url;
  const parsed = new URL(url);
  const subdir = parsed.hostname;                                    // e.g. "logos"
  const filename = path.basename(decodeURIComponent(parsed.pathname.slice(1)));
  return path.join(app.getPath('userData'), 'assets', subdir, filename);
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
 * Returns true if the file has at least one audio stream.
 * screenrecord often produces video-only files; the filter graph must be
 * adjusted accordingly to avoid "[0:a] stream not found" errors.
 */
function probeHasAudio(filePath: string): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn(FFPROBE_CMD, [
      '-v', 'error',
      '-select_streams', 'a:0',
      '-show_entries', 'stream=codec_type',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath,
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    const out: Buffer[] = [];
    proc.stdout.on('data', (c: Buffer) => out.push(c));
    proc.on('close', () => resolve(Buffer.concat(out).toString().trim().length > 0));
    proc.on('error', () => resolve(false));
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

  // ── Probe input: duration + audio stream presence ────────────────────────
  const [inputDurationS, hasSourceAudio] = await Promise.all([
    probeDurationS(rawVideoPath),
    probeHasAudio(rawVideoPath),
  ]);

  // setpts stretches the video by 1/factor, so output is longer when < 1.0
  const outputDurationS = inputDurationS / eventConfig.slowMotionFactor;
  const videoBitrateBps = computeVideoBitrateBps(outputDurationS);
  const videoBitrateK = Math.floor(videoBitrateBps / 1000);

  logger.info(MODULE, 'Encoding parameters computed', {
    inputDurationS: inputDurationS.toFixed(2),
    outputDurationS: outputDurationS.toFixed(2),
    videoBitrateK,
    targetSizeMb: (TARGET_SIZE_BYTES / 1024 / 1024).toFixed(1),
    hasSourceAudio,
  });

  // Pass 1: video-only filter (never reference [0:a] — source may have no audio)
  const pass1Graph = buildFilterGraph(eventConfig, hasSourceAudio, /* includeAudio */ false);
  // Pass 2: full filter with conditional audio
  const pass2Graph = buildFilterGraph(eventConfig, hasSourceAudio, /* includeAudio */ true);

  // Helper: build the -map arg(s) for the audio output label.
  // Labels ending in ':a' are direct input specifiers (no brackets);
  // all others are filter output labels (wrapped in []).
  function audioMapArgs(label: string | null, codec: boolean): string[] {
    if (label === null) return codec ? ['-an'] : [];
    const mapVal = label.endsWith(':a') ? label : `[${label}]`;
    return codec
      ? ['-map', mapVal, '-c:a', 'aac', '-b:a', '128k']
      : ['-map', mapVal];
  }

  const inputArgs = ['-i', rawVideoPath, ...pass2Graph.extraInputs.flatMap((p) => ['-i', p])];
  const nullSink = process.platform === 'win32' ? 'NUL' : '/dev/null';

  // ── Pass 1: video analysis (audio discarded, output to null) ─────────────
  const pass1Args = [
    '-y',
    '-i', rawVideoPath,
    ...pass1Graph.extraInputs.flatMap((p) => ['-i', p]),
    '-filter_complex', pass1Graph.filterComplex,
    '-map', `[${pass1Graph.videoOutLabel}]`,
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
    '-filter_complex', pass2Graph.filterComplex,
    '-map', `[${pass2Graph.videoOutLabel}]`,
    ...audioMapArgs(pass2Graph.audioOutLabel, true),
    '-c:v', 'libx264',
    '-b:v', `${videoBitrateK}k`,
    // Keep maxrate tight (10% above average) so the encoder cannot burst well
    // past the target.  Loose maxrate is the main reason short clips overshoot.
    '-maxrate', `${Math.floor(videoBitrateK * 1.1)}k`,
    // bufsize = 1 s of bits at average rate — standard for tight VBR control.
    '-bufsize', `${videoBitrateK}k`,
    '-pass', '2',
    '-passlogfile', passLogBase,
    // Stop encoding when the shortest stream (video) ends, so a long music
    // track does not extend the output beyond the video duration.
    '-shortest',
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
