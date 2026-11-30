'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');
const { createInterface } = require('node:readline');

// The companion only renders UI. The line protocol carries no audio or text.
class WindowsOverlay {
    constructor({ directory, enabled, onStop, onVisibilityChanged = () => {}, log, platform = process.platform, launch = spawn }) {
        this.directory = directory;
        this.enabled = enabled;
        this.onStop = onStop;
        this.onVisibilityChanged = onVisibilityChanged;
        this.visible = false;
        this.log = log;
        this.platform = platform;
        this.launch = launch;
        this.state = 'HIDE';
        this.child = undefined;
        this.ready = false;
        this.disposed = false;
    }

    configure() {
        if (!this.enabled()) {
            this.state = 'HIDE';
            this.shutdown();
        } else {
            this.ensureProcess();
        }
    }

    show(state) {
        if (!['START', 'ACTIVE', 'HIDE'].includes(state)) {
            throw new Error('Unknown overlay state');
        }
        if (state === 'ACTIVE' && this.state === 'HIDE') {
            return; // Dismissed/stopped during startup: never resurrect the pill.
        }
        // A stop during helper startup must overwrite START, not queue it.
        this.state = state;
        if (state === 'HIDE') { this.setVisible(false); }
        if (state !== 'HIDE') {
            this.ensureProcess();
        }
        this.send(state);
    }

    ensureProcess() {
        if (this.disposed || this.child || this.platform !== 'win32' || !this.enabled()) {
            return;
        }
        try {
            const executable = path.win32.join(process.env.SystemRoot || 'C:\\Windows',
                'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
            const child = this.launch(executable, [
                '-NoLogo', '-NoProfile', '-NonInteractive', '-STA',
                '-ExecutionPolicy', 'Bypass', '-File', path.join(this.directory, 'native', 'overlay.ps1')
            ], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
            this.child = child;
            this.ready = false;
            const lines = createInterface({ input: child.stdout });
            let stderr = '';
            child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-4096); });
            const fail = message => {
                if (this.child !== child) { return; }
                this.log(`Windows overlay: ${message}`);
                this.shutdown();
            };
            const timer = setTimeout(() => fail('helper startup timed out'), 15000);
            timer.unref();
            lines.on('line', line => {
                if (this.child !== child) { return; }
                if (line === 'READY') {
                    clearTimeout(timer);
                    this.ready = true;
                    this.send(this.state);
                } else if (line === 'STOP' && this.state !== 'HIDE') {
                    this.show('HIDE');
                    Promise.resolve().then(this.onStop).catch(error => this.log(String(error)));
                } else if (line === 'DISMISS') {
                    this.state = 'HIDE';
                    this.setVisible(false);
                } else if ((line === 'STATE START' || line === 'STATE ACTIVE') && this.state !== 'HIDE') {
                    this.setVisible(true);
                }
            });
            child.stdin.on('error', error => fail(error.message));
            child.on('error', error => fail(error.message));
            child.on('close', code => {
                clearTimeout(timer);
                lines.close();
                if (this.child === child) {
                    this.child = undefined;
                    this.ready = false;
                    this.setVisible(false);
                    if (code !== 0) {
                        this.log(`Windows overlay exited (${code}): ${stderr.trim()}`);
                    }
                }
            });
        } catch (error) {
            this.log(`Windows overlay: ${error.message}`);
        }
    }

    send(state) {
        if (this.child && this.ready && !this.child.stdin.destroyed) {
            this.child.stdin.write(`${state}\n`);
        }
    }

    setVisible(visible) {
        if (this.visible === visible) { return; }
        this.visible = visible;
        Promise.resolve(this.onVisibilityChanged(visible)).catch(error => this.log(String(error)));
    }

    shutdown() {
        this.setVisible(false);
        const child = this.child;
        this.child = undefined;
        this.ready = false;
        if (child) {
            // EOF also closes the window if the extension host exits unexpectedly.
            child.stdin.end('CLOSE\n');
            const timer = setTimeout(() => child.kill(), 1500);
            timer.unref();
            child.once('close', () => clearTimeout(timer));
        }
    }

    dispose() {
        this.disposed = true;
        this.shutdown();
    }
}

module.exports = { WindowsOverlay };
