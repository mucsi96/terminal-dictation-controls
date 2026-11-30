'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const test = require('node:test');
const { WindowsOverlay } = require('../overlay');

function harness(platform = 'win32') {
    const children = [];
    const logs = [];
    const visibility = [];
    let enabled = true;
    let stops = 0;
    const overlay = new WindowsOverlay({
        directory: '/extension', platform,
        enabled: () => enabled,
        onStop: () => { stops++; },
        onVisibilityChanged: visible => { visibility.push(visible); },
        log: message => logs.push(message),
        launch(executable, args, options) {
            const child = new EventEmitter();
            child.stdin = new PassThrough();
            child.stdout = new PassThrough();
            child.stderr = new PassThrough();
            child.messages = '';
            child.stdin.on('data', data => { child.messages += data; });
            child.kill = () => child.emit('close', 0);
            child.executable = executable;
            child.args = args;
            child.options = options;
            children.push(child);
            return child;
        }
    });
    return { overlay, children, logs, visibility, disable() { enabled = false; }, get stops() { return stops; } };
}

test('non-Windows and disabled configurations never launch a helper', () => {
    const linux = harness('linux');
    linux.overlay.configure();
    linux.overlay.show('START');
    assert.equal(linux.children.length, 0);
    const disabled = harness();
    disabled.disable();
    disabled.overlay.configure();
    disabled.overlay.show('START');
    assert.equal(disabled.children.length, 0);
});

test('prewarmed helper receives only latest state and never flashes a stopped session', () => {
    const h = harness();
    h.overlay.configure();
    h.overlay.show('START');
    h.overlay.show('HIDE');
    h.overlay.show('ACTIVE');
    const child = h.children[0];
    assert.equal(child.options.windowsHide, true);
    assert.ok(child.args.includes('-STA'));
    child.stdout.write('READY\n');
    assert.equal(child.messages, 'HIDE\n');
    h.overlay.dispose();
    assert.equal(child.messages, 'HIDE\nCLOSE\n');
    child.emit('close', 0);
});

test('stop button forwards once and dismiss during startup prevents resurrection', async () => {
    const h = harness();
    h.overlay.show('START');
    const child = h.children[0];
    child.stdout.write('READY\n');
    child.stdout.write('DISMISS\n');
    h.overlay.show('ACTIVE');
    assert.equal(child.messages, 'START\n');
    h.overlay.show('START');
    h.overlay.show('ACTIVE');
    child.stdout.write('STOP\nSTOP\n');
    await Promise.resolve();
    assert.equal(h.stops, 1);
    assert.ok(child.messages.endsWith('HIDE\n'));
    h.overlay.dispose();
    child.emit('close', 0);
});

test('helper failures are logged, do not throw, and allow a later retry', () => {
    const h = harness();
    h.overlay.show('START');
    h.children[0].emit('error', new Error('launch denied'));
    assert.match(h.logs[0], /launch denied/);
    h.children[0].emit('close', 1);
    h.overlay.show('START');
    assert.equal(h.children.length, 2);
    h.children[1].stdout.write('READY\n');
    h.children[1].stdin.emit('error', new Error('broken pipe'));
    assert.match(h.logs[1], /broken pipe/);
    h.children[1].emit('close', 1);
    h.overlay.dispose();
});

test('disabling closes helper and ignores events from that retired process', async () => {
    const h = harness();
    h.overlay.show('START');
    const child = h.children[0];
    child.stdout.write('READY\n');
    child.stdout.write('STATE START\n');
    h.disable();
    h.overlay.configure();
    child.stdout.write('STOP\n');
    await Promise.resolve();
    assert.equal(h.stops, 0);
    assert.deepEqual(h.visibility, [true, false]);
    assert.ok(child.messages.endsWith('CLOSE\n'));
    child.emit('close', 0);
    h.overlay.dispose();
});

test('shortcut visibility waits for native display and clears on dismiss, hide, or crash', () => {
    const h = harness();
    h.overlay.show('START');
    const child = h.children[0];
    child.stdout.write('READY\n');
    assert.deepEqual(h.visibility, []);
    child.stdout.write('STATE START\nSTATE ACTIVE\n');
    assert.deepEqual(h.visibility, [true]);
    child.stdout.write('DISMISS\n');
    assert.deepEqual(h.visibility, [true, false]);
    child.stdout.write('STATE ACTIVE\n');
    assert.deepEqual(h.visibility, [true, false]);
    h.overlay.show('START');
    child.stdout.write('STATE START\n');
    h.overlay.show('HIDE');
    assert.deepEqual(h.visibility, [true, false, true, false]);
    h.overlay.show('START');
    child.stdout.write('STATE START\n');
    child.emit('close', 1);
    assert.deepEqual(h.visibility, [true, false, true, false, true, false]);
    h.overlay.dispose();
});
