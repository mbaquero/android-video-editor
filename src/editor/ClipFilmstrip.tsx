import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import VideoEngine from '@modules/video-engine';

import type { Clip } from '@/state/types';

/** Timeline seconds represented by one filmstrip frame. */
export const FRAME_SECONDS = 10;

/** Longest frame side requested from the native thumbnailer. */
const THUMB_PX = 160;
/** Frame times are rounded to this step so small trim changes reuse cached frames. */
const TIME_STEP_MS = 100;

// Frames already extracted in this session, keyed by `${uri}|${timeMs}`.
const cache = new Map<string, string | null>();

type Props = {
  clip: Clip;
  /** Tile width in px (inside the border). */
  width: number;
  /** Width of one frame; frames are laid out left to right and the last one is cut off. */
  frameWidth: number;
};

/**
 * Fills a timeline tile with one frame per FRAME_SECONDS of the clip, so long clips read as a
 * filmstrip. Shows the clip's poster thumbnail while frames load.
 */
export function ClipFilmstrip({ clip, width, frameWidth }: Props) {
  const count = clip.type === 'video' ? Math.max(1, Math.ceil(width / frameWidth)) : 0;
  const times = frameTimes(clip, count, width, frameWidth);
  const key = `${clip.uri}|${times.join(',')}`;

  const [frames, setFrames] = useState<{ key: string; uris: (string | null)[] }>();

  useEffect(() => {
    if (count === 0) return;
    const missing = times.filter((t) => !cache.has(`${clip.uri}|${t}`));
    const done = () => setFrames({ key, uris: times.map((t) => cache.get(`${clip.uri}|${t}`) ?? null) });
    if (missing.length === 0) {
      done();
      return;
    }
    let cancelled = false;
    VideoEngine.getThumbnailsAsync(clip.uri, missing, THUMB_PX)
      .then((uris) => {
        missing.forEach((t, i) => cache.set(`${clip.uri}|${t}`, uris[i] ?? null));
        if (!cancelled) done();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // `key` encodes the uri and every frame time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const uris = frames?.key === key ? frames.uris : undefined;
  if (!uris) {
    return clip.thumbnail ? <Image source={{ uri: clip.thumbnail }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null;
  }
  return (
    <View style={[StyleSheet.absoluteFill, styles.row]}>
      {uris.map((uri, i) => (
        <Image
          key={`${times[i]}-${i}`}
          source={{ uri: uri ?? clip.thumbnail }}
          style={[styles.frame, { width: frameWidth }, i > 0 && styles.divider]}
          contentFit="cover"
          recyclingKey={uri ?? undefined}
        />
      ))}
    </View>
  );
}

/**
 * Source time shown by each frame: the point of the trimmed range under the frame's left edge.
 * Normally that is every FRAME_SECONDS; short clips padded to the minimum tile width spread
 * their frames over the clip instead.
 */
function frameTimes(clip: Clip, count: number, width: number, frameWidth: number): number[] {
  const span = Math.max(0, clip.endMs - clip.startMs);
  return Array.from({ length: count }, (_, i) => {
    const t = clip.startMs + Math.min(1, (i * frameWidth) / width) * span;
    return Math.max(clip.startMs, Math.min(clip.endMs - TIME_STEP_MS, Math.round(t / TIME_STEP_MS) * TIME_STEP_MS));
  });
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', overflow: 'hidden' },
  frame: { height: '100%' },
  divider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: 'rgba(0,0,0,0.5)' },
});
