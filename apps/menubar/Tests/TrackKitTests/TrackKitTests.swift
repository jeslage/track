import Foundation
import Testing

@testable import TrackKit

// Fixtures are real CLI output (see apps/cli/test/json.test.ts for the shapes the CLI guarantees).
let statusRunning = """
  {"running":{"key":"MA-1","project":"Feedback","description":null,"startedAt":"2026-11-25T08:14:26.132Z",\
  "elapsedMs":1313770,"forgotten":false,"client":{"name":"MA for animals","color":"#f97316"}},"todayMs":1313770}
  """
let statusIdle = #"{"running":null,"todayMs":0}"#

@Test func decodesRunningStatus() throws {
  let status = try TrackDecoding.decoder().decode(StatusSnapshot.self, from: Data(statusRunning.utf8))
  #expect(status.running?.key == "MA-1")
  #expect(status.running?.description == nil)
  #expect(status.running?.client?.color == "#f97316")
  #expect(status.todayMs == 1_313_770)
  #expect(status.running?.startedAt.timeIntervalSince1970 == 1_795_594_466.132)
}

@Test func decodesIdleStatusAndToleratesMissingRunning() throws {
  let idle = try TrackDecoding.decoder().decode(StatusSnapshot.self, from: Data(statusIdle.utf8))
  #expect(idle.running == nil)
  // older CLI versions left the key out entirely when idle
  let legacy = try TrackDecoding.decoder().decode(StatusSnapshot.self, from: Data(#"{"todayMs":5}"#.utf8))
  #expect(legacy.running == nil)
}

@Test func decodesActionResultAndProjects() throws {
  let json = """
    {"running":null,"todayMs":60000,"stopped":{"key":"INT-2","project":"Beta","durationMs":60000,"discarded":false},"extra":1}
    """
  let result = try TrackDecoding.decoder().decode(ActionResult.self, from: Data(json.utf8))
  #expect(result.stopped?.project == "Beta")
  #expect(result.snapshot.running == nil)

  let list = #"[{"key":"INT-2","name":"Beta","client":null,"archived":false}]"#
  let projects = try TrackDecoding.decoder().decode([ProjectInfo].self, from: Data(list.utf8))
  #expect(projects.first?.id == "INT-2")
}

@Test func cliErrorsBecomeMessages() throws {
  let client = TrackClient(binary: URL(fileURLWithPath: "/bin/echo"))
  let failure = TrackClient.Output(stdout: Data(#"{"error":"Nothing is being tracked."}"#.utf8), stderr: Data(), exitCode: 1)
  #expect(throws: TrackClientError.cli("Nothing is being tracked.")) { try client.decode(StatusSnapshot.self, from: failure) }
  let garbage = TrackClient.Output(stdout: Data("oops".utf8), stderr: Data("boom".utf8), exitCode: 1)
  #expect(throws: TrackClientError.badOutput("boom")) { try client.decode(StatusSnapshot.self, from: garbage) }
}

@Test func runsABinaryAndHandlesFailures() async throws {
  let sh = TrackClient(binary: URL(fileURLWithPath: "/bin/sh"))
  let output = try await sh.run(["-c", #"printf '{"running":null,"todayMs":7}'"#])
  #expect(try sh.decode(StatusSnapshot.self, from: output).todayMs == 7)

  await #expect(throws: TrackClientError.notFound) {
    try await TrackClient(binary: URL(fileURLWithPath: "/nonexistent/track")).status()
  }
  var slow = TrackClient(binary: URL(fileURLWithPath: "/bin/sleep"))
  slow.timeout = 0.3
  await #expect(throws: TrackClientError.timeout) { try await slow.run(["5"]) }
}

@Test func locatesTheBinary() {
  let found = TrackClient.locate(
    environment: ["TRACK_BIN": "/custom/track", "PATH": "/a:/b"], home: "/home/x",
    isExecutable: { $0 == "/custom/track" || $0 == "/b/track" })
  #expect(found?.path == "/custom/track")
  let viaPath = TrackClient.locate(environment: ["PATH": "/a:/b"], home: "/home/x", isExecutable: { $0 == "/b/track" })
  #expect(viaPath?.path == "/b/track")
  #expect(TrackClient.locate(environment: [:], home: "/home/x", isExecutable: { _ in false }) == nil)
}

@Test func formatsDurations() {
  #expect(Format.clock(ms: 0) == "00:00")
  #expect(Format.clock(ms: 200_000) == "03:20")
  #expect(Format.clock(ms: 3_599_999) == "59:59")
  #expect(Format.clock(ms: 3_600_000) == "1:00:00")
  #expect(Format.clock(ms: 3_909_999) == "1:05:09")
  #expect(Format.clock(ms: -5) == "00:00")
  #expect(Format.long(ms: 90 * 60_000) == "1h 30m")
  #expect(Format.long(ms: 45 * 60_000) == "45m")
  #expect(Format.elapsedMs(since: Date(timeIntervalSinceNow: -90)) >= 90_000)
}

@Test func parsesHexColors() {
  #expect(Format.rgb(hex: "#ff0000")?.r == 1)
  #expect(Format.rgb(hex: "00ff00")?.g == 1)
  #expect(Format.rgb(hex: "#fff") == nil)
  #expect(Format.rgb(hex: nil) == nil)
}

@Test func databasePathFollowsTrackDb() {
  #expect(DatabaseWatcher.databasePath(environment: ["TRACK_DB": "/tmp/x.db"]) == "/tmp/x.db")
  #expect(DatabaseWatcher.databasePath(environment: ["XDG_DATA_HOME": "/xdg"]) == "/xdg/track/track.db")
  #expect(DatabaseWatcher.databasePath(environment: [:]).hasSuffix("/.local/share/track/track.db"))
}

@Test func watcherFiresWhenTheDatabaseFileChanges() async throws {
  let dir = FileManager.default.temporaryDirectory.appendingPathComponent("track-watch-\(UUID().uuidString)")
  try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
  let db = dir.appendingPathComponent("t.db")
  try Data("a".utf8).write(to: db)

  let counter = Counter()
  let watcher = DatabaseWatcher(path: db.path, debounce: 0.05) { counter.increment() }
  watcher.start()
  try await Task.sleep(nanoseconds: 200_000_000)
  let handle = try FileHandle(forWritingTo: db)
  try handle.seekToEnd()
  try handle.write(contentsOf: Data("b".utf8))
  try handle.close()
  try await Task.sleep(nanoseconds: 600_000_000)
  watcher.stop()
  #expect(counter.value >= 1)
}

final class Counter: @unchecked Sendable {
  private let lock = NSLock()
  private var count = 0
  func increment() { lock.lock(); count += 1; lock.unlock() }
  var value: Int { lock.lock(); defer { lock.unlock() }; return count }
}
