import ExpoModulesCore
import AVFoundation
import Foundation

/**
 * LooplayerEngine — the native 5-track render engine (deliberation 08).
 *
 * Consumes the deterministic composition manifest (deliberation 04 trim
 * math) and renders the composite: every layer's phrase window inserted
 * into an AVMutableComposition, per-layer volume via AVAudioMix, per-layer
 * opacity + COVER-fit transform via AVMutableVideoComposition, exported
 * through AVAssetExportSession to an mp4.
 */
public class LooplayerEngineModule: Module {
  private let timeline = HostTimeline()

  public func definition() -> ModuleDefinition {
    Name("LooplayerEngine")

    Events("onLoopBoundary")

    timeline.onBoundary = { [weak self] payload in
      self?.sendEvent("onLoopBoundary", payload)
    }

    // ── clock ──────────────────────────────────────────────────────────
    // mach_absolute_time is the tick domain AVAudioTime.hostTime converts
    // from, so a boundary armed here counts in the audio hardware's own
    // timebase instead of the JS timer domain.

    Function("audioNowMs") { () -> Double in
      HostClock.nowMs()
    }

    AsyncFunction("startTimeline") { (masterDurationMs: Double, epochMs: Double, warningLeadMs: Double) in
      self.timeline.start(
        masterDurationMs: masterDurationMs,
        epochMs: epochMs,
        warningLeadMs: warningLeadMs
      )
    }

    AsyncFunction("syncTimeline") { (masterDurationMs: Double, epochMs: Double) in
      self.timeline.sync(masterDurationMs: masterDurationMs, epochMs: epochMs)
    }

    AsyncFunction("stopTimeline") {
      self.timeline.stop()
    }

    // ── offline render ─────────────────────────────────────────────────

    AsyncFunction("getCapabilities") {
      return [
        "audioMix": "full",
        "videoComposite": "full",
      ] as [String: String]
    }

    AsyncFunction("renderComposition") { (manifestJson: String) throws -> [String: Any] in
      try await CompositeRenderer().render(manifestJson: manifestJson)
    }
  }
}

// MARK: - host clock

enum HostClock {
  private static let timebase: mach_timebase_info_data_t = {
    var info = mach_timebase_info_data_t()
    mach_timebase_info(&info)
    return info
  }()

  /// Monotonic milliseconds in the mach host-time domain.
  static func nowMs() -> Double {
    let ticks = mach_absolute_time()
    return Double(ticks) * Double(timebase.numer) / Double(timebase.denom) / 1_000_000.0
  }
}

// MARK: - boundary timeline

/// A master musical timeline anchored on the host clock, plus a scheduler
/// that fires one warning per loop boundary at `boundary − warningLeadMs`.
/// The payload carries the intended fire time so the receiver can measure
/// its own delivery lateness instead of guessing it.
final class HostTimeline {
  var onBoundary: (([String: Any?]) -> Void)?

  private let lock = NSLock()
  private let queue = DispatchQueue(label: "looplayer.engine.timeline", qos: .userInteractive)
  private var source: DispatchSourceTimer?

  private var masterDurationMs: Double = 0
  private var epochMs: Double = 0
  private var warningLeadMs: Double = 0
  private var nextWarningAtMs: Double = 0

  func start(masterDurationMs: Double, epochMs: Double, warningLeadMs: Double) {
    lock.lock()
    self.masterDurationMs = masterDurationMs
    self.epochMs = epochMs
    self.warningLeadMs = warningLeadMs
    lock.unlock()
    arm()
  }

  func sync(masterDurationMs: Double, epochMs: Double) {
    lock.lock()
    if masterDurationMs > 0 { self.masterDurationMs = masterDurationMs }
    self.epochMs = epochMs
    lock.unlock()
    arm()
  }

  func stop() {
    lock.lock()
    source?.cancel()
    source = nil
    lock.unlock()
  }

  private func arm() {
    lock.lock()
    source?.cancel()
    source = nil

    let md = masterDurationMs
    let epoch = epochMs
    let lead = warningLeadMs
    guard md > 0, lead >= 0 else { lock.unlock(); return }

    let now = HostClock.nowMs()
    let boundary = epoch + ceil((now + lead - epoch) / md) * md
    nextWarningAtMs = boundary - lead
    let delayMs = max(0, nextWarningAtMs - now)

    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(
      deadline: .now() + .milliseconds(Int(delayMs)),
      repeating: .milliseconds(max(1, Int(md.rounded()))),
      leeway: .microseconds(200)
    )
    timer.setEventHandler { [weak self] in
      self?.fire()
    }
    source = timer
    timer.resume()
    lock.unlock()
  }

