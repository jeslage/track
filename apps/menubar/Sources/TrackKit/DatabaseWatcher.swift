import Foundation

/// Calls `onChange` (debounced) when the track database is written by any process, e.g. the CLI.
///
/// The db runs in WAL mode: a commit appends to `<db>-wal`, and a checkpoint rewrites the main file; the `-wal`
/// file is also created and deleted as connections come and go. So the watcher keeps vnode sources on the db,
/// its `-wal` and the directory, and re-arms them after every event (a deleted file leaves a stale descriptor).
public final class DatabaseWatcher: @unchecked Sendable {
  public static func databasePath(environment: [String: String] = ProcessInfo.processInfo.environment) -> String {
    if let path = environment["TRACK_DB"], !path.isEmpty { return path }
    let data = environment["XDG_DATA_HOME"].flatMap { $0.isEmpty ? nil : $0 } ?? NSHomeDirectory() + "/.local/share"
    return data + "/track/track.db"
  }

  private let path: String
  private let debounce: TimeInterval
  private let onChange: @Sendable () -> Void
  private let queue = DispatchQueue(label: "track.db-watcher")
  private var sources: [DispatchSourceFileSystemObject] = []
  private var pending: DispatchWorkItem?
  private var stopped = false

  public init(path: String = DatabaseWatcher.databasePath(), debounce: TimeInterval = 0.3, onChange: @escaping @Sendable () -> Void) {
    self.path = path
    self.debounce = debounce
    self.onChange = onChange
  }

  public func start() {
    queue.async { [self] in
      stopped = false
      arm()
    }
  }

  public func stop() {
    queue.async { [self] in
      stopped = true
      pending?.cancel()
      disarm()
    }
  }

  private func arm() {
    disarm()
    let directory = (path as NSString).deletingLastPathComponent
    for target in [path, path + "-wal", directory] {
      let fd = open(target, O_EVTONLY)
      if fd < 0 { continue }
      let source = DispatchSource.makeFileSystemObjectSource(
        fileDescriptor: fd, eventMask: [.write, .extend, .delete, .rename, .attrib], queue: queue)
      source.setEventHandler { [weak self] in self?.fired() }
      source.setCancelHandler { close(fd) }
      source.resume()
      sources.append(source)
    }
  }

  private func disarm() {
    sources.forEach { $0.cancel() }
    sources.removeAll()
  }

  private func fired() {
    guard !stopped else { return }
    pending?.cancel()
    let work = DispatchWorkItem { [weak self] in
      guard let self, !self.stopped else { return }
      self.arm()  // files may have been replaced or created since the sources were opened
      self.onChange()
    }
    pending = work
    queue.asyncAfter(deadline: .now() + debounce, execute: work)
  }
}
