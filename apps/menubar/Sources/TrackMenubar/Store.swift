import Foundation
import Observation
import TrackKit

/// App state. Every change goes through the `track` CLI; the store never computes durations except to tick the display.
@MainActor
@Observable
final class Store {
  private(set) var snapshot = StatusSnapshot(running: nil, todayMs: 0)
  private(set) var projects: [ProjectInfo] = []
  private(set) var busy = false
  private(set) var binaryMissing = false
  /// Sync, as of the last status: a revoked login, changes waiting, or all good.
  var syncState: SyncState { snapshot.syncState }
  /// The CLI profile in use, when it isn't the default.
  var profile: String? { snapshot.profile }
  /// The question after a long break, until it is answered or the timer it is about ends.
  var idlePrompt: IdlePrompt? {
    guard let prompt = pendingIdle, prompt.timerStartedAt == snapshot.running?.startedAt else { return nil }
    return prompt
  }
  private var pendingIdle: IdlePrompt?
  /// A failure from the CLI or a note such as "too short, discarded"; cleared by the next successful action.
  private(set) var message: Message?

  struct Message: Equatable {
    let text: String
    let isError: Bool
  }

  /// Called after every change the menu bar item has to show (status, errors).
  @ObservationIgnored var onUpdate: (() -> Void)?
  private var client: TrackClient?
  private var watcher: DatabaseWatcher?
  private var fallback: Timer?
  private var started = false
  /// Which profile the watcher was set up for (`.some(nil)` = the default one); nil until the first status.
  private var watchedProfile: String??

  func start() {
    guard !started else { return }
    started = true
    let watcher = DatabaseWatcher { [weak self] in Task { @MainActor in await self?.refresh() } }
    watcher.start()
    self.watcher = watcher
    // Fallback in case a file event is missed (e.g. the db directory was replaced).
    fallback = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { [weak self] _ in
      Task { @MainActor in await self?.refresh() }
    }
    Task { await refresh() }
  }

  /// Status plus the project list, unless an action is running (it refreshes when done).
  func refresh() async {
    guard !busy, let client = locate() else { return onUpdate?() ?? () }
    defer { onUpdate?() }
    do {
      snapshot = try await client.status()
      if watchedProfile != .some(snapshot.profile) { await follow(snapshot.profile, with: client) }
      projects = try await client.projects().filter { !$0.archived }
      if message?.isError == true { message = nil }
    } catch {
      message = Message(text: error.localizedDescription, isError: true)
    }
  }

  /// Watches the database of the profile the CLI now uses (it changes with `track profile use`).
  private func follow(_ profile: String?, with client: TrackClient) async {
    watchedProfile = .some(profile)
    let path = (try? await client.profile())?.db ?? DatabaseWatcher.databasePath()
    watcher?.stop()
    let next = DatabaseWatcher(path: path) { [weak self] in Task { @MainActor in await self?.refresh() } }
    next.start()
    watcher = next
  }

  func startTimer(project: String, description: String) async {
    let switching = snapshot.running != nil
    await act { client in
      switching
        ? try await client.switchTo(project: project, description: description)
        : try await client.start(project: project, description: description)
    }
  }

  func askAboutIdle(_ prompt: IdlePrompt) { pendingIdle = prompt; onUpdate?() }

  func keepIdleTime() { pendingIdle = nil; onUpdate?() }

  /// Ends the timer where the break began.
  func stopAtIdleStart(_ prompt: IdlePrompt) async {
    pendingIdle = nil
    await act { client in try await client.stop(at: Self.iso(prompt.awaySince)) }
  }

  /// Cuts the break out: the timer ends where it began and the same project starts again now.
  func discardIdleTime(_ prompt: IdlePrompt) async {
    guard let running = snapshot.running else { return }
    pendingIdle = nil
    await act { client in
      _ = try await client.stop(at: Self.iso(prompt.awaySince))
      return try await client.start(project: running.key, description: running.description)
    }
    if message == nil { message = Message(text: "Removed \(Format.long(ms: Int(prompt.duration * 1000))) of idle time.", isError: false) }
  }

  /// The CLI reads an ISO time exactly, unlike "HH:mm", which means a time on the day the timer started.
  private static func iso(_ date: Date) -> String {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return formatter.string(from: date)
  }

  /// `at` is what the person typed ("17:30", empty = now); the CLI validates it.
  func stopTimer(at: String = "") async {
    await act { client in try await client.stop(at: at) }
  }

  private func act(_ work: (TrackClient) async throws -> ActionResult) async {
    guard !busy, let client = locate() else { return onUpdate?() ?? () }
    busy = true
    defer {
      busy = false
      onUpdate?()
    }
    do {
      let result = try await work(client)
      let fresh = result.snapshot
      snapshot = StatusSnapshot(running: fresh.running, todayMs: fresh.todayMs, sync: fresh.sync, profile: snapshot.profile)
      message = result.stopped.flatMap { stopped in
        stopped.discarded ? Message(text: "\(stopped.key) was too short to keep, discarded.", isError: false) : nil
      }
      projects = (try? await client.projects().filter { !$0.archived }) ?? projects
    } catch {
      message = Message(text: error.localizedDescription, isError: true)
    }
  }

  private func locate() -> TrackClient? {
    if let client { return client }
    guard let url = TrackClient.locate() else {
      binaryMissing = true
      return nil
    }
    binaryMissing = false
    client = TrackClient(binary: url)
    return client
  }
}
