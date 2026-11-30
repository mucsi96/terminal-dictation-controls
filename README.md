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
| Preparing / finishing | Loading indicator | Wait; click to request stop |
| Recording, model ready | Red stop square | Stop and insert the transcript |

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

Existing native dictation shortcuts and Command Palette actions update the
indicator too. The status bar can stay hidden. In Remote - SSH, WSL, and Dev
Container windows, the extension runs on the **local desktop UI host**.

## Optional keyboard shortcut

No keys are assigned automatically. To use **Ctrl+Alt+D** for start/stop,
merge these entries into **Preferences: Open Keyboard Shortcuts (JSON)**:

```json
[
  {
    "key": "ctrl+alt+d",
    "command": "workbench.action.terminal.startVoice",
    "when": "terminalFocus && !terminalDictationInProgress"
  },
  {
    "key": "ctrl+alt+d",
    "command": "workbench.action.terminal.stopVoice",
    "when": "terminalDictationInProgress"
  }
]
```

If the shortcut reaches the terminal application instead of VS Code, merge these
entries into **User Settings (JSON)**, preserving existing entries:

```json
{
  "terminal.integrated.commandsToSkipShell": [
    "workbench.action.terminal.startVoice",
    "workbench.action.terminal.stopVoice"
  ]
}
```

Keep `terminal.integrated.sendKeybindingsToShell` at its default `false`.
You can choose another key combination without changing the toolbar behavior.

## State, privacy, and limitations

- Buttons use VS Code's native terminal-session, recording, and model-preparation
  context keys. There is no timer or separate recording flag to get out of sync.
- Built-in dictation shows a loading indicator during microphone/backend startup,
  model preparation, and final transcription. The red stop button appears only
  when VS Code reports recording and model preparation has finished. It is not
  an audio-level meter or proof that the selected microphone hears you.
- The legacy Speech extension uses its native session-started signal; its
  preparation details are not exposed by these built-in-engine context keys.
- This extension makes no network requests, captures no audio, and sends no
  telemetry. VS Code's chosen dictation engine has its own processing settings.
- No runtime dependencies, workspace edits, or changes to your keyboard settings.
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
   after red stop appears and confirm the first words are retained. Check loading
   during final transcription, and repeat with the legacy Speech provider.

Publishing setup is documented in [PUBLISHING.md](PUBLISHING.md).

## Support and license

[Report a bug or request a feature](https://github.com/mucsi96/terminal-dictation-controls/issues).
Include your VS Code version, operating system, local/remote setup, and how you
started dictation.

[MIT](LICENSE).