  private func fire() {
    lock.lock()
    guard masterDurationMs > 0 else { lock.unlock(); return }
    let md = masterDurationMs
    let epoch = epochMs
    let intended = nextWarningAtMs
    let boundary = intended + warningLeadMs
    nextWarningAtMs = boundary + md
    lock.unlock()

    let fired = HostClock.nowMs()
    var position = (fired - epoch).truncatingRemainder(dividingBy: md)
    if position < 0 { position += md }

    onBoundary?([
      "intendedAtMs": intended,
      "firedAtMs": fired,
      "latenessMs": fired - intended,
      "boundaryMs": boundary,
      "positionMs": position,
    ])
  }
}

private struct LayerSpec {
  let sourceUri: String
  let startMs: Double
  let endMs: Double
  let volume: Float
  let opacity: Float
}

private enum RenderError: Error {
  case invalidManifest(String)
  case missingTrack(String)
  case exportFailed(String)
}

private final class CompositeRenderer {
  func render(manifestJson: String) async throws -> [String: Any] {
    guard let data = manifestJson.data(using: .utf8),
          let root = try JSONSerialization.jsonObject(with: data) as? [String: Any],
          let masterDurationMs = root["masterDurationMs"] as? Double,
          let rawLayers = root["layers"] as? [[String: Any]] else {
      throw RenderError.invalidManifest("malformed composition manifest")
    }
    let rawRepeat = (root["loopRepeat"] as? Int) ?? Int((root["loopRepeat"] as? Double) ?? 1.0)
    let loopRepeat = (rawRepeat == 4 || rawRepeat == 8) ? rawRepeat : 1
    let totalDurationMs = masterDurationMs * Double(loopRepeat)
    let masterCM = CMTime(seconds: masterDurationMs / 1000.0, preferredTimescale: 600)
    let totalCM = CMTime(seconds: totalDurationMs / 1000.0, preferredTimescale: 600)

    var specs: [LayerSpec] = []
    for raw in rawLayers {
      guard let uri = raw["sourceUri"] as? String,
            let start = raw["startTrimMs"] as? Double,
            let end = raw["endTrimMs"] as? Double else {
        throw RenderError.invalidManifest("layer missing uri or window")
      }
      let volume = raw["volume"] as? Double ?? 1
      let opacity = raw["opacity"] as? Double ?? 1
      specs.append(LayerSpec(
        sourceUri: uri,
        startMs: start,
        endMs: end,
        volume: Float(min(max(volume, 0), 1)),
        opacity: Float(min(max(opacity, 0), 1))
      ))
    }
    guard !specs.isEmpty else { throw RenderError.invalidManifest("no layers") }

    let composition = AVMutableComposition()
    let videoComposition = AVMutableVideoComposition()
    var audioMixParams: [AVAudioMixInputParameters] = []
    var videoInstructions: [AVMutableVideoCompositionLayerInstruction] = []
    var renderWidth: CGFloat = 1080
    var renderHeight: CGFloat = 1920

    for (i, spec) in specs.enumerated() {
      let resolvedUrl: URL
      if spec.sourceUri.hasPrefix("file://"), let parsed = URL(string: spec.sourceUri) {
        resolvedUrl = parsed
      } else {
        resolvedUrl = URL(fileURLWithPath: spec.sourceUri)
      }
      let asset = AVURLAsset(url: resolvedUrl)
      let start = CMTime(seconds: spec.startMs / 1000.0, preferredTimescale: 600)
      let duration = CMTime(seconds: max(0.01, (spec.endMs - spec.startMs) / 1000.0), preferredTimescale: 600)

      if let videoTrack = try await asset.loadTracks(withMediaType: .video).first {
        let compVideo = composition.addMutableTrack(
          withMediaType: .video,
          preferredTrackID: kCMPersistentTrackID_Invalid
        )
        if let compVideo {
          for rep in 0..<loopRepeat {
            let insertAt = CMTimeMultiply(masterCM, multiplier: Int32(rep))
            try compVideo.insertTimeRange(
              CMTimeRange(start: start, duration: duration),
              of: videoTrack,
              at: insertAt
            )
          }
          let natural = try await videoTrack.load(.naturalSize)
          if i == 0, natural.width > 0, natural.height > 0 {
            renderWidth = natural.width
            renderHeight = natural.height
          }
          let instruction = AVMutableVideoCompositionLayerInstruction(assetTrack: compVideo)
          instruction.setOpacity(spec.opacity, at: .zero)
          instruction.setTransform(coverTransform(
            source: try await videoTrack.load(.naturalSize),
            renderWidth: renderWidth,
            renderHeight: renderHeight
          ), at: .zero)
          videoInstructions.append(instruction)
        }
      }

      if let audioTrack = try await asset.loadTracks(withMediaType: .audio).first {
        let compAudio = composition.addMutableTrack(
          withMediaType: .audio,
          preferredTrackID: kCMPersistentTrackID_Invalid
        )
        if let compAudio {
          for rep in 0..<loopRepeat {
            let insertAt = CMTimeMultiply(masterCM, multiplier: Int32(rep))
            try compAudio.insertTimeRange(
              CMTimeRange(start: start, duration: duration),
              of: audioTrack,
              at: insertAt
            )
          }
          let params = AVMutableAudioMixInputParameters(track: compAudio)
          params.setVolume(spec.volume, at: .zero)
          audioMixParams.append(params)
        }
      }
    }

    let audioMix = AVMutableAudioMix()
    audioMix.inputParameters = audioMixParams

    // Audio-only composition path ("no video" mode): export pure 5-track M4A mixdown
    // instead of failing with missingTrack("no video tracks")!
    if videoInstructions.isEmpty {
      guard !audioMixParams.isEmpty else {
        throw RenderError.missingTrack("no audio or video tracks")
      }
      let audioOutURL = FileManager.default.temporaryDirectory
        .appendingPathComponent("looplayer-composition-\(UUID().uuidString).m4a")
      try? FileManager.default.removeItem(at: audioOutURL)
      guard let audioExporter = AVAssetExportSession(
        asset: composition,
        presetName: AVAssetExportPresetAppleM4A
      ) else {
        throw RenderError.exportFailed("could not create m4a export session")
      }
      audioExporter.outputURL = audioOutURL
      audioExporter.outputFileType = .m4a
      audioExporter.audioMix = audioMix
      audioExporter.timeRange = CMTimeRange(
        start: .zero,
        duration: totalCM
      )
      return try await withCheckedThrowingContinuation { continuation in
        audioExporter.exportAsynchronously {
          switch audioExporter.status {
          case .completed:
            continuation.resume(returning: [
              "uri": audioOutURL.absoluteString,
              "durationMs": totalDurationMs,
            ] as [String: Any])
          case .failed, .cancelled:
            continuation.resume(throwing: RenderError.exportFailed(
              audioExporter.error?.localizedDescription ?? "m4a export did not complete"
            ))
          default:
            continuation.resume(throwing: RenderError.exportFailed("unknown m4a export state"))
          }
        }
      }
    }

    let instruction = AVMutableVideoCompositionInstruction()
    instruction.timeRange = CMTimeRange(
      start: .zero,
      duration: totalCM
    )
    instruction.layerInstructions = videoInstructions
    videoComposition.instructions = [instruction]
    videoComposition.frameDuration = CMTime(value: 1, timescale: 30)
    videoComposition.renderSize = CGSize(width: renderWidth, height: renderHeight)

    let outputURL = FileManager.default.temporaryDirectory
      .appendingPathComponent("looplayer-composition-\(UUID().uuidString).mp4")
    try? FileManager.default.removeItem(at: outputURL)

    guard let exporter = AVAssetExportSession(
      asset: composition,
      presetName: AVAssetExportPresetHighestQuality
    ) else {
      throw RenderError.exportFailed("could not create export session")
    }
    exporter.outputURL = outputURL
    exporter.outputFileType = .mp4
    exporter.videoComposition = videoComposition
    exporter.audioMix = audioMix
    exporter.shouldOptimizeForNetworkUse = true

    return try await withCheckedThrowingContinuation { continuation in
      exporter.exportAsynchronously {
        switch exporter.status {
        case .completed:
          continuation.resume(returning: [
            "uri": outputURL.absoluteString,
            "durationMs": totalDurationMs,
          ] as [String: Any])
        case .failed, .cancelled:
          continuation.resume(throwing: RenderError.exportFailed(
            exporter.error?.localizedDescription ?? "export did not complete"
          ))
        default:
          continuation.resume(throwing: RenderError.exportFailed("unknown export state"))
        }
      }
    }
  }

  /** COVER-fit: scale to fill the render frame, centered. */
  private func coverTransform(
    source: CGSize,
    renderWidth: CGFloat,
    renderHeight: CGFloat
  ) -> CGAffineTransform {
    guard source.width > 0, source.height > 0 else { return .identity }
    let scale = max(renderWidth / source.width, renderHeight / source.height)
    let scaled = CGSize(width: source.width * scale, height: source.height * scale)
    return CGAffineTransform(scaleX: scale, y: scale)
      .translatedBy(
        x: (renderWidth - scaled.width) / 2 / scale,
        y: (renderHeight - scaled.height) / 2 / scale
      )
  }
}
