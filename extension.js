'use strict';

const vscode = require('vscode');
const { WindowsOverlay } = require('./overlay');

function activate(context) {
    let starting = false;
    let generation = 0;
    let owner;
    let output;
    const overlay = new WindowsOverlay({
        directory: context.extensionPath,
        enabled: () => vscode.workspace.getConfiguration('terminalDictationControls').get('overlay.enabled', true),
        onStop: () => vscode.commands.executeCommand('terminalDictationControls.stop'),
        onVisibilityChanged: visible => vscode.commands.executeCommand('setContext', 'terminalDictationControlsOverlayVisible', visible),
        log: message => {
            if (!output) {
                output = vscode.window.createOutputChannel('Terminal Dictation Controls');
                context.subscriptions.push(output);
            }
            output.appendLine(message);
        }
    });
    const hideOverlay = () => {
        generation++;
        owner = undefined;
        overlay.show('HIDE');
    };
    context.subscriptions.push(overlay,
        vscode.workspace.onDidChangeConfiguration(event => {
            if (event.affectsConfiguration('terminalDictationControls.overlay.enabled')) {
                hideOverlay();
                overlay.configure();
            }
        }),
        vscode.window.onDidCloseTerminal(terminal => {
            if (terminal === owner) { hideOverlay(); }
        }),
        vscode.window.onDidChangeActiveTerminal(terminal => {
            if (owner && terminal !== owner) { hideOverlay(); }
        })
    );
    // Prewarm the hidden helper so C# compilation does not delay the first pill.
    overlay.configure();
    context.subscriptions.push(vscode.commands.registerCommand('terminalDictationControls.dismissOverlay', () => {
        // Dismiss only the UI; keep native dictation and its startup tracking intact.
        overlay.show('HIDE');
    }));
    for (const [command, target] of [
        ['terminalDictationControls.start', 'workbench.action.terminal.startVoice'],
        ['terminalDictationControls.stop', 'workbench.action.terminal.stopVoice'],
        ['terminalDictationControls.pending', 'workbench.action.terminal.stopVoice']
    ]) {
        context.subscriptions.push(vscode.commands.registerCommand(command, async () => {
            const isStart = command === 'terminalDictationControls.start';
            // A second native start toggles the session off. Ignore repeated
            // starts while acquisition is still pending instead.
            if (isStart && starting) {
                return;
            }
            if (isStart) {
                starting = true;
                owner = vscode.window.activeTerminal;
                generation++;
                overlay.show('START');
            } else {
                hideOverlay();
            }
            const currentGeneration = generation;
            try {
                if (isStart) {
                    await vscode.commands.executeCommand('setContext', 'terminalDictationControlsStarting', true);
                }
                await vscode.commands.executeCommand(target);
                if (isStart && currentGeneration === generation) {
                    overlay.show('ACTIVE');
                }
            } catch (error) {
                if (currentGeneration === generation) { hideOverlay(); }
                const message = error instanceof Error ? error.message : String(error);
                await vscode.window.showErrorMessage(`Terminal dictation: ${message}`);
            } finally {
                if (isStart) {
                    starting = false;
                    await vscode.commands.executeCommand('setContext', 'terminalDictationControlsStarting', false);
                }
            }
        }));
    }
}

module.exports = { activate };
