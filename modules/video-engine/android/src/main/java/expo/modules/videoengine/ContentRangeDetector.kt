package expo.modules.videoengine

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.os.Build

/**
 * Finds where the real content of a video starts and ends, skipping leading and trailing
 * frames that are mostly black or mostly white (fades, black frames, plain title cards).
 *
 * Frames are sampled coarsely to find the boundary, then refined with finer steps, so only
 * a few dozen small frames are decoded even for long clips.
 */
class ContentRangeDetector(private val retriever: MediaMetadataRetriever) {

  /**
   * Returns the trimmed (startMs, endMs) inside [startMs, endMs], or null when the whole range
   * is blank. The returned range equals the input when nothing needs trimming.
   */
  fun detect(startMs: Long, endMs: Long): Pair<Long, Long>? {
    if (endMs - startMs <= FINE_STEP_MS) return startMs to endMs
    // Only look near the edges: intros and outros are short, and this bounds the work.
    val scanMs = minOf(MAX_SCAN_MS, (endMs - startMs) / 2)

    val contentStart = firstContent(startMs, minOf(endMs, startMs + scanMs), forward = true)
      ?: return if (isBlank((startMs + endMs) / 2)) null else startMs to endMs
    // Walking backwards finds the last content frame; keep it by ending one step after it.
    val lastContent = firstContent(endMs, maxOf(contentStart, endMs - scanMs), forward = false)
    val contentEnd = if (lastContent == null || lastContent == endMs) endMs else minOf(endMs, lastContent + FINE_STEP_MS)
    return if (contentEnd - contentStart < MIN_RESULT_MS) startMs to endMs else contentStart to contentEnd
  }

  /**
   * Walks from [from] towards [limit] and returns the time of the first non-blank frame,
   * [from] itself when it already has content, or null if every sample up to [limit] is blank.
   */
  private fun firstContent(from: Long, limit: Long, forward: Boolean): Long? {
    val dir = if (forward) 1 else -1
    // The very last frame of a file can't always be decoded; start a little inside.
    val edge = if (forward) from else from - EDGE_MS
    if (!isBlank(edge)) return from

    var blankAt = edge
    var t = edge + dir * COARSE_STEP_MS
    while (if (forward) t <= limit else t >= limit) {
      if (!isBlank(t)) return refine(blankAt, t, dir)
      blankAt = t
      t += dir * COARSE_STEP_MS
    }
    return null
  }

  /** Narrows a blank → content step down to FINE_STEP_MS and returns the first content time. */
  private fun refine(blankAt: Long, contentAt: Long, dir: Int): Long {
    var t = blankAt + dir * FINE_STEP_MS
    while (if (dir > 0) t < contentAt else t > contentAt) {
      if (!isBlank(t)) return t
      t += dir * FINE_STEP_MS
    }
    return contentAt
  }

  /** True when at least BLANK_FRACTION of the frame is near-black, or near-white. */
  private fun isBlank(timeMs: Long): Boolean {
    val frame = frameAt(timeMs) ?: return false
    try {
      val w = frame.width
      val h = frame.height
      val pixels = IntArray(w * h)
      frame.getPixels(pixels, 0, w, 0, 0, w, h)
      var dark = 0
      var light = 0
      for (p in pixels) {
        val r = (p shr 16) and 0xff
        val g = (p shr 8) and 0xff
        val b = p and 0xff
        val luma = (299 * r + 587 * g + 114 * b) / 1000
        if (luma <= DARK_LUMA) dark++ else if (luma >= LIGHT_LUMA) light++
      }
      val needed = pixels.size * BLANK_FRACTION
      return dark >= needed || light >= needed
    } finally {
      frame.recycle()
    }
  }

  private fun frameAt(timeMs: Long): Bitmap? {
    val us = timeMs * 1000
    // OPTION_CLOSEST decodes the exact frame instead of jumping to the nearest keyframe.
    val option = MediaMetadataRetriever.OPTION_CLOSEST
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        retriever.getScaledFrameAtTime(us, option, SAMPLE_PX, SAMPLE_PX)
      } else {
        retriever.getFrameAtTime(us, option)?.let { full ->
          Bitmap.createScaledBitmap(full, SAMPLE_PX, SAMPLE_PX * full.height / maxOf(1, full.width), true)
            .also { if (it !== full) full.recycle() }
        }
      }
    } catch (e: RuntimeException) {
      null
    }
  }

  companion object {
    /** Share of the frame that must be near-black or near-white for it to count as blank. */
    const val BLANK_FRACTION = 0.8
    const val DARK_LUMA = 32
    const val LIGHT_LUMA = 224
    const val SAMPLE_PX = 64
    const val COARSE_STEP_MS = 500L
    const val FINE_STEP_MS = 100L
    const val EDGE_MS = 50L
    const val MAX_SCAN_MS = 30_000L
    const val MIN_RESULT_MS = 500L
  }
}
