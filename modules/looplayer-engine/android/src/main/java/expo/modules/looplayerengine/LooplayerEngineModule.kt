package expo.modules.looplayerengine

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * LooplayerEngine — the native 5-track render engine (deliberation 08).
 *
 * Android bounded v1: full audio mixdown (every layer's phrase window
 * decoded to PCM, mixed at volume) plus root-layer video passthrough,
 * muxed to mp4. Overlay video compositing is the flagged v2 endpoint.
 *
 * The clock half mirrors iOS: `System.nanoTime()` is CLOCK_MONOTONIC, the
 * same domain `AudioTimestamp.nanoTime` reports for the audio sink, so
 * boundary scheduling counts in the audio hardware's timebase instead of
 * the JS timer domain.
 */
class LooplayerEngineModule : Module() {
  private val timeline = HostTimeline()

  override fun definition() = ModuleDefinition {
    Name("LooplayerEngine")

    Events("onLoopBoundary")

    timeline.onBoundary = { payload -> sendEvent("onLoopBoundary", payload) }

    // ── clock ──────────────────────────────────────────────────────────

    Function("audioNowMs") { HostClock.nowMs() }

    AsyncFunction("startTimeline") { masterDurationMs: Double, epochMs: Double, warningLeadMs: Double ->
      timeline.start(masterDurationMs, epochMs, warningLeadMs)
    }

    AsyncFunction("syncTimeline") { masterDurationMs: Double, epochMs: Double ->
      timeline.sync(masterDurationMs, epochMs)
    }

    AsyncFunction("stopTimeline") {
      timeline.stop()
    }

    // ── offline render ─────────────────────────────────────────────────

    AsyncFunction("getCapabilities") {
      mapOf(
        "audioMix" to "full",
        "videoComposite" to "root-only"
      )
    }

    AsyncFunction("renderComposition") { manifestJson: String ->
      LooplayerRenderer(
        appContext.reactContext ?: throw IllegalStateException("no react context")
      ).render(manifestJson)
    }
  }
}

internal object HostClock {
  /** Monotonic milliseconds in the CLOCK_MONOTONIC (audio sink) domain. */
  fun nowMs(): Double = System.nanoTime() / 1_000_000.0
}

/**
 * A master musical timeline anchored on the host clock, plus a scheduler
 * that fires one warning per loop boundary at `boundary − warningLeadMs`.
 * The payload carries the intended fire time so the receiver can measure
 * its own delivery lateness instead of guessing it.
 */
internal class HostTimeline {
  @Volatile
  var onBoundary: ((Map<String, Any?>) -> Unit)? = null

  private val lock = Any()
  private val executor = Executors.newSingleThreadScheduledExecutor { runnable ->
    Thread(runnable, "looplayer.engine.timeline").apply { isDaemon = true }
  }
  private var future: ScheduledFuture<*>? = null

  private var masterDurationMs: Double = 0.0
  private var epochMs: Double = 0.0
  private var warningLeadMs: Double = 0.0
  private var nextWarningAtMs: Double = 0.0

  fun start(masterDurationMs: Double, epochMs: Double, warningLeadMs: Double) {
    synchronized(lock) {
      this.masterDurationMs = masterDurationMs
      this.epochMs = epochMs
      this.warningLeadMs = warningLeadMs
    }
    arm()
  }

  fun sync(masterDurationMs: Double, epochMs: Double) {
    synchronized(lock) {
      if (masterDurationMs > 0) this.masterDurationMs = masterDurationMs
      this.epochMs = epochMs
    }
    arm()
  }

  fun stop() {
    synchronized(lock) {
      future?.cancel(false)
      future = null
    }
  }

  private fun arm() {
    val delayMs = synchronized(lock) {
      future?.cancel(false)
      future = null
      val md = masterDurationMs
      val lead = warningLeadMs
      if (md <= 0 || lead < 0) {
        null
      } else {
        val now = HostClock.nowMs()
        val boundary = epochMs + Math.ceil((now + lead - epochMs) / md) * md
        nextWarningAtMs = boundary - lead
        Math.max(0.0, nextWarningAtMs - now).toLong()
      }
    } ?: return
    future = executor.schedule({ fire() }, delayMs, TimeUnit.MILLISECONDS)
  }

  private fun fire() {
    val payload = synchronized(lock) {
      val md = masterDurationMs
      if (md <= 0) {
        null
      } else {
        val intended = nextWarningAtMs
        val boundary = intended + warningLeadMs
        nextWarningAtMs = boundary + md
        val fired = HostClock.nowMs()
        var position = (fired - epochMs) % md
        if (position < 0) position += md
        mapOf(
          "intendedAtMs" to intended,
          "firedAtMs" to fired,
          "latenessMs" to fired - intended,
          "boundaryMs" to boundary,
          "positionMs" to position
        )
      }
    } ?: return

    onBoundary?.invoke(payload)

    // continuous warnings: re-arm one period out
    val nextDelay = synchronized(lock) {
      Math.max(0.0, nextWarningAtMs - warningLeadMs - HostClock.nowMs()).toLong()
    }
    future = executor.schedule({ fire() }, nextDelay, TimeUnit.MILLISECONDS)
  }
}
