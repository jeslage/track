import Foundation

/// What the person is asked when they come back from being away while a timer ran.
public struct IdlePrompt: Equatable, Sendable {
  /// The last input before the break: where the idle time starts.
  public let awaySince: Date
  /// The first input after it.
  public let returnedAt: Date
  /// The timer that was running (its start time identifies it), so a stale prompt can be dropped.
  public let timerStartedAt: Date

  public init(awaySince: Date, returnedAt: Date, timerStartedAt: Date) {
    self.awaySince = awaySince
    self.returnedAt = returnedAt
    self.timerStartedAt = timerStartedAt
  }

  public var duration: TimeInterval { returnedAt.timeIntervalSince(awaySince) }
}

/// Notices when someone leaves the keyboard for a while with a timer running, and answers once they are back.
/// Pure: the caller feeds it the seconds since the last keyboard or mouse event (a poll every few seconds) and
/// tells it when the Mac goes to sleep. Nothing here reads the system.
public struct IdleMonitor: Equatable, Sendable {
  /// No input for this long counts as away. Zero or less turns idle detection off.
  public let threshold: TimeInterval
  /// Set while the person is away: the time of their last input.
  public private(set) var awaySince: Date?

  public static let defaultMinutes = 10

  public init(threshold: TimeInterval) {
    self.threshold = threshold
  }

  /// `$TRACK_IDLE_MINUTES`: minutes without input before asking (default 10, `0` turns it off, junk means default).
  public static func threshold(environment: [String: String]) -> TimeInterval {
    guard let text = environment["TRACK_IDLE_MINUTES"]?.trimmingCharacters(in: .whitespaces), !text.isEmpty,
      let minutes = Double(text), minutes >= 0
    else { return TimeInterval(defaultMinutes * 60) }
    return minutes * 60
  }

  /// The Mac is going to sleep: if nobody is marked away yet, the break starts at the last input.
  public mutating func noteSleep(now: Date, idleSeconds: TimeInterval) {
    guard threshold > 0, awaySince == nil else { return }
    awaySince = now.addingTimeInterval(-max(0, idleSeconds))
  }

  /// Call on every poll. Returns a prompt once, on the first poll after the person is back from a long enough break
  /// that happened while this timer was running.
  public mutating func observe(now: Date, idleSeconds: TimeInterval, running: RunningTimer?) -> IdlePrompt? {
    guard threshold > 0, let running, !running.forgotten else {
      // Nothing to ask about (no timer, or the forgotten-timer question already covers it).
      awaySince = nil
      return nil
    }
    if idleSeconds >= threshold {
      if awaySince == nil { awaySince = now.addingTimeInterval(-idleSeconds) }
      return nil
    }
    guard let away = awaySince else { return nil }
    awaySince = nil
    let returnedAt = now.addingTimeInterval(-max(0, idleSeconds))
    // A timer started during the break (from the CLI, say) has no idle time in it; short breaks aren't asked about.
    guard running.startedAt < away, returnedAt.timeIntervalSince(away) >= threshold else { return nil }
    return IdlePrompt(awaySince: away, returnedAt: returnedAt, timerStartedAt: running.startedAt)
  }
}
