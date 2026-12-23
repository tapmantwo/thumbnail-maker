# Tests

Browser smoke scripts that drive Microsoft Edge with Playwright. They print what they observe and save screenshots to `tests/out/`; read the output, as they do not assert.

Start the app first (`npm start`), then run `node tests/<name>.mjs`.

| Script | Covers | Cost |
| --- | --- | --- |
| `progress.mjs` | Spinner, errors, keeping the previous result | Free (faked API) |
| `composer.mjs` | Editor: load, drag, resize, effects, download | Free (faked API) |
| `box.mjs` | Box on display, including a refused upload | Free (faked API) |
| `live.mjs` | Upload, both generations and downloads | **Paid**, about $0.12 |

They need `samples/image.png` (a box scan). `progress.mjs`, `composer.mjs` and `box.mjs` also need `compare/out/pipeline-background.jpg` and `pipeline-logo.png`, made by `node compare/pipeline-test.ts` (**paid**). Those files are not in version control.
