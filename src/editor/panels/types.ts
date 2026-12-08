import type { useProject } from '@/state/ProjectContext';
import type { Clip, CropSettings, Project } from '@/state/types';

export type PanelProps = {
  project: Project;
  clip: Clip;
  clipIndex: number;
  /** Playhead in the selected clip's source timeline. */
  playheadMs: number;
  /** Playhead mapped to the output timeline. */
  outputPlayheadMs: number;
  dispatch: ReturnType<typeof useProject>['dispatch'];
  onSelectClip: (id: string | undefined) => void;
  /** Moves the playhead (selected clip's source timeline) so the preview shows that frame. */
  onScrub: (ms: number) => void;
  /** Shows an uncommitted crop of the selected clip in the preview (null clears it). */
  onCropPreview: (crop: CropSettings | null) => void;
};
