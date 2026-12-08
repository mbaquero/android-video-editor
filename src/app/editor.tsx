import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack } from 'expo-router';
import { ComponentProps, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AudioPanel } from '@/editor/panels/AudioPanel';
import { CropPanel } from '@/editor/panels/CropPanel';
import { EditPanel } from '@/editor/panels/EditPanel';
import { ChromaPanel, FilterPanel, FormatPanel, TransitionPanel } from '@/editor/panels/LookPanels';
import { SpeedPanel } from '@/editor/panels/SpeedPanel';
import { TextPanel } from '@/editor/panels/TextPanel';
import type { PanelProps } from '@/editor/panels/types';
import { Preview } from '@/editor/Preview';
import { Timeline } from '@/editor/Timeline';
import { useT } from '@/i18n';
import { pickClips } from '@/lib/media';
import { sourceToOutputMs } from '@/lib/timeline';
import { useProject } from '@/state/ProjectContext';
import type { CropSettings } from '@/state/types';
import { Button, IconButton } from '@/ui/controls';
import { colors, radius, spacing } from '@/ui/theme';

type Tool = 'edit' | 'crop' | 'speed' | 'text' | 'captions' | 'audio' | 'filters' | 'transitions' | 'chroma' | 'format';

const TOOLS: { id: Tool; icon: ComponentProps<typeof Ionicons>['name'] }[] = [
  { id: 'edit', icon: 'cut-outline' },
  { id: 'crop', icon: 'crop-outline' },
  { id: 'speed', icon: 'speedometer-outline' },
  { id: 'text', icon: 'text-outline' },
  { id: 'captions', icon: 'chatbox-ellipses-outline' },
  { id: 'audio', icon: 'musical-notes-outline' },
  { id: 'filters', icon: 'color-filter-outline' },
  { id: 'transitions', icon: 'swap-horizontal-outline' },
  { id: 'chroma', icon: 'person-outline' },
  { id: 'format', icon: 'resize-outline' },
];

export default function Editor() {
  const { project, dispatch, canUndo, canRedo } = useProject();
  const { height } = useWindowDimensions();
  const { t } = useT();
  const [selectedId, setSelectedId] = useState<string | undefined>(project.clips[0]?.id);
  const [tool, setTool] = useState<Tool>('edit');
  const [playheadMs, setPlayheadMs] = useState(0);
  // Crop being dragged in the Crop panel; shown in the preview before it is committed.
  const [cropDraft, setCropDraft] = useState<{ clipId: string; crop: CropSettings } | null>(null);

  // Falls back to the first clip if the selection disappeared (delete / undo).
  const clipIndex = Math.max(0, project.clips.findIndex((c) => c.id === selectedId));
  const clip = project.clips[clipIndex];

  // Reset the playhead to the clip start when switching clips.
  const [playheadClipId, setPlayheadClipId] = useState(clip?.id);
  if (clip && playheadClipId !== clip.id) {
    setPlayheadClipId(clip.id);
    setPlayheadMs(clip.startMs);
  }

  const addClips = async () => {
    try {
      const clips = await pickClips();
      if (clips.length) {
        dispatch({ type: 'addClips', clips });
        setSelectedId(clips[0].id);
      }
    } catch (e) {
      Alert.alert(t('editor.addFailed'), String(e));
    }
  };

  if (!clip) {
    return (
      <SafeAreaView style={styles.empty} edges={['bottom']}>
        <Text style={styles.emptyText}>{t('editor.empty')}</Text>
        <Button label={t('editor.addMedia')} icon="add" variant="primary" onPress={addClips} />
      </SafeAreaView>
    );
  }

  const outputPlayheadMs = sourceToOutputMs(project, clipIndex, playheadMs);
  const panelProps: PanelProps = {
    project,
    clip,
    clipIndex,
    playheadMs,
    outputPlayheadMs,
    dispatch,
    onSelectClip: setSelectedId,
    onScrub: setPlayheadMs,
    onCropPreview: (crop) => setCropDraft(crop ? { clipId: clip.id, crop } : null),
  };
  const previewProject = cropDraft
    ? { ...project, clips: project.clips.map((c) => (c.id === cropDraft.clipId ? { ...c, crop: cropDraft.crop } : c)) }
    : project;

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.headerRight}>
              <IconButton icon="arrow-undo-outline" label={t('editor.undo')} disabled={!canUndo} onPress={() => dispatch({ type: 'undo' })} />
              <IconButton icon="arrow-redo-outline" label={t('editor.redo')} disabled={!canRedo} onPress={() => dispatch({ type: 'redo' })} />
              <IconButton icon="eye-outline" label={t('editor.renderPreview')} onPress={() => router.push({ pathname: '/export', params: { preview: '1' } })} />
              <Pressable style={styles.exportButton} onPress={() => router.push('/export')}>
                <Text style={styles.exportLabel}>{t('nav.export')}</Text>
              </Pressable>
            </View>
          ),
        }}
      />
      <View style={styles.top}>
        <Preview project={previewProject} clipIndex={clipIndex} playheadMs={playheadMs} onPlayheadChange={setPlayheadMs} onSelectClip={setSelectedId} maxHeight={height * 0.34} />
        <Timeline
          project={project}
          selectedId={clip.id}
          onSelect={setSelectedId}
          onAdd={addClips}
          onTransitionPress={(id) => {
            setSelectedId(id);
            setTool('transitions');
          }}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.toolsScroll} contentContainerStyle={styles.tools}>
        {TOOLS.map((item) => {
          const active = item.id === tool;
          return (
            <Pressable key={item.id} onPress={() => setTool(item.id)} style={[styles.tool, active && styles.toolActive]} accessibilityRole="tab" accessibilityState={{ selected: active }}>
              <Ionicons name={item.icon} size={20} color={active ? colors.accent : colors.text} />
              <Text style={[styles.toolLabel, active && { color: colors.accent }]}>{t(`tool.${item.id}`)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView style={styles.panel} contentContainerStyle={styles.panelContent} keyboardShouldPersistTaps="handled">
        {tool === 'edit' && <EditPanel {...panelProps} />}
        {tool === 'crop' && <CropPanel key={clip.id} {...panelProps} />}
        {tool === 'speed' && <SpeedPanel {...panelProps} />}
        {tool === 'text' && <TextPanel {...panelProps} kind="title" />}
        {tool === 'captions' && <TextPanel {...panelProps} kind="caption" />}
        {tool === 'audio' && <AudioPanel {...panelProps} />}
        {tool === 'filters' && <FilterPanel {...panelProps} />}
        {tool === 'transitions' && <TransitionPanel {...panelProps} />}
        {tool === 'chroma' && <ChromaPanel {...panelProps} />}
        {tool === 'format' && <FormatPanel {...panelProps} />}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  empty: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  emptyText: { color: colors.textMuted, fontSize: 16 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  exportButton: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7, marginStart: 4 },
  exportLabel: { color: '#fff', fontWeight: '700' },
  top: { paddingHorizontal: spacing.md, gap: spacing.sm },
  toolsScroll: { flexGrow: 0, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, marginTop: spacing.sm },
  tools: { paddingHorizontal: spacing.sm, paddingVertical: 6, gap: 4 },
  tool: { alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.md, minWidth: 64 },
  toolActive: { backgroundColor: colors.accentSoft },
  toolLabel: { color: colors.text, fontSize: 11, marginTop: 2, fontWeight: '600' },
  panel: { flex: 1 },
  panelContent: { padding: spacing.lg, paddingBottom: 48 },
});
