// @ts-nocheck -- reads privacy.html from disk with node APIs
// The privacy page says what reaches a host and when (sweep mw12): it said recordings and songs are fetched
// 'when you open them', but a letter page loads the song list and its songs' covers (Show songs on letter
// pages, on by default), and on the website opening a letter fetches the start of its recording (prewarm).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const html = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../privacy.html'), 'utf-8');
const section = (/<h2>Recordings, songs and pictures<\/h2>\s*<p>([\s\S]*?)<\/p>/.exec(html) || [])[1] || '';

describe('privacy.html: recordings, songs and pictures', () => {
  it('names what a letter page loads before anything is opened, and how to turn the songs off', () => {
    expect(section).toMatch(/Letter pages also load the list of songs and the covers of a letter's songs from votreader\.github\.io/);
    expect(section).toMatch(/Show songs on letter pages/);
  });
  it('says the website fetches the start of a letter\'s recording when the letter opens', () => {
    expect(section).toMatch(/on the website, opening a letter fetches the start of its recording/);
  });
});

// The page names the Settings button by the label Settings shows (it said "Clear All My Data").
describe('privacy.html: the delete button', () => {
  it('uses the same name as SettingsScreen.jsx', () => {
    const settings = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../ui/screens/SettingsScreen.jsx'), 'utf-8');
    expect(settings).toMatch(/label="Delete all my data"/);
    expect(html).toMatch(/Delete all my data deletes those copies/);
  });
});

describe('privacy.html: song votes and Android Auto Backup disclosures', () => {
  it('discloses thumbs-up votes to votes.votreader.workers.dev and keeps thumbs-down local', () => {
    expect(html).toMatch(/votes\.votreader\.workers\.dev/);
    expect(html).toMatch(/30 days/);
    expect(html).toMatch(/👎 vote never leaves your device/);
  });

  it('says nowhere that feedback is the one thing that can be sent', () => {
    const [first] = /<p>VOTReader is a reader[^]*?<\/p>/.exec(html), [children] = /<h2>Children<\/h2>[^]*?<\/p>/.exec(html);
    expect(first).toMatch(/You can send feedback and a thumbs-up on a song, both described below\./);
    expect(children).toMatch(/apart from the feedback and the song votes someone chooses to send/);
    expect(html).not.toMatch(/one thing you can send/);
  });

  it('discloses Android Google Auto Backup scope and exclusions', () => {
    expect(html).toMatch(/Google Auto Backup/);
    expect(html).toMatch(/end-to-end encrypted/);
    expect(html).toMatch(/photos, voice notes and downloaded audio are excluded/);
  });
});

// ov3-mail: what the page says of feedback is held to what sends it and to what the page beside it shows.
describe('privacy.html: feedback', () => {
  const mail = (/<h2>Feedback<\/h2>([\s\S]*?)<h2>/.exec(html) || [])[1] || '';
  const read = (p) => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), p), 'utf-8');
  it('names who gets it, where it goes and what is not kept', () => {
    expect(mail).toMatch(/the believer who made this app, not to Timothy or the ministry/);
    expect(mail).toMatch(/mail\.votreader\.workers\.dev/);
    expect(mail).toMatch(/Discord/);
    expect(mail).toMatch(/network address is used for a moment to hold back floods of messages and is never written down/);
    expect(read('./mailbox.js')).toMatch(/https:\/\/mail\.votreader\.workers\.dev\//);
  });
  it('names every line that can go with it', () => {
    const labels = [...read('./mailbox.js').matchAll(/key: '\w+', label: '([^']+)'/g)].map((m) => m[1]);
    expect(labels).toEqual(['What went wrong', 'Page you were on', 'App version', 'Device type']);
    expect(mail).toMatch(/the page you were on, the app version, your device type, and after a crash the error/);
    expect(read('./mailbox.js')).toMatch(/lines\.push\(\['Problem log', /);
    expect(mail).toMatch(/What the app's problem log holds goes too, without anything you wrote/);
  });
  it('the page asks for no address, and this one says of none', () => {
    expect(html).not.toMatch(/way to reach you|leave out each/);
    expect(read('../ui/screens/WriteScreen.jsx')).not.toMatch(/Email|phone"/);
  });
});
