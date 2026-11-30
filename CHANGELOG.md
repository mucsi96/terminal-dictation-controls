# Changelog

## Unreleased

- Fix the stuck pending icon on VS Code 1.148, whose chat recording context no
  longer reports terminal recording. Track native start-command completion and
  model preparation instead; use extension commands for startup-aware shortcuts.
- Document VS Code's recording sounds and native shortcut/finalization limits.

## 0.1.3

- Show a pending indicator while built-in dictation prepares or finishes, and
  show the red stop button only once recording is active and the model is ready.

## 0.1.2

- Add a 128×128 PNG logo for the Marketplace listing and an editable SVG source.

## 0.1.1

- Prepare the extension for standalone public distribution.
- Add public documentation, automated command tests, and release workflows.
- Remove the hard-coded shortcut from command titles; keyboard bindings remain
  optional and customizable.

## 0.1.0

- Initial local version with state-aware terminal microphone and red stop buttons.
- Support terminal panels, terminal editor tabs, and local UI hosting in remote windows.
