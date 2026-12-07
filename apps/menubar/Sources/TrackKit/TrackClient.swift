import Foundation

public enum TrackClientError: LocalizedError, Equatable {
  case notFound
  /// A message from the CLI itself (`{ "error": … }`), meant to be shown as is.
  case cli(String)
  case badOutput(String)
  case timeout

  public var errorDescription: String? {
    switch self {
    case .notFound: return tr("track not found. Install it with `bun run install-bin` or set TRACK_BIN.")
    case .cli(let message): return message
    case .badOutput(let detail): return tr("Unexpected output from track: %@", detail)
    case .timeout: return tr("track did not answer in time.")
    }
  }
}

/// Runs the `track` CLI with `--json`. All rules stay in the CLI; this only invokes it and decodes the result.
public struct TrackClient: Sendable {
  public let binary: URL
  /// Long enough for the CLI to sync first (online mode waits up to a few seconds for the server per command).
  public var timeout: TimeInterval = 12

  public init(binary: URL) { self.binary = binary }

  /// $TRACK_BIN, then ~/.local/bin/track, then the usual bin directories and PATH (a GUI app has no shell PATH).
  public static func locate(
    environment: [String: String] = ProcessInfo.processInfo.environment,
    home: String = NSHomeDirectory(),
    isExecutable: (String) -> Bool = { FileManager.default.isExecutableFile(atPath: $0) }
  ) -> URL? {
    var candidates: [String] = []
    if let override = environment["TRACK_BIN"], !override.isEmpty { candidates.append(override) }
    candidates.append("\(home)/.local/bin/track")
    candidates += ["/opt/homebrew/bin/track", "/usr/local/bin/track"]
    candidates += (environment["PATH"] ?? "").split(separator: ":").map { "\($0)/track" }
    return candidates.first(where: isExecutable).map { URL(fileURLWithPath: $0) }
  }

  public func status() async throws -> StatusSnapshot {
    try decode(StatusSnapshot.self, from: try await run(["status", "--json"]))
  }

  /// The profile this CLI uses and where its database is. Throws on CLIs that predate profiles.
  public func profile() async throws -> ProfileInfo {
    try decode(ProfileInfo.self, from: try await run(["profile", "show", "--json"]))
  }

  public func projects() async throws -> [ProjectInfo] {
    try decode([ProjectInfo].self, from: try await run(["project", "list", "--json"]))
  }

  /// Starts a timer. Fails with the CLI's message if one is already running (use `switchTo` then).
  public func start(project: String, description: String? = nil) async throws -> ActionResult {
    try decode(ActionResult.self, from: try await run(startArgs("start", project, description)))
  }

  /// Stops the running timer and starts another one, in one step.
  public func switchTo(project: String, description: String? = nil) async throws -> ActionResult {
    try decode(ActionResult.self, from: try await run(startArgs("switch", project, description)))
  }

  /// Stops the running timer; `at` is "HH:mm" (on the day it started), "10m ago" or an ISO time. Nil means now.
  public func stop(at: String? = nil) async throws -> ActionResult {
    var args = ["stop", "--json"]
    if let at, !at.trimmingCharacters(in: .whitespaces).isEmpty { args += ["--at", at] }
    return try decode(ActionResult.self, from: try await run(args))
  }

  private func startArgs(_ command: String, _ project: String, _ description: String?) -> [String] {
    var args = [command, "--json", "-p", project]
    if let description, !description.isEmpty { args.append(description) }
    return args
  }

  func decode<T: Decodable>(_ type: T.Type, from output: Output) throws -> T {
    if output.exitCode != 0 {
      if let payload = try? JSONDecoder().decode(CLIErrorPayload.self, from: output.stdout) {
        throw TrackClientError.cli(payload.error)
      }
      let detail = String(decoding: output.stderr, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
      throw TrackClientError.badOutput(detail.isEmpty ? "exit code \(output.exitCode)" : detail)
    }
    do { return try TrackDecoding.decoder().decode(T.self, from: output.stdout) }
    catch { throw TrackClientError.badOutput("\(error)") }
  }

  struct Output {
    let stdout: Data
    let stderr: Data
    let exitCode: Int32
  }

  /// Runs the binary off the main thread and kills it after `timeout`.
  func run(_ arguments: [String]) async throws -> Output {
    let binary = binary
    let timeout = timeout
    return try await withCheckedThrowingContinuation { continuation in
      DispatchQueue.global().async {
        continuation.resume(with: Result { try Self.runBlocking(binary, arguments, timeout) })
      }
    }
  }

  private static func runBlocking(_ binary: URL, _ arguments: [String], _ timeout: TimeInterval) throws -> Output {
    let process = Process()
    process.executableURL = binary
    process.arguments = arguments
    process.currentDirectoryURL = URL(fileURLWithPath: NSHomeDirectory())
    process.standardInput = FileHandle.nullDevice
    let out = Pipe()
    let err = Pipe()
    process.standardOutput = out
    process.standardError = err
    do { try process.run() } catch { throw TrackClientError.notFound }

    let timedOut = TimedOutFlag()
    let killer = DispatchWorkItem {
      timedOut.set()
      process.terminate()
    }
    DispatchQueue.global().asyncAfter(deadline: .now() + timeout, execute: killer)

    // Drain stderr on its own thread so a full pipe can't block the child while we read stdout.
    let errData = DataBox()
    let errDone = DispatchSemaphore(value: 0)
    DispatchQueue.global().async {
      errData.value = err.fileHandleForReading.readDataToEndOfFile()
      errDone.signal()
    }
    let outData = out.fileHandleForReading.readDataToEndOfFile()
    process.waitUntilExit()
    errDone.wait()
    killer.cancel()

    if timedOut.value { throw TrackClientError.timeout }
    return Output(stdout: outData, stderr: errData.value, exitCode: process.terminationStatus)
  }
}

private final class TimedOutFlag: @unchecked Sendable {
  private let lock = NSLock()
  private var flag = false
  func set() { lock.lock(); flag = true; lock.unlock() }
  var value: Bool { lock.lock(); defer { lock.unlock() }; return flag }
}

private final class DataBox: @unchecked Sendable {
  var value = Data()
}
