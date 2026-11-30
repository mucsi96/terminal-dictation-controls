'use strict';

const vscode = require('vscode');

function activate(context) {
    for (const [command, target] of [
        ['terminalDictationControls.start', 'workbench.action.terminal.startVoice'],
        ['terminalDictationControls.stop', 'workbench.action.terminal.stopVoice'],
        ['terminalDictationControls.pending', 'workbench.action.terminal.stopVoice']
    ]) {
        context.subscriptions.push(vscode.commands.registerCommand(command, async () => {
            try {
                await vscode.commands.executeCommand(target);
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                await vscode.window.showErrorMessage(`Terminal dictation: ${message}`);
            }
        }));
    }
}

module.exports = { activate };
