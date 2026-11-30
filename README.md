# Terminal Dictation Controls

<img src="media/icon.png" alt="Terminal Dictation Controls logo" width="128" height="128">

**See when terminal dictation is active—even inside a full-screen terminal app.**

Adds a microphone button and a distinct red stop button to VS Code's Terminal
toolbar and terminal editor tabs. Useful when dictating prompts into OpenCode,
Claude Code, or other terminal applications where the inline microphone can be
hidden by the terminal's alternate screen.

| State | Toolbar control | Click to |
| --- | --- | --- |
| Inactive | Microphone | Start terminal dictation |
| Starting / preparing | Loading indicator | Wait; click to request stop once a session exists |
| Session started | Red stop square | Stop and insert the transcript |

## Requirements

- VS Code desktop **1.132 or newer**.
- Working VS Code terminal dictation: first try **Voice: Start Dictation in
  Terminal** in the Command Palette and complete any model download or microphone
  permission prompts.

This extension adds controls to VS Code's existing dictation. It does not include
a speech-recognition engine or require its own API key. See
[VS Code's voice documentation](https://code.visualstudio.com/docs/configure/accessibility/voice)
for engine availability and setup.

## Install and use

Search for **Terminal Dictation Controls** by **mucsi96** in Extensions, or install
the `.vsix` from [GitHub Releases](https://github.com/mucsi96/terminal-dictation-controls/releases)
using **Extensions → … → Install from VSIX…**.

1. Open the Terminal panel or a terminal editor tab.
2. Click the microphone. **Wait while the loading indicator is visible.**
3. Start speaking when the toolbar changes to a **red stop square**.
4. Click stop to insert the transcript. Review it before pressing Enter.

Use this extension's start action for startup tracking. Native dictation actions
still update session/model-preparation indicators, but bypass startup tracking;
wait for VS Code's recording-started sound before speaking in that case.
The status bar can stay hidden. In Remote - SSH, WSL, and Dev
Container windows, the extension runs on the **local desktop UI host**.

## Optional keyboard shortcut

Ctrl+Alt+D is not assigned automatically. To use it to start dictation,
merge this entry into **Preferences: Open Keyboard Shortcuts (JSON)**:

```json
[
  {
    "key": "ctrl+alt+d",
    "command": "terminalDictationControls.start",
    "when": "terminalFocus && !terminalDictationInProgress && !terminalDictationControlsStarting"
  }
]
```

If the shortcut reaches the terminal application instead of VS Code, merge these
entries into **User Settings (JSON)**, preserving existing entries:

```json
{
  "terminal.integrated.commandsToSkipShell": [
    "terminalDictationControls.start"
  ]
}
```

Keep `terminal.integrated.sendKeybindingsToShell` at its default `false`.
You can choose another key combination without changing the toolbar behavior.
Remove any older Ctrl+Alt+D binding for `terminalDictationControls.stop`.
On Windows, **Enter** stops and inserts text when the overlay is visible, startup
is complete, and the terminal has focus. Otherwise, use the toolbar stop button.

## Recording sounds

VS Code provides the start and stop beeps; they are not played by this extension.
To enable both, merge these settings into **Preferences: Open User Settings (JSON)**
on your local desktop client, including when using Remote - SSH or WSL:

```json
{
  "accessibility.signals.voiceRecordingStarted": {
    "sound": "on"
  },
  "accessibility.signals.voiceRecordingStopped": {
    "sound": "on"
  }
}
```

For built-in dictation, wait for the start beep before speaking. The stop beep
means recording has stopped; final transcription may still be finishing. If the
sounds remain inaudible, check VS Code's volume in the system mixer and the
selected audio output device.

## Windows desktop overlay

On Windows, starting dictation through this extension also shows a compact,
monochrome status strip at the bottom center of the foreground window's monitor,
above the taskbar. It slides/fades up without taking keyboard focus and shows:

- A thin monochrome spinner while the start command is pending.
  The timer is hidden during preparation and appears counting from `00:00` when
  the overlay switches to its active animation.
- A restrained decorative animation and monospaced timer
  after the start command returns. **Speak after VS Code's start tone**: the
  helper cannot observe model-preparation context keys, and this animation is
  not a live microphone meter or proof that capture is ready.

The compact overlay is display-only, with a near-black background, fine border,
and only the animation and timer—no labels or clickable buttons. Use the terminal toolbar or the
documented Ctrl+Alt+D shortcut to start, then Enter to stop. To hide just the overlay, run
**Voice: Hide Dictation Overlay (Keep Recording)** from the Command Palette.

While the overlay is visible, startup has completed, and the terminal has focus,
**Enter** stops dictation and inserts the transcript. VS Code consumes that key
via its built-in `runCommands` handler; the extension does not forward a newline
to the terminal. **Escape is not overridden** and retains VS Code's native behavior.

Enter does **not** submit an OpenCode prompt. Wait for the final transcript to
appear, then press Enter again to submit it. VS Code's stop command returns before
final transcription completes, so the extension does not inject a second Enter.
Once the overlay is hidden, this binding no longer applies and normal terminal
key behavior resumes. Enter remains unchanged during startup. Keep
`terminal.integrated.sendKeybindingsToShell` set to `false`. This binding uses
VS Code's built-in `runCommands`, which normally bypasses the shell; if you have
explicitly excluded `runCommands` from `commandsToSkipShell`, remove that exclusion.
You can change or remove the binding in **Keyboard Shortcuts**.

The toolbar, documented Ctrl+Alt+D shortcut, and extension Command Palette
actions drive the overlay. Stopping through them dismisses it immediately,
while VS Code may still be finalizing text. Closing/switching the owning terminal
also dismisses it. This first version cannot reliably detect native start/stop
actions, silence-triggered stops, or engine errors handled internally by VS Code;
use the **Hide Dictation Overlay** command to dismiss a stale overlay. The toolbar remains the native session
indicator. The overlay follows Windows' client-area animation preference.

To disable it, set **Terminal Dictation Controls: Overlay Enabled** to off:

```json
{
  "terminalDictationControls.overlay.enabled": false
}
```

The UI is a separate, non-activating Windows Forms window. The extension starts
Windows PowerShell in the background and compiles the included C# source in
memory using Windows' .NET Framework; no additional download or SDK is needed.
The hidden helper is warmed up when the extension activates and reused across
sessions. It receives only UI state messages, captures no audio, and exits when
the extension disconnects. It runs locally in Remote - SSH/WSL windows. macOS
and Linux retain the toolbar controls without an overlay.

If the helper cannot launch (for example, Windows policy blocks it), dictation
and toolbar controls still work. Details appear in the **Terminal Dictation
Controls** Output channel.

## State, privacy, and limitations

- Buttons use VS Code's native terminal-session and model-preparation keys,
  plus a temporary flag while this extension's start command is awaiting native
  startup. No fixed delay is used. The chat-only recording key is not used.
- For built-in dictation started through this extension, the red stop button
  appears after startup completes and model preparation finishes. These are the
  conditions behind VS Code's recording-started accessibility sound; the extension
  does not play or listen for sounds. This is not an audio-level meter.
- VS Code's stop command returns before final transcription finishes. The red
  stop button can remain until the terminal session ends, after the stopped sound.
  Exact alignment for native shortcuts and finalization needs a terminal-specific
  readiness/state API from VS Code.
- The legacy Speech extension uses its native session-started signal; its
  preparation details are not exposed by these built-in-engine context keys.
- This extension makes no network requests, captures no audio, and sends no
  telemetry. VS Code's chosen dictation engine has its own processing settings.
- No npm runtime dependencies, workspace edits, or changes to your keyboard
  settings. The optional Windows overlay uses Windows PowerShell and .NET Framework.
- A narrow toolbar can move actions into its **…** menu; widen it if needed.
- Supported on desktop VS Code; browser-only VS Code is not supported.
- The native dictation context and commands are implementation details of VS
  Code and may change. Report compatibility problems with your VS Code version.

VS Code also offers built-in Start/Stop Dictation toolbar actions, hidden by
default. This extension makes the controls visible by default and adds an
explicit red stop icon for a more noticeable active state.

## Development

Requires Node.js 22 or newer.

```bash
npm ci
npm test
npm run package
```

To run a development window:

```bash
code --extensionDevelopmentPath="$PWD"
```

Manual checks before release:

1. Test start/stop by toolbar, native Command Palette commands, and shortcut.
2. Confirm the indicator updates in both the Terminal panel and terminal editor.
3. Confirm the red stop button stays outside a full-screen terminal application.
4. Test in a Remote - SSH window with local microphone access.
5. Check automatic stop, microphone failure, and terminal closure.
6. Check cold and warm starts: loading should precede red stop; speak immediately
   after red stop appears and confirm the first words are retained. Check cleanup
   after final transcription, and repeat with the legacy Speech provider.
7. On Windows, check overlay slide-in/out, startup/active states, Enter stopping
   without submitting terminal input, focus staying in the terminal, mixed-DPI
   monitors, and reduced motion. Check dismissing through the Command Palette.
   Check stop/dismiss during startup, terminal closure/switching, disabling the
   setting, and reloading the extension host without leaving an orphan window.

Windows CI compiles the native source and exercises its show/hide/EOF lifecycle.
To run those checks locally on Windows:

```powershell
./native/overlay.ps1 -CheckOnly
node --test test/windows-overlay.test.js
```

Publishing setup is documented in [PUBLISHING.md](PUBLISHING.md).

## Support and license

[Report a bug or request a feature](https://github.com/mucsi96/terminal-dictation-controls/issues).
Include your VS Code version, operating system, local/remote setup, and how you
started dictation.

[MIT](LICENSE).
