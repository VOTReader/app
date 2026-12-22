/* The site's name on screen (under "Copy website link"), with the capitals Corbin asked for 12-15. A copied or shared
   link is never this: it is the whole address (share-ending.test.js). */
import { describe, it, expect } from 'vitest';
import { readableHost } from './site-link.js';

describe('readableHost (site-link)', () => {
  it('names the site without www., with its own capitals', () => {
    expect(readableHost('www.thevolumesoftruth.com')).toBe('TheVolumesofTruth.com');
    expect(readableHost('WWW.THEVOLUMESOFTRUTH.COM')).toBe('TheVolumesofTruth.com');
    expect(readableHost('answersonlygodcangive.com')).toBe('answersonlygodcangive.com');
  });
  it('nothing in, nothing out', () => {
    expect(readableHost('')).toBe('');
  });
});
