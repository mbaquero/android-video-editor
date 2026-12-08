import { useState } from 'react';
import { Alert } from 'react-native';

import VideoEngine from '@modules/video-engine';

import { useT } from '@/i18n';
import { croppedSize } from '@/lib/timeline';
import { NO_CROP } from '@/state/ProjectContext';
import type { CropSettings } from '@/state/types';
import { Button, Hint, LabeledSlider, Row, Section, ToggleRow } from '@/ui/controls';

import type { PanelProps } from './types';

/** Most that can be removed from one edge; keeps at least 10% of the frame visible. */
const MAX_EDGE = 0.45;

type Edge = keyof CropSettings;

const OPPOSITE: Record<Edge, Edge> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

/** Crops the edges of the selected clip, e.g. to remove black bars baked into the video. */
export function CropPanel({ project, clip, dispatch, onCropPreview }: PanelProps) {
  const { t } = useT();
  const crop = clip.crop;
  const [symmetric, setSymmetric] = useState(crop.top === crop.bottom && crop.left === crop.right);

  const withEdge = (edge: Edge, value: number): CropSettings => {
    const v = Math.min(MAX_EDGE, Math.max(0, value));
    return symmetric ? { ...crop, [edge]: v, [OPPOSITE[edge]]: v } : { ...crop, [edge]: v };
  };
  const commit = (next: CropSettings) => {
    onCropPreview(null);
    dispatch({ type: 'updateClip', id: clip.id, patch: { crop: next } });
  };

  const [detecting, setDetecting] = useState(false);

  /** Measures the black bars of the clip's trimmed range and crops them off. */
  const autoDetect = async () => {
    const target = clip;
    setDetecting(true);
    try {
      const bars = await VideoEngine.detectBlackBarsAsync(target.uri, target.startMs, target.endMs);
      const round = (v: number) => Math.min(MAX_EDGE, Math.round(v * 1000) / 1000);
      const next = { left: round(bars.left), top: round(bars.top), right: round(bars.right), bottom: round(bars.bottom) };
      if (!bars.found || (next.left === 0 && next.top === 0 && next.right === 0 && next.bottom === 0)) {
        Alert.alert(t('crop.autoNone'), t('crop.autoNoneBody'));
        return;
      }
      setSymmetric(next.top === next.bottom && next.left === next.right);
      onCropPreview(null);
      dispatch({ type: 'updateClip', id: target.id, patch: { crop: next } });
    } catch (e) {
      Alert.alert(t('crop.autoFailed'), String(e));
    } finally {
      setDetecting(false);
    }
  };

  const slider = (edge: Edge, label: string) => (
    <LabeledSlider
      key={edge}
      label={label}
      value={crop[edge]}
      min={0}
      max={MAX_EDGE}
      step={0.001}
      format={pct}
      onLiveChange={(v) => onCropPreview(withEdge(edge, v))}
      onChange={(v) => commit(withEdge(edge, v))}
    />
  );

  const size = croppedSize(clip);
  const isFirst = project.clips[0]?.id === clip.id;

  return (
    <>
      <Section title={t('crop.edges')}>
        {clip.type === 'video' && (
          <Row>
            <Button label={detecting ? t('crop.autoBusy') : t('crop.auto')} icon="scan-outline" disabled={detecting} onPress={autoDetect} />
          </Row>
        )}
        <ToggleRow label={t('crop.symmetric')} value={symmetric} onChange={setSymmetric} />
        {symmetric
          ? [slider('top', t('crop.topBottom')), slider('left', t('crop.leftRight'))]
          : [slider('top', t('crop.top')), slider('bottom', t('crop.bottom')), slider('left', t('crop.left')), slider('right', t('crop.right'))]}
        {size.width > 0 && size.height > 0 && <Hint>{t('crop.result', { width: Math.round(size.width), height: Math.round(size.height) })}</Hint>}
      </Section>
      <Row>
        <Button label={t('crop.applyAll')} icon="layers-outline" onPress={() => dispatch({ type: 'updateAllClips', patch: { crop } })} />
        <Button label={t('common.reset')} icon="refresh" variant="ghost" onPress={() => commit(NO_CROP)} />
      </Row>
      <Hint>{isFirst && project.aspect === 'original' ? `${t('crop.hint')} ${t('crop.hintOriginal')}` : t('crop.hint')}</Hint>
    </>
  );
}
