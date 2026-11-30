'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const manifest = require('../package.json');

function loadExtension(executeCommand = async () => {}) {
    const commands = new Map();
    const errors = [];
    const disposed = [];
    const states = {};
    const vscode = {
        commands: {
            registerCommand(id, callback) {
                commands.set(id, callback);
                return { dispose() { disposed.push(id); } };
            },
            async executeCommand(id, ...args) {
                if (id === 'setContext') {
                    states[args[0]] = args[1];
                    return;
                }
                return executeCommand(id, ...args);
            }
        },
        window: { async showErrorMessage(message) { errors.push(message); } }
    };
    const sandbox = {
        require(id) { assert.equal(id, 'vscode'); return vscode; },
        module: { exports: {} },
        Error
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../extension.js'), 'utf8'), sandbox);
    const context = { subscriptions: [] };
    sandbox.module.exports.activate(context);
    return { commands, errors, disposed, context, states };
}

test('toolbar commands forward to native dictation and are disposed with the extension', async () => {
    const calls = [];
    const extension = loadExtension(async id => { calls.push(id); });
    await extension.commands.get('terminalDictationControls.start')();
    await extension.commands.get('terminalDictationControls.stop')();
    await extension.commands.get('terminalDictationControls.pending')();
    assert.deepEqual(calls, ['workbench.action.terminal.startVoice', 'workbench.action.terminal.stopVoice', 'workbench.action.terminal.stopVoice']);
    assert.deepEqual(extension.errors, []);
    extension.context.subscriptions.forEach(subscription => subscription.dispose());
    assert.equal(extension.disposed.length, 3);
});

test('native command failures reach the user without leaving a custom recording state', async () => {
    const extension = loadExtension(async () => { throw new Error('Microphone unavailable'); });
    await extension.commands.get('terminalDictationControls.start')();
    await extension.commands.get('terminalDictationControls.stop')();
    assert.deepEqual(extension.errors, [
        'Terminal dictation: Microphone unavailable',
        'Terminal dictation: Microphone unavailable'
    ]);
    assert.equal(extension.states.terminalDictationControlsStarting, false);
});

test('startup stays pending until native acquisition completes and duplicate starts are ignored', async () => {
    let finish;
    let calls = 0;
    const extension = loadExtension(() => {
        calls++;
        return new Promise(resolve => { finish = resolve; });
    });
    const start = extension.commands.get('terminalDictationControls.start');
    const pending = start();
    await Promise.resolve();
    assert.equal(extension.states.terminalDictationControlsStarting, true);
    await start();
    assert.equal(calls, 1);
    finish();
    await pending;
    assert.equal(extension.states.terminalDictationControlsStarting, false);
});

test('both terminal surfaces have mutually exclusive native-state controls', () => {
    const extension = loadExtension();
    assert.deepEqual(manifest.extensionKind, ['ui']);
    for (const [surface, prefix] of [
        ['view/title', 'view == terminal'],
        ['editor/title', 'resourceScheme == vscode-terminal']
    ]) {
        const entries = manifest.contributes.menus[surface];
        // Exercise every combination, including stale global engine state when
        // another surface is dictating. Exactly one terminal control must show.
        for (const active of [false, true]) {
            for (const configured of [false, true]) {
                for (const starting of [false, true]) {
                    for (const preparing of [false, true]) {
                        const state = {
                            terminalDictationInProgress: active,
                            chatSpeechToTextConfigured: configured,
                            // Since VS Code 1.148 this stays false for terminals.
                            chatSpeechToTextRecording: false,
                            terminalDictationControlsStarting: starting,
                            chatSpeechToTextPreparing: preparing
                        };
                        const visible = entries.filter(entry => {
                            assert.ok(entry.when.startsWith(`${prefix} && `));
                            return vm.runInNewContext(entry.when.slice(prefix.length + 4), state);
                        }).map(entry => entry.command);
                        const expected = starting ? 'pending' : !active ? 'start'
                            : configured && preparing ? 'pending' : 'stop';
                        assert.deepEqual(visible, [`terminalDictationControls.${expected}`], JSON.stringify(state));
                    }
                }
            }
        }
        assert.ok(entries.every(entry => extension.commands.has(entry.command)));
    }
    assert.equal(manifest.contributes.commands[1].enablement, 'terminalDictationInProgress');
    assert.ok(fs.existsSync(path.join(__dirname, '..', manifest.contributes.commands[1].icon.light)));
});
