import Ionicons from '@expo/vector-icons/Ionicons';
import { Fragment } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ClipFilmstrip, FRAME_SECONDS } from '@/editor/ClipFilmstrip';
import { useT } from '@/i18n';
import { clipOutputMs, formatTime, outputSize, totalDurationMs } from '@/lib/timeline';
import type { Project } from '@/state/types';
import { colors, radius, spacing } from '@/ui/theme';

const TILE_HEIGHT = 58;
const TILE_BORDER = 2;
const MIN_TILE_WIDTH = 56;

type Props = {
  project: Project;
  selectedId?: string;
  onSelect: (id: string) => void;
  onTransitionPress: (id: string) => void;
  onAdd: () => void;
};

export function Timeline({ project, selectedId, onSelect, onTransitionPress, onAdd }: Props) {
  const { t, tn } = useT();
  // Each filmstrip frame has the output aspect ratio and stands for FRAME_SECONDS of the
  // timeline, which sets the timeline scale.
  const frameWidth = (TILE_HEIGHT - TILE_BORDER * 2) * outputSize(project).ratio;
  const pxPerSecond = frameWidth / FRAME_SECONDS;
  return (
    <View>
      <View style={styles.meta}>
        <Text style={styles.metaText}>
          {tn('timeline.clips', project.clips.length, { duration: formatTime(totalDurationMs(project)) })}
        </Text>
        <Text style={styles.metaText}>
          {t('timeline.counts', { texts: project.texts.length, audios: project.audios.length })}
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {project.clips.map((clip, i) => {
          const width = Math.max(MIN_TILE_WIDTH, (clipOutputMs(clip) / 1000) * pxPerSecond);
          const selected = clip.id === selectedId;
          const hasTransition = clip.transitionOut.type !== 'none';
          return (
            <Fragment key={clip.id}>
              <Pressable
                accessibilityLabel={t('timeline.clip', { n: i + 1 })}
                onPress={() => onSelect(clip.id)}
                style={[styles.tile, { width }, selected && styles.tileSelected]}
              >
                {clip.thumbnail ? (
                  <ClipFilmstrip clip={clip} width={width - TILE_BORDER * 2} frameWidth={frameWidth} />
                ) : (
                  <Ionicons name={clip.type === 'image' ? 'image-outline' : 'film-outline'} size={20} color={colors.textMuted} />
                )}
                <View style={styles.badges}>
                  {clip.speed !== 1 || clip.ramp !== 'none' ? <Badge text={clip.ramp !== 'none' ? t('timeline.badgeRamp') : `${clip.speed}x`} /> : null}
                  {clip.filter.preset !== 'none' ? <Badge text="fx" /> : null}
                  {clip.chroma.enabled ? <Badge text={t('timeline.badgeKey')} /> : null}
                </View>
                <Text style={styles.duration}>{(clipOutputMs(clip) / 1000).toFixed(1)}s</Text>
              </Pressable>
              {(i < project.clips.length - 1 || hasTransition) && (
                <Pressable
                  accessibilityLabel={t('timeline.transitionAfter', { n: i + 1 })}
                  hitSlop={6}
                  onPress={() => onTransitionPress(clip.id)}
                  style={[styles.transition, hasTransition && styles.transitionActive]}
                >
                  <Ionicons name={hasTransition ? 'swap-horizontal' : 'add'} size={12} color={hasTransition ? '#fff' : colors.textMuted} />
                </Pressable>
              )}
            </Fragment>
          );
        })}
        <Pressable accessibilityLabel={t('timeline.addClips')} onPress={onAdd} style={styles.add}>
          <Ionicons name="add" size={26} color={colors.text} />
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Badge({ text }: { text: string }) {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  meta: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  metaText: { color: colors.textMuted, fontSize: 12 },
  strip: { alignItems: 'center', paddingVertical: 4 },
  tile: {
    height: TILE_HEIGHT,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: TILE_BORDER,
    borderColor: 'transparent',
  },
  tileSelected: { borderColor: colors.accent },
  duration: {
    position: 'absolute',
    bottom: 2,
    right: 4,
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
    textShadowColor: '#000',
    textShadowRadius: 3,
  },
  badges: { position: 'absolute', top: 2, left: 2, flexDirection: 'row', gap: 2 },
  badge: { backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 4, paddingHorizontal: 3 },
  badgeText: { color: '#fff', fontSize: 9, fontWeight: '700' },
  transition: {
    width: 20,
    height: 20,
    borderRadius: 10,
    marginHorizontal: -4,
    zIndex: 2,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transitionActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  add: {
    width: 58,
    height: 58,
    marginStart: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
