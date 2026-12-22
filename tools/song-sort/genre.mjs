// What a song sounds like, from two witnesses: a music model that heard it (listen.py) and the maker's own words for the
// style it was made in. Where they agree the genre is sure; where only one speaks, or they differ, it says so.

/** By the app's own style keys (song-sort.js GENRES). The style names a genre is heard by ('Group---Style', or 'Group---' for the whole group) with how much each says, and the words a maker writes for it. */
export const GENRES = {
  'a-cappella': { sound: {}, words: /\ba ?-?cap+el+a\b/ },
  worship: { sound: { 'Folk, World, & Country---Gospel': 1, 'Funk / Soul---Gospel': 1, 'Non-Music---Religious': 1 },
    words: /\b(?:worship (?:ballad|music|songs?|anthem|rock|pop|vibe|track|style|sound|band|feel)|(?:christian|modern|contemporary|acoustic|intimate|spontaneous|country|folk) worship|worship|gospel|ccm|hymns?|praise (?:song|music|and worship)|hillsong|bethel|christian (?:contemporary|pop|rock)|contemporary christian|devotional)\b/ },
  folk: { sound: { 'Folk, World, & Country---Folk': 1, 'Rock---Acoustic': 0.8, 'Rock---Folk Rock': 1, 'Folk, World, & Country---Celtic': 0.8, 'Rock---Folk Metal': 0.3, 'Pop---Chanson': 0.3 },
    words: /\b(?:folk|acoustic (?:guitar )?(?:ballad|song|folk|fingerpicking|fingerstyle)|singer[- ]songwriter|celtic|irish|fingerpick(?:ed|ing)|sea shanty|campfire)\b/ },
  country: { sound: { 'Folk, World, & Country---Country': 1.2, 'Rock---Country Rock': 1, 'Folk, World, & Country---Bluegrass': 1.2, 'Rock---Southern Rock': 0.7, 'Folk, World, & Country---Honky Tonk': 1, 'Blues---Country Blues': 0.5 },
    words: /\b(?:country|americana|bluegrass|honky[- ]?tonk|nashville|outlaw|southern twang|twangy|pedal steel|appalachian|cowboy)\b/ },
  rock: { sound: { 'Rock---': 1, 'Rock---Pop Rock': 0.7, 'Rock---Acoustic': 0, 'Rock---Folk Rock': 0.3, 'Rock---Country Rock': 0.3, 'Rock---Soft Rock': 0.6, 'Rock---Dream Pop': 0.4, 'Rock---Goth Rock': 0.7,
      'Rock---Nu Metal': 0.5, 'Rock---Metalcore': 0.3, 'Rock---Heavy Metal': 0.4, 'Rock---Post-Hardcore': 0.4, 'Rock---Power Metal': 0.2, 'Rock---Gothic Metal': 0.2, 'Rock---Industrial Metal': 0.2, 'Rock---Groove Metal': 0.2, 'Rock---Melodic Death Metal': 0.1 },
    words: /\b(?:rock|grunge|post[- ]?grunge|punk|britpop|emo|indie rock|garage|electric guitars?|shoegaze)\b/ },
  metal: { sound: { 'Rock---Metalcore': 1, 'Rock---Heavy Metal': 1, 'Rock---Nu Metal': 1, 'Rock---Post-Hardcore': 0.7, 'Rock---Power Metal': 1, 'Rock---Gothic Metal': 1, 'Rock---Industrial Metal': 1, 'Rock---Groove Metal': 1,
      'Rock---Melodic Death Metal': 1, 'Rock---Progressive Metal': 1, 'Rock---Hardcore': 0.7, 'Rock---Folk Metal': 1, 'Rock---Death Metal': 1, 'Rock---Thrash': 1, 'Rock---Black Metal': 1, 'Rock---Deathcore': 1, 'Rock---Speed Metal': 1, 'Rock---Doom Metal': 1, 'Rock---Symphonic Metal': 1 },
    words: /\b(?:metal|metalcore|nu[- ]metal|deathcore|hardcore punk|post[- ]hardcore|djent|thrash)\b/ },
  pop: { sound: { 'Pop---': 0.5, 'Pop---Indie Pop': 0.7, 'Pop---Europop': 0.6, 'Pop---K-pop': 0.8, 'Pop---Chanson': 0.2, 'Rock---Pop Rock': 0.5, 'Electronic---Synth-pop': 0.4, 'Electronic---Dance-pop': 0.4, 'Rock---Soft Rock': 0.3, 'Pop---Light Music': 0.2, 'Pop---Karaoke': 0.1, 'Pop---Parody': 0.2, 'Pop---Novelty': 0.2 },
    words: /\b(?:pop|k-?pop|synth-?pop|radio ready|ballad)\b/ },
  'hip-hop': { sound: { 'Hip Hop---': 1, 'Hip Hop---RnB/Swing': 0.3, 'Hip Hop---Trip Hop': 0.3, 'Hip Hop---Electro': 0.3, 'Electronic---Hip Hop': 0.8, 'Hip Hop---Instrumental': 0.5 },
    words: /\b(?:hip[- ]?hop|rap|raps|rapper|rapped|trap|drill|boom[- ]?bap|808s?|grime|phonk)\b/ },
  rnb: { sound: { 'Funk / Soul---': 1, 'Funk / Soul---Gospel': 0.4, 'Hip Hop---RnB/Swing': 0.9, 'Funk / Soul---Disco': 0.6, 'Blues---': 0.9, 'Rock---Blues Rock': 0.5, 'Jazz---': 0.9, 'Jazz---Easy Listening': 0.3 },
    words: /\b(?:r ?& ?b|rnb|blues|bluesy|jazz|jazzy|big band|ragtime|soul|neo[- ]soul|motown|funk|funky|doo[- ]wop)\b/ },
  dance: { sound: { 'Electronic---': 1, 'Electronic---Dance-pop': 0.7, 'Electronic---Synth-pop': 0.6, 'Electronic---Downtempo': 0, 'Electronic---Ambient': 0, 'Electronic---Chillwave': 0, 'Electronic---New Age': 0, 'Electronic---Hip Hop': 0.1,
      'Electronic---Modern Classical': 0, 'Electronic---Trip Hop': 0.2, 'Electronic---Experimental': 0.3, 'Electronic---Latin': 0.3, 'Electronic---Dub': 0.2, 'Electronic---Berlin-School': 0.3, 'Electronic---Drone': 0, 'Electronic---Dark Ambient': 0 },
    words: /\b(?:edm|electronic|electro|dance|house|techno|trance|dubstep|drum (?:and|&|n) bass|synthwave|eurodance|hardstyle|future bass|club|rave|disco|bass drops?|electronica)\b/ },
  ambient: { sound: { 'Electronic---Ambient': 1.1, 'Electronic---Downtempo': 0.8, 'Electronic---Chillwave': 0.8, 'Electronic---New Age': 1.1, 'Electronic---Trip Hop': 0.5, 'Electronic---Drone': 1, 'Electronic---Dark Ambient': 1, 'Rock---Dream Pop': 0.3, 'Rock---Ethereal': 0.6 },
    words: /\b(?:ambient|chill ?step|chill|chillout|lo-?fi|meditat(?:ive|ion)|mediative|new age|downtempo|dreamy|ethereal)\b/ },
  cinematic: { sound: { 'Stage & Screen---': 1.1, 'Classical---': 1, 'Electronic---Modern Classical': 0.8, 'Electronic---New Age': 0.3, 'Rock---Symphonic Rock': 0.5, 'Brass & Military---': 1 },
    words: /\b(?:cinematic|orchestral|orchestra|orchestral strings|epic|soundtrack|film score|classical|symphon(?:y|ic)|opera|operatic|choral|choirs?|broadway|musical theat(?:er|re)|gregorian)\b/ },
  world: { sound: { 'Folk, World, & Country---': 0.9, 'Folk, World, & Country---Gospel': 0, 'Folk, World, & Country---Country': 0, 'Folk, World, & Country---Folk': 0, 'Folk, World, & Country---Bluegrass': 0, 'Folk, World, & Country---Celtic': 0, 'Folk, World, & Country---Honky Tonk': 0, 'Folk, World, & Country---Flamenco': 0.2, 'Folk, World, & Country---Cajun': 0.2 },
    words: /\b(?:middle eastern|hebrew|israeli|jewish|klezmer|mizrahi|yemenite|arabic|oud|duduk|african|afrobeats?|amapiano|indian|bollywood|sitar|worldbeat|world music|celtic war|native american|polynesian|hawaiian|persian|turkish|greek|balkan|shakuhachi)\b/ },
  latin: { sound: { 'Latin---': 1.1, 'Folk, World, & Country---Flamenco': 0.9, 'Electronic---Latin': 0.6 },
    words: /\b(?:latin|reggaet[oó]n|dembow|salsa|bachata|cumbia|ranchera|mariachi|corridos?|banda|flamenco|bossa nova|merengue|tango|norte[nñ]o|regional mexican)\b/ },
  reggae: { sound: { 'Reggae---': 1.2, 'Electronic---Dub': 0.4 }, words: /\b(?:reggae|dancehall|dub reggae|roots reggae|ska|island (?:vibe|groove)|calypso|soca)\b/ },
};
export const GENRE_IDS = Object.keys(GENRES);

