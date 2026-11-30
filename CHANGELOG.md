# Changelog

## 0.2.1

- Match the extension icon to the minimal overlay: a near-black background,
  fine outline, and monochrome waveform.

## 0.2.0

- Add terminal-scoped Enter to stop/insert while the overlay is visible, without
  forwarding Enter to the terminal. Leave Escape's native behavior unchanged.
- Simplify the overlay into a compact, monochrome, display-only status strip;
  show only the animation and timer, and offer a Command Palette action to hide it.
- Add an optional Windows native overlay for extension-driven dictation, with
  slide/fade transitions, startup spinner, decorative session animation, timer,
  and non-activating window behavior.
- Keep recording in VS Code; the Windows helper only renders UI. Document native
  command/automatic-stop limitations and add helper lifecycle checks.

## 0.1.4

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
