import AppKit
import CoreGraphics
import Foundation
import TrackKit

/// Feeds `IdleMonitor` from the system: polls the time since the last keyboard or mouse event (needs no permission)
/// and hears about sleep. All the decisions are the monitor's.
@MainActor
final class IdleWatcher {
  private var monitor: IdleMonitor
  private var timer: Timer?
  private var observers: [NSObjectProtocol] = []
  private let running: () -> RunningTimer?
  private let onReturn: (IdlePrompt) -> Void

  init(
    threshold: TimeInterval = IdleMonitor.threshold(environment: ProcessInfo.processInfo.environment),
    running: @escaping () -> RunningTimer?, onReturn: @escaping (IdlePrompt) -> Void
  ) {
    monitor = IdleMonitor(threshold: threshold)
    self.running = running
    self.onReturn = onReturn
  }

  var enabled: Bool { monitor.threshold > 0 }

  func start() {
    guard enabled, timer == nil else { return }
    timer = Timer.scheduledTimer(withTimeInterval: 10, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.poll() }
    }
    // A sleeping Mac runs no timers, so the monitor is told when the break starts.
    observers.append(
      NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.willSleepNotification, object: nil, queue: .main) {
        [weak self] _ in
        MainActor.assumeIsolated { self?.sleeping() }
      })
  }

  /// Seconds since the last keyboard, mouse or trackpad event of this login session.
  static func idleSeconds() -> TimeInterval {
    CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: CGEventType(rawValue: ~0)!)
  }

  private func poll() {
    if let prompt = monitor.observe(now: Date(), idleSeconds: Self.idleSeconds(), running: running()) { onReturn(prompt) }
  }

  private func sleeping() {
    guard running() != nil else { return }
    monitor.noteSleep(now: Date(), idleSeconds: Self.idleSeconds())
  }
}
