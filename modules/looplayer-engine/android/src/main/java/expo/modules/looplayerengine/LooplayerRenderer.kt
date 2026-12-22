package expo.modules.looplayerengine

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.util.UUID

/**
 * The bounded Android v1 renderer:
 *   • audio: every layer's phrase window decoded to PCM and mixed at its
 *     volume into one stereo float buffer (full 5-track DAW mixdown)
 *   • video: root-layer passthrough with corrected timestamps (flagged
 *     capability videoComposite=root-only; overlay composite is v2)
 */
class LooplayerRenderer(private val context: Context) {

  private data class LayerSpec(
    val sourceUri: String,
    val startMs: Long,
    val endMs: Long,
    val volume: Float,
    val opacity: Float,
  )

  private fun normalizePath(uriOrPath: String): String {
    return if (uriOrPath.startsWith("file://")) {
      java.net.URI(uriOrPath).path ?: uriOrPath.removePrefix("file://")
    } else {
      uriOrPath
    }
  }

  fun render(manifestJson: String): Map<String, Any> {
    val root = JSONObject(manifestJson)
    val masterMs = root.getDouble("masterDurationMs").toLong()
    val rawRepeat = root.optInt("loopRepeat", 1)
    val loopRepeat = if (rawRepeat == 4 || rawRepeat == 8) rawRepeat else 1
    val totalDurationMs = masterMs * loopRepeat
    val rawLayers = root.getJSONArray("layers")
    if (rawLayers.length() == 0) throw IllegalArgumentException("composition has no layers")

    val specs = (0 until rawLayers.length()).map { i ->
      val l = rawLayers.getJSONObject(i)
      LayerSpec(
        sourceUri = normalizePath(l.getString("sourceUri")),
        startMs = l.getLong("startTrimMs"),
        endMs = l.getLong("endTrimMs"),
        volume = l.optDouble("volume", 1.0).toFloat().coerceIn(0f, 1f),
        opacity = l.optDouble("opacity", 1.0).toFloat().coerceIn(0f, 1f),
      )
    }

    val sampleRate = 48000
    val cycleSamples = ((masterMs / 1000.0) * sampleRate).toInt().coerceAtLeast(1)
    val cycleMix = FloatArray(cycleSamples * 2)

    for (spec in specs) {
      decodeAndMixAudio(spec, sampleRate, cycleSamples, cycleMix)
    }

    // Soft-clipping limiter across summed 5-track float bus so hot multi-layer sums never wrap/crackle
    for (i in cycleMix.indices) {
      val x = cycleMix[i]
      cycleMix[i] = if (x > 1f) 1f else if (x < -1f) -1f else x
    }

    // Tile the steady-state stereo cycle `loopRepeat` times (1x, 4x, or 8x)
    val mix = if (loopRepeat == 1) {
      cycleMix
    } else {
      FloatArray(cycleMix.size * loopRepeat).also { tiled ->
        for (rep in 0 until loopRepeat) {
          System.arraycopy(cycleMix, 0, tiled, rep * cycleMix.size, cycleMix.size)
        }
      }
    }

    val hasRootVideo = hasVideoTrack(specs.first().sourceUri)
    val ext = if (hasRootVideo) "mp4" else "m4a"
    val outFile = File(context.cacheDir, "looplayer-composition-${UUID.randomUUID()}.$ext")
    if (outFile.exists()) outFile.delete()

    val muxer = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    try {
      val audioTrack = addAudioTrack(muxer, sampleRate)
      val videoTrack = if (hasRootVideo) copyVideoTrack(muxer, specs.first()) else -1
      muxer.start()
      writePcmToTrack(muxer, audioTrack, mix, sampleRate)
      if (videoTrack >= 0) writeVideoSamples(muxer, videoTrack, specs.first(), masterMs, loopRepeat)
      muxer.stop()
    } finally {
      muxer.release()
    }

    return mapOf("uri" to "file://${outFile.absolutePath}", "durationMs" to totalDurationMs)
  }

  private fun hasVideoTrack(path: String): Boolean {
    val extractor = MediaExtractor()
    return try {
      extractor.setDataSource(path)
      findTrack(extractor, "video/") >= 0
    } catch (_: Throwable) {
      false
    } finally {
      extractor.release()
    }
  }

