// swift-tools-version: 6.0
import PackageDescription

// The menubar app talks to track only through the `track` CLI (`--json`); it has no schema, no rules and no db access.
let package = Package(
  name: "TrackMenubar",
  platforms: [.macOS(.v14)],
  targets: [
    // Models, CLI client, formatting and the db watcher. No UI, so it is unit-testable.
    .target(name: "TrackKit", swiftSettings: [.swiftLanguageMode(.v5)]),
    .executableTarget(
      name: "TrackMenubar",
      dependencies: ["TrackKit"],
      swiftSettings: [.swiftLanguageMode(.v5)]
    ),
    .testTarget(name: "TrackKitTests", dependencies: ["TrackKit"]),
  ]
)
