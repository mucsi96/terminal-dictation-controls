# Publishing

Extension ID: `mucsi96.terminal-dictation-controls`.

## One-time Marketplace setup

1. Sign in to <https://marketplace.visualstudio.com/manage> with the Microsoft
   account that owns the publisher.
2. Create or select publisher ID **mucsi96**.
3. Select **Trusted Publishing**, then **Create**, with these exact values:

   | Field | Value |
   | --- | --- |
   | Policy name | Terminal Dictation Controls releases |
   | Repository owner | mucsi96 |
   | Repository | terminal-dictation-controls |
   | Workflow | publish.yml |
   | Environment | Leave empty |

The workflow uses GitHub OIDC and `vsce publish --oidc`; no PAT or repository
secret is required. See [Microsoft's publishing guide](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#publish-with-github-actions-and-trusted-publishing).

## Release

1. Update `package.json`, its lockfile, and `CHANGELOG.md` with a new version.
2. Run `npm ci`, `npm test`, and `npm run package`; perform the manual checks in
   the README.
3. Commit and push the reviewed changes to `main`.
4. Run the **Publish** workflow on `main` (Actions → Publish → Run workflow).
5. Confirm the workflow succeeds and the Marketplace finishes validation.

The workflow packages and publishes the current manifest version, uploads the
VSIX as a workflow artifact, and creates a GitHub release with that VSIX. It
refuses to run outside `main`. Publishing is manual, not triggered by every push.

If a run fails after Marketplace publication, rerun it: `--skip-duplicate`
allows the GitHub release step to finish without publishing a duplicate version.

For a manual browser upload instead, run `npm run package`, then use **New
extension → Visual Studio Code** in publisher management and upload the VSIX.