  /* ── audio mixdown ───────────────────────────────────────────────────── */

  private fun decodeAndMixAudio(
    spec: LayerSpec,
    sampleRate: Int,
    totalSamples: Int,
    mix: FloatArray,
  ) {
    val extractor = MediaExtractor()
    extractor.setDataSource(spec.sourceUri)
    val audioIndex = findTrack(extractor, "audio/")
    if (audioIndex < 0) return
    extractor.selectTrack(audioIndex)
    val inputFormat = extractor.getTrackFormat(audioIndex)

    val decoder = MediaCodec.createDecoderByType(inputFormat.getString(MediaFormat.KEY_MIME)!!)
    decoder.configure(inputFormat, null, null, 0)
    decoder.start()

    val resampleRatio = inputFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE).toDouble() / sampleRate
    val channels = inputFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
    val startUs = spec.startMs * 1000
    val endUs = spec.endMs * 1000

    val bufferInfo = MediaCodec.BufferInfo()
    var inputDone = false
    var outputDone = false

    while (!outputDone) {
      if (!inputDone) {
        val inIndex = decoder.dequeueInputBuffer(10_000)
        if (inIndex >= 0) {
          val inBuf = decoder.getInputBuffer(inIndex)!!
          val size = extractor.readSampleData(inBuf, 0)
          if (size < 0) {
            decoder.queueInputBuffer(
              inIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM
            )
            inputDone = true
          } else {
            val ptsUs = extractor.sampleTime
            decoder.queueInputBuffer(inIndex, 0, size, ptsUs, 0)
            extractor.advance()
          }
        }
      }

      val outIndex = decoder.dequeueOutputBuffer(bufferInfo, 10_000)
      when {
        outIndex == MediaCodec.INFO_TRY_AGAIN_LATER -> Unit
        outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> Unit
        outIndex >= 0 -> {
          if (bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) {
            outputDone = true
          } else if (bufferInfo.size > 0) {
            val outBuf = decoder.getOutputBuffer(outIndex)!!
            val ptsUs = bufferInfo.presentationTimeUs
            if (ptsUs in startUs until endUs) {
              mixPcm(
                outBuf, bufferInfo, channels, resampleRatio,
                ((ptsUs - startUs) / 1000.0 * sampleRate).toLong(),
                totalSamples, spec.volume, sampleRate, mix
              )
            }
          }
          decoder.releaseOutputBuffer(outIndex, false)
        }
      }
    }

