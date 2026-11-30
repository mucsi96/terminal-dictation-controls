'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { createInterface } = require('node:readline');
const test = require('node:test');

test('Windows helper shows, changes state, animates out, and closes on EOF', {
    skip: process.platform !== 'win32', timeout: 30000
}, async () => {
    const child = spawn('powershell.exe', [
        '-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass',
        '-File', path.join(__dirname, '..', 'native', 'overlay.ps1')
    ], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let errors = '';
    let pending;
    const lines = createInterface({ input: child.stdout });
    child.stderr.on('data', data => { errors += data; });
    lines.on('line', line => {
        if (pending && line === pending.expected) {
            const resolve = pending.resolve;
            pending = undefined;
            resolve();
        }
    });
    const closed = new Promise((resolve, reject) => {
        child.on('error', reject);
        child.on('close', code => {
            if (pending) pending.reject(new Error(`Helper closed before ${pending.expected}: ${errors}`));
            resolve(code);
        });
    });
    const wait = expected => new Promise((resolve, reject) => { pending = { expected, resolve, reject }; });
    const send = async (command, expected) => {
        const response = wait(expected);
        child.stdin.write(`${command}\n`);
        await response;
    };
    const timeout = setTimeout(() => child.kill(), 25000);
    try {
        await wait('READY');
        await send('START', 'STATE START');
        await send('ACTIVE', 'STATE ACTIVE');
        await send('HIDE', 'STATE HIDDEN');
        // A new session reuses the same process rather than recompiling.
        await send('START', 'STATE START');
        child.stdin.end();
        assert.equal(await closed, 0, errors);
        assert.equal(errors, '');
    } finally {
        clearTimeout(timeout);
        child.kill();
        lines.close();
    }
});
