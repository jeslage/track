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

/// Team sync, from `status --json`'s `sync` field. Every field is optional on the wire, because older CLIs have
/// none of it or only part of it (`authFailed` came last).
public struct SyncInfo: Codable, Equatable, Sendable {
  /// This database has synced with a server.
  public let linked: Bool
  public let lastSyncedAt: Date?
  /// Changes waiting to be sent to the server.
  public let pending: Int
  /// The server refused this machine's login (revoked, expired): syncing has stopped until `track login`.
  public let authFailed: Bool

  public init(linked: Bool, lastSyncedAt: Date?, pending: Int, authFailed: Bool = false) {
    self.linked = linked
    self.lastSyncedAt = lastSyncedAt
    self.pending = pending
    self.authFailed = authFailed
  }

  public init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    linked = try container.decodeIfPresent(Bool.self, forKey: .linked) ?? false
    lastSyncedAt = try container.decodeIfPresent(Date.self, forKey: .lastSyncedAt)
    pending = try container.decodeIfPresent(Int.self, forKey: .pending) ?? 0
    authFailed = try container.decodeIfPresent(Bool.self, forKey: .authFailed) ?? false
  }
}

/// What the person should see about sync, most important first: a revoked login, then nothing set up, then
/// changes waiting, then all good.
public enum SyncState: Equatable, Sendable {
  case notLinked
  case upToDate(lastSyncedAt: Date?)
  case pending(Int)
  case loginRevoked
}

extension SyncInfo {
  public var state: SyncState {
    if authFailed { return .loginRevoked }
    if !linked { return .notLinked }
    if pending > 0 { return .pending(pending) }
    return .upToDate(lastSyncedAt: lastSyncedAt)
  }
}

public struct StatusSnapshot: Codable, Equatable, Sendable {
  public let running: RunningTimer?
  public let todayMs: Int
  /// Absent from CLIs that predate sync.
  public let sync: SyncInfo?
  /// The CLI profile in use (`track profile`); nil for the default one and for CLIs that predate profiles.
  public let profile: String?
  /// The server (and its dashboard) this device is logged into; nil when only local and for older CLIs.
  public let server: String?

  public init(running: RunningTimer?, todayMs: Int, sync: SyncInfo? = nil, profile: String? = nil, server: String? = nil) {
    self.server = server
    self.running = running
    self.todayMs = todayMs
    self.sync = sync
    self.profile = profile
  }

  public var syncState: SyncState { sync?.state ?? .notLinked }
}

/// `track profile show --json`: the profile in use and the files it keeps (the watcher follows `db`).
public struct ProfileInfo: Codable, Equatable, Sendable {
  public let name: String
  public let db: String
  public let config: String

  public init(name: String, db: String, config: String) {
    self.name = name
    self.db = db
    self.config = config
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
  public let sync: SyncInfo?
  public let stopped: StoppedTimer?

  public var snapshot: StatusSnapshot { StatusSnapshot(running: running, todayMs: todayMs, sync: sync) }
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