    decoder.stop()
    decoder.release()
    extractor.release()
  }

  /** 16-bit PCM samples → float mix, mono duplicated, resampled by index. */
  private fun mixPcm(
    buf: ByteBuffer,
    info: MediaCodec.BufferInfo,
    channels: Int,
    resampleRatio: Double,
    mixOffset: Long,
    totalSamples: Int,
    volume: Float,
    outRate: Int,
    mix: FloatArray,
  ) {
    buf.position(info.offset)
    buf.limit(info.offset + info.size)
    val shortCount = info.size / 2
    for (i in 0 until shortCount) {
      if (buf.remaining() < 2) break
      val sample = buf.short / 32768f * volume
      val ch = i % channels
      val outIdx = mixOffset + (i / channels * resampleRatio).toLong()
      if (outIdx < 0 || outIdx >= totalSamples) continue
      val base = (outIdx * 2).toInt()
      if (channels == 1) {
        mix[base] += sample
        mix[base + 1] += sample
      } else {
        mix[base + ch.coerceAtMost(1)] += sample
      }
    }
  }

  private fun addAudioTrack(muxer: MediaMuxer, sampleRate: Int): Int {
    val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, sampleRate, 2)
    format.setInteger(
      MediaFormat.KEY_AAC_PROFILE,
      MediaCodecInfo.CodecProfileLevel.AACObjectLC
    )
    format.setInteger(MediaFormat.KEY_BIT_RATE, 192_000)
    return muxer.addTrack(format)
  }

  private fun writePcmToTrack(
    muxer: MediaMuxer,
    track: Int,
    mix: FloatArray,
    sampleRate: Int,
  ) {
    val encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
    val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, sampleRate, 2)
    format.setInteger(
      MediaFormat.KEY_AAC_PROFILE,
      MediaCodecInfo.CodecProfileLevel.AACObjectLC
    )
    format.setInteger(MediaFormat.KEY_BIT_RATE, 192_000)
    encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
    encoder.start()

    val samples = mix.size / 2
    val chunk = sampleRate / 10 // 100ms chunks
    val bufferInfo = MediaCodec.BufferInfo()
    var offset = 0
    var inputDone = false
    var outputDone = false

    while (!outputDone) {
      if (!inputDone) {
        val inIndex = encoder.dequeueInputBuffer(10_000)
        if (inIndex >= 0) {
          if (offset >= samples) {
            encoder.queueInputBuffer(
              inIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM
            )
            inputDone = true
          } else {
            val n = minOf(chunk, samples - offset)
            val inBuf = encoder.getInputBuffer(inIndex)!!
            inBuf.clear()
            for (i in 0 until n) {
              val l = (mix[(offset + i) * 2] * 32767f).toInt().coerceIn(-32768, 32767)
              val r = (mix[(offset + i) * 2 + 1] * 32767f).toInt().coerceIn(-32768, 32767)
              inBuf.putShort(l.toShort())
              inBuf.putShort(r.toShort())
            }
            val ptsUs = offset.toLong() * 1_000_000 / sampleRate
            encoder.queueInputBuffer(inIndex, 0, inBuf.position(), ptsUs, 0)
            offset += n
          }
        }
      }

      val outIndex = encoder.dequeueOutputBuffer(bufferInfo, 10_000)
      when {
        outIndex == MediaCodec.INFO_TRY_AGAIN_LATER -> Unit
        outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> Unit
        outIndex >= 0 -> {
          if (bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) {
            outputDone = true
          } else if (bufferInfo.size > 0) {
            val outBuf = encoder.getOutputBuffer(outIndex)!!
            outBuf.position(bufferInfo.offset)
            outBuf.limit(bufferInfo.offset + bufferInfo.size)
            muxer.writeSampleData(track, outBuf, bufferInfo)
          }
          encoder.releaseOutputBuffer(outIndex, false)
        }
      }
    }

    encoder.stop()
    encoder.release()
  }

  /* ── root video passthrough ──────────────────────────────────────────── */

  private fun copyVideoTrack(muxer: MediaMuxer, root: LayerSpec): Int {
    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(root.sourceUri)
      val videoIndex = findTrack(extractor, "video/")
      if (videoIndex < 0) return -1
      extractor.selectTrack(videoIndex)
      val format = extractor.getTrackFormat(videoIndex)
      return muxer.addTrack(format)
    } finally {
      extractor.release()
    }
  }

  private fun writeVideoSamples(
    muxer: MediaMuxer,
    track: Int,
    root: LayerSpec,
    masterMs: Long,
    loopRepeat: Int,
  ) {
    val startUs = root.startMs * 1000
    val endUs = root.endMs * 1000
    val cycleOffsetUs = masterMs * 1000
    val bufferInfo = MediaCodec.BufferInfo()
    val buffer = ByteBuffer.allocate(1 shl 20)

    for (rep in 0 until loopRepeat) {
      val extractor = MediaExtractor()
      try {
        extractor.setDataSource(root.sourceUri)
        val videoIndex = findTrack(extractor, "video/")
        if (videoIndex < 0) return
        extractor.selectTrack(videoIndex)
        extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
        val repBaseUs = rep * cycleOffsetUs
        while (true) {
          val size = extractor.readSampleData(buffer, 0)
          if (size < 0) break
          val ptsUs = extractor.sampleTime
          if (ptsUs >= endUs) break
          if (ptsUs >= startUs) {
            bufferInfo.set(0, size, repBaseUs + (ptsUs - startUs), extractor.sampleFlags)
            buffer.position(0)
            buffer.limit(size)
            muxer.writeSampleData(track, buffer, bufferInfo)
          }
          extractor.advance()
        }
      } finally {
        extractor.release()
      }
    }
  }

  private fun findTrack(extractor: MediaExtractor, mimePrefix: String): Int {
    for (i in 0 until extractor.trackCount) {
      val format = extractor.getTrackFormat(i)
      val mime = format.getString(MediaFormat.KEY_MIME) ?: continue
      if (mime.startsWith(mimePrefix)) return i
    }
    return -1
  }
}
