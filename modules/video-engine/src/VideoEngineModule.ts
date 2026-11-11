import { NativeModule, requireNativeModule } from 'expo';

import { ContentRange, ExportResult, MediaInfo, VideoEngineModuleEvents } from './VideoEngine.types';

declare class VideoEngineModule extends NativeModule<VideoEngineModuleEvents> {
  /** Renders the project (JSON-encoded EngineProject) to an MP4 in the cache directory. */
  exportAsync(projectJson: string): Promise<ExportResult>;
  cancelExportAsync(): Promise<void>;
  getMediaInfoAsync(uri: string): Promise<MediaInfo>;
  /**
   * Finds the part of [startMs, endMs] between leading and trailing frames that are mostly
   * (≥80%) black or white. `found` is false when the whole range is blank.
   */
  detectContentRangeAsync(uri: string, startMs: number, endMs: number): Promise<ContentRange>;
  getThumbnailsAsync(uri: string, timesMs: number[], maxWidth: number): Promise<(string | null)[]>;
}

export default requireNativeModule<VideoEngineModule>('VideoEngine');