/** @param {Record<string, number>} heard style -> share, as listen.py writes it @returns {Record<string, number>} genre -> 0..1 */
export function soundScores(heard) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const [g, { sound }] of Object.entries(GENRES)) {
    let not = 1;
    for (const [style, p] of Object.entries(heard || {})) {
      const whole = style.slice(0, style.indexOf('---') + 3);
      const w = sound[style] ?? sound[whole] ?? 0;
      if (w) not *= 1 - Math.min(0.98, w * p);
    }
    out[g] = 1 - not;
  }
  return out;
}

/**
 * The genres a maker's style text names. What comes first counts most, "no rap" does not count, and a word used for an
 * instrument or a mood is worth less than the genre's own name.
 * @param {string} text @returns {Record<string, number>}
 */
export function wordScores(text) {
  const t = String(text || '').toLowerCase().replace(/[‐-―]/g, '-').replace(/\b(?:no|not|without|avoid|never|zero)\s+[^,.;\n]*/g, ' ').replace(/https?:\S+/g, ' ');
  /** @type {Record<string, number>} */
  const out = {};
  if (!t.trim()) return out;
  for (const [g, { words }] of Object.entries(GENRES)) {
    let sum = 0;
    for (const m of t.matchAll(new RegExp(words.source, 'g'))) {
      const at = m.index / Math.max(120, t.length);
      const w = g === 'a-cappella' ? 2.5 : !WEAK.test(m[0]) ? 1 : m.index < 4 ? 0.9 : 0.3;
      sum += w * (1 - 0.6 * at);
    }
    if (sum) out[g] = 1 - Math.exp(-sum);
  }
  return out;
}
const WEAK = /^(?:epic|chill ?step|meditative|mediative|cinematic|dreamy|ethereal|ballad|radio ready|electric guitars?|soul|808s?|chill|choirs?|swing|garage|orchestral strings|drill|emo|dance|club|devotional|worship|orchestral|twangy|southern twang|musical|hymns?|fingerpick(?:ed|ing))$/;

