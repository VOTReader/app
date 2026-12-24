/* The search's own tables for a test, as the app holds them once Search has opened: search-data.js (a classic script: it
   sets window.VotSearchData) and what readers type for what the texts say (search-words.json). */
// @ts-ignore -- a classic script, no module
import '../../search-data.js';
import WORDS from '../../search-words.json';
import { takeReaderWords } from './search-data.js';

takeReaderWords(WORDS);
/** The words a title is remembered by for its own, for a test with small tables of its own. */
export const TITLE_WORDS = window.VotSearchData.TITLE_WORDS;
