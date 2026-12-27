import { reader, note, done, sleep } from './kit.mjs';
const r = await reader({ engine: 'chromium', build: 'd' }); await r.go('', 1500); note((await r.names()).slice(0, 40)); await r.press(/Scriptures of Truth|Matthew/, { soft: true, wait: 2500, after: 1500 }); note(JSON.stringify(await r.where()), (await r.names()).slice(0, 40)); await r.shot('answers-mtopen'); await done();
