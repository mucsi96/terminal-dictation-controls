'use strict';

const vscode = require('vscode');

function activate(context) {
    let starting = false;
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
            }
            try {
                if (isStart) {
                    await vscode.commands.executeCommand('setContext', 'terminalDictationControlsStarting', true);
                }
                await vscode.commands.executeCommand(target);
            } catch (error) {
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
