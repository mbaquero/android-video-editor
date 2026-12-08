import Ionicons from '@expo/vector-icons/Ionicons';
import { useEvent, useEventListener } from 'expo';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { useT } from '@/i18n';
import { croppedSize, formatTime, outputSize, sourceToOutputMs } from '@/lib/timeline';
import type { Clip, Project } from '@/state/types';
import { LabeledSlider } from '@/ui/controls';
import { radius, spacing } from '@/ui/theme';

type Props = {
  project: Project;
  clipIndex: number;
  /** Position in the selected clip's source timeline. */
  playheadMs: number;
  onPlayheadChange: (ms: number) => void;
  /** Selects another clip; used to continue playback into the next clip. */
  onSelectClip: (id: string) => void;
  maxHeight: number;
};

const IMAGE_TICK_MS = 100;

/**
 * Plays the project clip by clip inside a frame with the output aspect ratio, honouring trim,
 * constant speed and volume, and overlays text items that are active at the playhead.
 * When a clip ends during playback the next clip is selected and keeps playing.
 * Crop is shown live; pixel effects (filters, transitions, chroma key) are only visible in a
 * rendered preview.
 */
export function Preview({ project, clipIndex, playheadMs, onPlayheadChange, onSelectClip, maxHeight }: Props) {
  const clip: Clip | undefined = project.clips[clipIndex];
  const nextClip: Clip | undefined = project.clips[clipIndex + 1];
  const [boxWidth, setBoxWidth] = useState(0);
  const { t } = useT();
  const player = useVideoPlayer(null, (p) => {
    p.timeUpdateEventInterval = 0.1;
    p.loop = false;
  });
  const { isPlaying: videoPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  // Images have no player, so their playback is a timer driven by this flag.
  const [imagePlaying, setImagePlaying] = useState(false);
  // Set when a clip ends during playback, so the next clip starts playing once loaded.
  const autoplayRef = useRef(false);
  // While a new source loads, time updates still describe the previous clip; ignore them.
  const loadingRef = useRef(false);
  // Last playhead value this component reported; the seek effect ignores its own updates.
  const reportedRef = useRef<number | null>(null);
  const playheadRef = useRef(playheadMs);
  useEffect(() => {
    playheadRef.current = playheadMs;
  });
  const report = (ms: number) => {
    reportedRef.current = ms;
    onPlayheadChange(ms);
  };
  const clipRef = useRef(clip);
  const nextClipRef = useRef(nextClip);
  useEffect(() => {
    clipRef.current = clip;
    nextClipRef.current = nextClip;
  });

  const isVideo = clip?.type === 'video';
  const isPlaying = isVideo ? videoPlaying : imagePlaying;

  /** Called when playback reaches the end of the current clip. */
  const finishClip = (c: Clip) => {
    const next = nextClipRef.current;
    if (next) {
      autoplayRef.current = true;
      // Ignore further end events from this clip until the next one has loaded.
      loadingRef.current = true;
      onSelectClip(next.id);
      return;
    }
    // End of the project: stop and rewind the last clip.
    autoplayRef.current = false;
    setImagePlaying(false);
    if (c.type === 'video') {
      player.pause();
      seekTo(player, c.startMs);
    }
    report(c.startMs);
  };

  useEffect(() => {
    const autoplay = autoplayRef.current;
    autoplayRef.current = false;
    if (!clip || clip.type !== 'video') {
      loadingRef.current = false;
      player.pause();
      setImagePlaying(autoplay);
      return;
    }
    setImagePlaying(false);
    let cancelled = false;
    loadingRef.current = true;
    player.pause();
    player.replaceAsync(clip.uri).then(() => {
      if (cancelled) return;
      seekTo(player, clip.startMs);
      loadingRef.current = false;
      if (autoplay) player.play();
    });
    return () => {
      cancelled = true;
    };
    // Reload only when the selected media changes, not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip?.id, clip?.uri]);

  useEffect(() => {
    if (!clip || clip.type !== 'video') return;
    applyClipSettings(player, clip);
  }, [player, clip]);

  // expo-video emits time updates while paused too. Only follow the player while it plays;
  // when paused the playhead prop is the source of truth (see the seek effect below).
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    const c = clipRef.current;
    if (!c || c.type !== 'video' || loadingRef.current || !player.playing) return;
    const ms = currentTime * 1000;
    if (ms >= c.endMs - 30) {
      finishClip(c);
      return;
    }
    if (ms < c.startMs - 250) {
      seekTo(player, c.startMs);
      report(c.startMs);
      return;
    }
    report(ms);
  });

  // Some sources end slightly before the trimmed end; treat a natural end like reaching it.
  useEventListener(player, 'playToEnd', () => {
    const c = clipRef.current;
    if (!c || c.type !== 'video' || loadingRef.current) return;
    finishClip(c);
  });

  // Show the frame at the playhead when it is moved from outside (e.g. the trim sliders).
  // During playback the playhead follows the player closely, so a big jump means the user is
  // scrubbing: pause so the chosen frame stays on screen.
  useEffect(() => {
    if (!clip || clip.type !== 'video' || loadingRef.current) return;
    // Our own updates (playback progress, rewinds before play) need no seek. Comparing with
    // player.currentTime here would race: a seek is asynchronous and could pause playback.
    if (reportedRef.current === playheadMs) return;
    const diff = Math.abs(player.currentTime * 1000 - playheadMs);
    if (player.playing) {
      if (diff < 500) return;
      player.pause();
    }
    if (diff > 20) seekTo(player, playheadMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playheadMs]);

  useEffect(() => {
    if (!imagePlaying || !clip || clip.type !== 'image') return;
    const id = setInterval(() => {
      const c = clipRef.current;
      if (!c || c.type !== 'image') return;
      const next = Math.max(playheadRef.current, c.startMs) + IMAGE_TICK_MS;
      if (next >= c.endMs) {
        clearInterval(id);
        finishClip(c);
        return;
      }
      report(next);
    }, IMAGE_TICK_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imagePlaying, clip?.id]);

  const { ratio } = outputSize(project);
  let frameW = boxWidth;
  let frameH = boxWidth / ratio;
  if (frameH > maxHeight) {
    frameH = maxHeight;
    frameW = maxHeight * ratio;
  }
  const outputMs = sourceToOutputMs(project, clipIndex, playheadMs);
  const activeTexts = project.texts.filter((t) => outputMs >= t.startMs && outputMs <= t.endMs);
  const shortSide = Math.min(frameW, frameH);
  const fit = project.fit === 'crop' ? 'cover' : 'contain';
  const media = clip ? mediaLayout(clip, frameW, frameH, project.fit) : null;

  const togglePlay = () => {
    if (!clip) return;
    autoplayRef.current = false;
    if (!isVideo) {
      if (!imagePlaying && playheadMs >= clip.endMs - IMAGE_TICK_MS) report(clip.startMs);
      setImagePlaying(!imagePlaying);
      return;
    }
    if (isPlaying) {
      player.pause();
      return;
    }
    // After trimming, the playhead can sit on or outside the trimmed range; start from the top.
    if (playheadMs >= clip.endMs - 30 || playheadMs < clip.startMs) {
      seekTo(player, clip.startMs);
      report(clip.startMs);
    }
    player.play();
  };

  const seek = (ms: number) => {
    onPlayheadChange(ms);
    if (isVideo) seekTo(player, ms);
  };

  return (
    <View onLayout={(e: LayoutChangeEvent) => setBoxWidth(e.nativeEvent.layout.width)}>
      <View style={[styles.stage, { height: frameH || maxHeight }]}>
        <View style={[styles.frame, { width: frameW, height: frameH }]}>
          <View style={media?.box ?? StyleSheet.absoluteFill}>
            {clip?.type === 'video' && (
              <VideoView
                player={player}
                style={media?.media ?? StyleSheet.absoluteFill}
                contentFit={media ? 'fill' : fit}
                nativeControls={false}
                surfaceType="textureView"
              />
            )}
            {clip?.type === 'image' && <Image source={{ uri: clip.uri }} style={media?.media ?? StyleSheet.absoluteFill} contentFit={media ? 'fill' : fit} />}
          </View>
          {activeTexts.map((t) => (
            <View
              key={t.id}
              pointerEvents="none"
              style={[
                styles.textWrap,
                // Box twice the frame height centred on the anchor, so the text centres on (x, y).
                { left: t.x * frameW - frameW * 0.45, width: frameW * 0.9, top: t.y * frameH - frameH, height: frameH * 2 },
              ]}
            >
              <Text
                style={{
                  color: t.color,
                  fontSize: Math.max(8, t.size * shortSide),
                  fontWeight: t.bold ? '700' : '400',
                  textAlign: 'center',
                  backgroundColor: t.backgroundColor === 'transparent' ? undefined : toCssColor(t.backgroundColor),
                  paddingHorizontal: t.size * shortSide * 0.35,
                  paddingVertical: t.size * shortSide * 0.2,
                  borderRadius: t.size * shortSide * 0.3,
                  overflow: 'hidden',
                  textShadowColor: 'rgba(0,0,0,0.65)',
                  textShadowRadius: t.backgroundColor === 'transparent' ? 4 : 0,
                }}
              >
                {t.text}
              </Text>
            </View>
          ))}
          {/* The native video view swallows touches on Android, so taps go to an overlay above it. */}
          {clip && (
            <Pressable
              onPress={togglePlay}
              style={StyleSheet.absoluteFill}
              accessibilityRole="button"
              accessibilityLabel={isPlaying ? t('preview.pause') : t('preview.play')}
            >
              {!isPlaying && (
                <View style={styles.playBadge}>
                  <Ionicons name="play" size={28} color="#fff" />
                </View>
              )}
            </Pressable>
          )}
        </View>
      </View>
      {clip && (
        <View style={styles.scrubber}>
          <LabeledSlider
            label={t('preview.clipPosition', { n: clipIndex + 1, position: formatTime(playheadMs - clip.startMs), length: formatTime(clip.endMs - clip.startMs) })}
            value={Math.min(Math.max(playheadMs, clip.startMs), clip.endMs)}
            min={clip.startMs}
            max={Math.max(clip.endMs, clip.startMs + 1)}
            step={10}
            format={() => t('preview.timeline', { time: formatTime(outputMs) })}
            onChange={seek}
            onLiveChange={seek}
          />
        </View>
      )}
    </View>
  );
}

/**
 * Places a clip inside the output frame the way the exporter does: the cropped area is fitted
 * (or cover-cropped) into the frame, and the full media is drawn larger behind a clipping box
 * so that only the kept area shows. Null when the clip's size is unknown.
 */
function mediaLayout(clip: Clip, frameW: number, frameH: number, fit: Project['fit']) {
  const { width, height } = croppedSize(clip);
  if (!(width > 0 && height > 0 && frameW > 0 && frameH > 0)) return null;
  const aspect = width / height;
  const widthLimited = fit === 'crop' ? aspect < frameW / frameH : aspect > frameW / frameH;
  const boxW = widthLimited ? frameW : frameH * aspect;
  const boxH = widthLimited ? frameW / aspect : frameH;
  const mediaW = (boxW * clip.width) / width;
  const mediaH = (boxH * clip.height) / height;
  return {
    box: { position: 'absolute', overflow: 'hidden', left: (frameW - boxW) / 2, top: (frameH - boxH) / 2, width: boxW, height: boxH },
    media: { position: 'absolute', left: -clip.crop.left * mediaW, top: -clip.crop.top * mediaH, width: mediaW, height: mediaH },
  } satisfies Record<string, ViewStyle>;
}

// expo-video players are imperative objects; writing to them through plain helpers keeps
// the React Compiler from treating these writes as mutations of hook values.
function seekTo(player: VideoPlayer, ms: number) {
  player.currentTime = ms / 1000;
}

function applyClipSettings(player: VideoPlayer, clip: Clip) {
  player.playbackRate = clip.ramp === 'none' ? clip.speed : 1;
  player.volume = Math.min(1, clip.volume);
  player.muted = clip.volume === 0;
}

/** Converts #AARRGGBB (Android style, used by the engine) to an rgba() string. */
export function toCssColor(hex: string): string {
  if (/^#[0-9a-f]{8}$/i.test(hex)) {
    const a = parseInt(hex.slice(1, 3), 16) / 255;
    const r = parseInt(hex.slice(3, 5), 16);
    const g = parseInt(hex.slice(5, 7), 16);
    const b = parseInt(hex.slice(7, 9), 16);
    return `rgba(${r},${g},${b},${a.toFixed(2)})`;
  }
  return hex;
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#000', borderRadius: radius.md, overflow: 'hidden' },
  frame: { backgroundColor: '#000', overflow: 'hidden' },
  textWrap: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  playBadge: {
    position: 'absolute',
    alignSelf: 'center',
    top: '50%',
    marginTop: -28,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrubber: { paddingHorizontal: spacing.xs, marginTop: spacing.sm },
});
