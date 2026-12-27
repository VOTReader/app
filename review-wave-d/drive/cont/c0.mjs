import { reader, note, done, sleep } from '../lib.mjs';
const r = await reader({ engine: 'chromium' });
await r.go('', 700);
await r.press('Quick settings'); note(await r.names());
await r.press(/All settings|More settings|^Settings/, { soft: true }); await sleep(600); note((await r.where()).title, await r.names());
await done();
