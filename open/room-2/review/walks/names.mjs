import { both, boot } from '../h.mjs';
import { writeFileSync } from 'node:fs';
const keep = {};
await both('names', async (ctx, say) => {
  await ctx.go();
  await ctx.wait(() => !!(window.StateStore && document.getElementById('root').children.length));
  const at = await ctx.page.evaluate(() => Object.keys(window).concat(Object.getOwnPropertyNames(window)).filter((k, i, a) => a.indexOf(k) === i).sort());
  await boot(ctx).catch((e) => say('boot ' + e.message));
  const later = await ctx.page.evaluate(() => Object.getOwnPropertyNames(window).sort());
  keep[ctx.copy] = { at, later };
  say(await ctx.page.evaluate(() => {
    const M = ['AnnotationStore.get', 'AudioLengths.lengthsReady', 'AudioLibraryStore.saved', 'AudioPlayer.getPreciseTime', 'AudioPlayer.hasAudio', 'AudioPlayer.playTrack', 'AudioPlayer.playbackTracks', 'AudioPlayer.renditionsFor', 'DataSafety.savePreImport', 'DiagnosticLog.error', 'JournalMediaStore.allIds', 'JournalMediaStore.list', 'JournalStore.all', 'JournalStore.collectAllMediaIds', 'JournalStore.isReady', 'OfflineAudio.refresh', 'PlatformBridge.nativeRecordKeep', 'PlatformBridge.nativeRecordSnapshot', 'PlatformBridge.shareText', 'ReadingStatsStore.get', 'ReadingStatsStore.getProgress', 'ReadingStatsStore.measuredWpm', 'ReadingStatsStore.wordsForDays', 'SongCatalog.subscribe', 'StateStore.getState', 'StorageHealth.diskNearlyFull', 'StorageHealth.getStoresUnreadable', 'StorageHealth.storeOpenRefused'];
    const F = ['isStoreWriteFenced', 'withImportLock', 'getRecentSearches', 'addRecentSearch', 'loadTranslation', 'isNewerBackup', 'validateImportEnvelope', 'useStorageInfo', 'formatBytes', 'measureUserData', 'recordUserDataSample'];
    return JSON.stringify([M.map((m) => { const [o, k] = m.split('.'); return typeof window[o] + '.' + (window[o] ? typeof window[o][k] : '-'); }).join(' '), F.map((f) => f + ':' + typeof window[f]).join(' '), typeof COL_BY_KEY, typeof window.COL_BY_KEY]);
  }));
});
writeFileSync(new URL('../names-seen.json', import.meta.url), JSON.stringify(keep, null, 1));
const B = keep['wt-base'], L = keep['wt-lane'];
for (const k of ['at', 'later']) console.log(k, 'gone:', B[k].filter((x) => !L[k].includes(x)).join(' ') || '-', '| new:', L[k].filter((x) => !B[k].includes(x)).join(' ') || '-');
