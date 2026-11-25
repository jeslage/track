import Foundation

// Mirrors the JSON of `track status|start|switch|stop|project list --json`.
// The CLI only ever adds fields, so decoding ignores unknown keys.

public struct ClientInfo: Codable, Equatable, Sendable {
  public let name: String
  /// Hex such as "#f97316", or nil for a client without a color.
  public let color: String?
}

public struct RunningTimer: Codable, Equatable, Sendable {
  public let key: String
  public let project: String
  public let description: String?
  public let startedAt: Date
  public let elapsedMs: Int
  public let forgotten: Bool
  public let client: ClientInfo?
}

public struct StatusSnapshot: Codable, Equatable, Sendable {
  public let running: RunningTimer?
  public let todayMs: Int

  public init(running: RunningTimer?, todayMs: Int) {
    self.running = running
    self.todayMs = todayMs
  }
}

public struct StoppedTimer: Codable, Equatable, Sendable {
  public let key: String
  public let project: String
  public let durationMs: Int
  public let discarded: Bool
}

/// What start / switch / stop print: the new status plus the timer that ended, if any.
public struct ActionResult: Codable, Equatable, Sendable {
  public let running: RunningTimer?
  public let todayMs: Int
  public let stopped: StoppedTimer?

  public var snapshot: StatusSnapshot { StatusSnapshot(running: running, todayMs: todayMs) }
}

public struct ProjectInfo: Codable, Equatable, Identifiable, Sendable {
  public let key: String
  public let name: String
  public let client: ClientInfo?
  public let archived: Bool
  public var id: String { key }
}

struct CLIErrorPayload: Codable {
  let error: String
}

public enum TrackDecoding {
  /// JSONDecoder for the CLI's timestamps (ISO 8601 with milliseconds, from `Date.toISOString()`).
  public static func decoder() -> JSONDecoder {
    let decoder = JSONDecoder()
    decoder.dateDecodingStrategy = .custom { decoder in
      let text = try decoder.singleValueContainer().decode(String.self)
      let fractional = ISO8601DateFormatter()
      fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
      let plain = ISO8601DateFormatter()
      if let date = fractional.date(from: text) ?? plain.date(from: text) { return date }
      throw DecodingError.dataCorrupted(
        .init(codingPath: decoder.codingPath, debugDescription: "Not an ISO 8601 date: \(text)"))
    }
    return decoder
  }
}
