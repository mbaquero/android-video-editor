package expo.modules.videoengine

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.os.Build

/**
 * Finds black bars baked into a video (letterbox / pillarbox): rows or columns at the frame
 * edges that are near-black in every sampled frame. Requiring the bar in all samples keeps a
 * dark scene from being mistaken for a bar. Fully dark frames (fades, black frames) are skipped.
 */
class BlackBarDetector(private val retriever: MediaMetadataRetriever) {

  /** Fractions (0..1) of the frame covered by a bar on each edge. */
  data class Bars(val left: Float, val top: Float, val right: Float, val bottom: Float)

  /** Returns the bars found in [startMs, endMs], or null when no usable frame was found. */
  fun detect(startMs: Long, endMs: Long): Bars? {
    var result: Bars? = null
    for (i in 0 until SAMPLES) {
      // Sample the middle of SAMPLES equal slices, avoiding the very first and last frames.
      val t = startMs + (endMs - startMs) * (2 * i + 1) / (2 * SAMPLES)
      val bars = barsAt(t) ?: continue
      result = result?.let {
        Bars(minOf(it.left, bars.left), minOf(it.top, bars.top), minOf(it.right, bars.right), minOf(it.bottom, bars.bottom))
      } ?: bars
    }
    return result?.let {
      Bars(clean(it.left), clean(it.top), clean(it.right), clean(it.bottom))
    }
  }

  /** Bars in one frame, or null when the frame can't be decoded or is (almost) all dark. */
  private fun barsAt(timeMs: Long): Bars? {
    val frame = frameAt(timeMs) ?: return null
    try {
      val w = frame.width
      val h = frame.height
      if (w < 8 || h < 8) return null
      val pixels = IntArray(w * h)
      frame.getPixels(pixels, 0, w, 0, 0, w, h)
      val dark = BooleanArray(pixels.size) { luma(pixels[it]) <= DARK_LUMA }

      fun rowDark(y: Int) = (0 until w).count { dark[y * w + it] } >= w * DARK_FRACTION
      fun colDark(x: Int) = (0 until h).count { dark[it * w + x] } >= h * DARK_FRACTION

      val top = (0 until h).firstOrNull { !rowDark(it) } ?: return null
      val bottom = h - 1 - ((h - 1 downTo 0).firstOrNull { !rowDark(it) } ?: return null)
      val left = (0 until w).firstOrNull { !colDark(it) } ?: return null
      val right = w - 1 - ((w - 1 downTo 0).firstOrNull { !colDark(it) } ?: return null)
      // A frame with hardly any content left (e.g. a dark scene) says nothing about bars.
      if (top + bottom > h * MAX_BARS_FRACTION || left + right > w * MAX_BARS_FRACTION) return null
      return Bars(left.toFloat() / w, top.toFloat() / h, right.toFloat() / w, bottom.toFloat() / h)
    } finally {
      frame.recycle()
    }
  }

  /** Drops slivers that are just compression noise and caps each edge like the crop UI does. */
  private fun clean(v: Float) = if (v < MIN_BAR) 0f else minOf(v, MAX_EDGE)

  private fun luma(p: Int): Int {
    val r = (p shr 16) and 0xff
    val g = (p shr 8) and 0xff
    val b = p and 0xff
    return (299 * r + 587 * g + 114 * b) / 1000
  }

  private fun frameAt(timeMs: Long): Bitmap? {
    val us = timeMs * 1000
    // Keyframes are enough here and much faster to decode than exact frames.
    val option = MediaMetadataRetriever.OPTION_CLOSEST_SYNC
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        retriever.getScaledFrameAtTime(us, option, SAMPLE_PX, SAMPLE_PX)
      } else {
        retriever.getFrameAtTime(us, option)?.let { full ->
          val scale = SAMPLE_PX.toFloat() / maxOf(full.width, full.height)
          if (scale >= 1f) return@let full
          Bitmap.createScaledBitmap(full, (full.width * scale).toInt(), (full.height * scale).toInt(), true)
            .also { if (it !== full) full.recycle() }
        }
      }
    } catch (e: RuntimeException) {
      null
    }
  }

  companion object {
    const val SAMPLES = 8
    const val SAMPLE_PX = 320
    const val DARK_LUMA = 28
    /** Share of a row/column that must be dark for it to count as part of a bar. */
    const val DARK_FRACTION = 0.97
    const val MAX_BARS_FRACTION = 0.9
    /** Bars thinner than this (1% of the frame) are ignored. */
    const val MIN_BAR = 0.01f
    const val MAX_EDGE = 0.45f
  }
}
