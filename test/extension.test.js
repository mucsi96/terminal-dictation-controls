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
    const overlayStates = [];
    const events = {};
    const subscribe = name => callback => {
        events[name] = callback;
        return { dispose() {} };
    };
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
        window: {
            activeTerminal: {},
            onDidCloseTerminal: subscribe('closeTerminal'),
            onDidChangeActiveTerminal: subscribe('changeTerminal'),
            async showErrorMessage(message) { errors.push(message); }
        },
        workspace: {
            onDidChangeConfiguration: subscribe('configuration'),
            getConfiguration() { return { get() { return true; } }; }
        }
    };
    const sandbox = {
        require(id) {
            if (id === './overlay') {
                return { WindowsOverlay: class {
                    constructor(options) { events.visibilityChanged = options.onVisibilityChanged; }
                    configure() {}
                    show(state) { overlayStates.push(state); }
                    dispose() {}
                } };
            }
            assert.equal(id, 'vscode'); return vscode;
        },
        module: { exports: {} },
        Error
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../extension.js'), 'utf8'), sandbox);
    const context = { subscriptions: [] };
    sandbox.module.exports.activate(context);
    return { commands, errors, disposed, context, states, overlayStates, events, vscode };
}

test('toolbar commands forward to native dictation and are disposed with the extension', async () => {
    const calls = [];
    const extension = loadExtension(async id => { calls.push(id); });
    await extension.commands.get('terminalDictationControls.start')();
    await extension.commands.get('terminalDictationControls.stop')();
    await extension.commands.get('terminalDictationControls.pending')();
    assert.deepEqual(calls, ['workbench.action.terminal.startVoice', 'workbench.action.terminal.stopVoice', 'workbench.action.terminal.stopVoice']);
    assert.deepEqual(extension.errors, []);
    assert.deepEqual(extension.overlayStates, ['START', 'ACTIVE', 'HIDE', 'HIDE']);
    extension.context.subscriptions.forEach(subscription => subscription.dispose());
    assert.equal(extension.disposed.length, 4);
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
    assert.ok(!extension.overlayStates.includes('ACTIVE'));
});

test('stop during startup prevents a late overlay from reappearing', async () => {
    let finish;
    const extension = loadExtension(id => id.endsWith('startVoice')
        ? new Promise(resolve => { finish = resolve; }) : undefined);
    const pending = extension.commands.get('terminalDictationControls.start')();
    await Promise.resolve();
    await extension.commands.get('terminalDictationControls.stop')();
    finish();
    await pending;
    assert.deepEqual(extension.overlayStates, ['START', 'HIDE']);
});

test('closing or switching the owning terminal dismisses its overlay', async () => {
    const extension = loadExtension();
    await extension.commands.get('terminalDictationControls.start')();
    extension.events.closeTerminal({});
    assert.equal(extension.overlayStates.at(-1), 'ACTIVE');
    extension.events.closeTerminal(extension.vscode.window.activeTerminal);
    assert.equal(extension.overlayStates.at(-1), 'HIDE');
    await extension.commands.get('terminalDictationControls.start')();
    extension.events.changeTerminal({});
    assert.equal(extension.overlayStates.at(-1), 'HIDE');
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
    const stop = manifest.contributes.commands.find(command => command.command === 'terminalDictationControls.stop');
    assert.equal(stop.enablement, 'terminalDictationInProgress');
    assert.ok(fs.existsSync(path.join(__dirname, '..', stop.icon.light)));
});

test('Escape only hides the overlay without stopping dictation or changing startup state', async () => {
    let finish;
    let entered;
    const nativeStarted = new Promise(resolve => { entered = resolve; });
    const calls = [];
    const extension = loadExtension(id => {
        calls.push(id);
        entered();
        return new Promise(resolve => { finish = resolve; });
    });
    const pending = extension.commands.get('terminalDictationControls.start')();
    await nativeStarted;
    await extension.commands.get('terminalDictationControls.dismissOverlay')();
    assert.deepEqual(calls, ['workbench.action.terminal.startVoice']);
    assert.equal(extension.states.terminalDictationControlsStarting, true);
    assert.equal(extension.overlayStates.at(-1), 'HIDE');
    finish();
    await pending;
});

test('overlay visibility is exposed to VS Code keybinding contexts', async () => {
    const extension = loadExtension();
    await extension.events.visibilityChanged(true);
    assert.equal(extension.states.terminalDictationControlsOverlayVisible, true);
    await extension.events.visibilityChanged(false);
    assert.equal(extension.states.terminalDictationControlsOverlayVisible, false);
});

test('Enter and Escape override terminal keys only for a visible overlay with terminal focus', () => {
    const bindings = manifest.contributes.keybindings;
    assert.deepEqual(bindings.map(binding => [binding.key, binding.command, binding.args.commands]), [
        ['enter', 'runCommands', ['terminalDictationControls.stop']],
        ['escape', 'runCommands', ['terminalDictationControls.dismissOverlay']]
    ]);
    for (const focus of [false, true]) {
        for (const visible of [false, true]) {
            for (const active of [false, true]) {
                for (const starting of [false, true]) {
                    const state = {
                        terminalFocus: focus,
                        terminalDictationControlsOverlayVisible: visible,
                        terminalDictationInProgress: active,
                        terminalDictationControlsStarting: starting
                    };
                    assert.equal(vm.runInNewContext(bindings[0].when, state), focus && visible && active && !starting);
                    assert.equal(vm.runInNewContext(bindings[1].when, state), focus && visible);
                }
            }
        }
    }
});