/** The genre words of the catalog's own style tags (a Drive folder's name), for a song whose maker left no words. */
const TAG_WORDS = { 'hip-hop': 'hip-hop', rnb: 'r&b', dance: 'dance music, electronic', cinematic: 'cinematic music, orchestral', worship: 'worship music', spanish: '', none: '', retro: '', spoken: '', 'a-cappella': 'a cappella' };
/** A song's own words outweigh nothing the ear is sure of: what was heard counts a little more than what was asked for. */
const HEARD = 0.55, HEARD_OVER_TAG = 0.75;
/** A second genre is named when it is nearly as strong as the first. */
const SECOND = 0.72, SECOND_MIN = 0.3;

/**
 * @typedef {{ g: string, g2: string, sure: 0 | 1 | 2, heard: string, said: string }} Genre
 *   sure 2: the maker's words and the music agree. 1: one witness, and it is clear. 0: they differ, or neither is clear.
 * @param {Record<string, number> | undefined} heard @param {string} style the maker's style text @param {string[]} [tags] the catalog's style tags
 * @returns {Genre | null} null when nobody has said and nobody has listened
 */
export function genreOf(heard, style, tags = []) {
  const ear = heard ? soundScores(heard) : null;
  let said = wordScores(style);
  const own = Object.keys(said).length > 0;
  if (!own) said = wordScores(tags.map((t) => TAG_WORDS[t] ?? t).filter(Boolean).join(', '));
  const any = Object.keys(said).length > 0;
  if (!ear && !any) return null;
  const k = !ear ? 0 : !any ? 1 : own ? HEARD : HEARD_OVER_TAG;
  const rank = (/** @type {Record<string, number>} */ o) => Object.entries(o).sort((a, b) => b[1] - a[1]);
  // Voices alone is something a maker asks for and the model has no name for: his word decides it.
  if (ear && (said['a-cappella'] || 0) >= 0.6) ear['a-cappella'] = 1;
  const all = rank(Object.fromEntries(GENRE_IDS.map((g) => [g, k * (ear ? ear[g] : 0) + (1 - k) * (said[g] || 0)])));
  const [[g, top], [next, second]] = all;
  const heardBest = ear ? rank(ear).slice(0, 2).map((x) => x[0]) : [];
  const saidBest = rank(said).slice(0, 2).map((x) => x[0]);
  const clear = top - second >= 0.12 || KIN.some((x) => x.includes(g) && x.includes(next));
  const agree = heardBest.includes(g) && saidBest.includes(g);
  return { g, g2: second >= SECOND * top && second >= SECOND_MIN ? next : '', sure: agree ? 2 : top >= 0.4 && clear ? 1 : 0, heard: heardBest[0] || '', said: own ? saidBest[0] || '' : '' };
}
/** Neighbours: calling one the other is no mistake. */
const KIN = [['rock', 'metal'], ['folk', 'country'], ['ambient', 'cinematic'], ['ambient', 'dance'], ['pop', 'rock'], ['pop', 'dance'], ['worship', 'pop'], ['latin', 'reggae'], ['rnb', 'hip-hop'], ['worship', 'rock'], ['world', 'folk'], ['rnb', 'pop']];
