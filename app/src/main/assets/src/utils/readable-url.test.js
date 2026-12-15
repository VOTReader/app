/* Corbin 11-28: "Get rid of https www when copying and sharing and stuff, just thevolumesoftruth.com". A link written
   for a person to read drops its scheme and www.; the app's own link keeps https (Android opens the installed app
   only for https://votreader.github.io, AndroidManifest.xml). */
import { describe, it, expect } from 'vitest';
import { readableUrl } from './site-link.js';

describe('readableUrl (site-link, Corbin 11-28)', () => {
  it('the website and the Answers site read bare, with their path, section and quoted words', () => {
    expect(readableUrl('https://www.thevolumesoftruth.com/The_Wide_Path')).toBe('TheVolumesofTruth.com/The_Wide_Path');
    expect(readableUrl('https://www.thevolumesoftruth.com/Words_To_Live_By:_Part_One#Entry_71:~:text=For%20God'))
      .toBe('TheVolumesofTruth.com/Words_To_Live_By:_Part_One#Entry_71:~:text=For%20God');
    expect(readableUrl('https://answersonlygodcangive.com/Regarding_The_Sabbath')).toBe('answersonlygodcangive.com/Regarding_The_Sabbath');
    expect(readableUrl('http://www.answersonlygodcangive.com/X')).toBe('answersonlygodcangive.com/X');
    // Corbin 12-15: the site's own capitals, whatever case the link was written in
    expect(readableUrl('HTTPS://WWW.THEVOLUMESOFTRUTH.COM/The_Wide_Path')).toBe('TheVolumesofTruth.com/The_Wide_Path');
  });
  it('the app\'s own link keeps https, so a tap still opens the installed app', () => {
    expect(readableUrl('https://votreader.github.io/app/?p=letter%3Ax%3A1')).toBe('https://votreader.github.io/app/?p=letter%3Ax%3A1');
  });
  it('anything that is not a web address passes through', () => {
    expect(readableUrl('')).toBe('');
    expect(readableUrl('The Wide Path')).toBe('The Wide Path');
  });
});
