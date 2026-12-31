/* ═════════════════════════════════════════════════════════════════════════
   VotReader Search Data — abbreviations, stop words, collections (the named passages and synonyms: search-words.json)
   Exposed as window.VotSearchData. Pure data, no logic. Safe to reload.
═════════════════════════════════════════════════════════════════════════ */
(function () {
'use strict';

// ─── Stop words (filtered from token matching but preserved in phrase search) ───
// Archaic KJV pronouns (thee/thou/thy/thine/ye/unto) are PRESERVED — they're
// crucial for narrowing queries in KJV, ASV, YLT and other older translations.
var STOP_WORDS = new Set([
  'the','a','an','and','or','but','in','on','at','to','for','of','with','by','from',
  'that','this','these','those','is','was','are','were','be','been','being','have',
  'has','had','do','does','did','will','would','could','should','may','might','shall',
  'must','can','not','no','nor','so','yet','both','either','neither','also','as','if',
  'when','where','who','which','what','whom','whose','then','than','him','his','her',
  'he','she','they','their','them','we','our','ours','you','your','yours','it','its',
  'i','me','my','mine','us','all','any','each','every','said',
  'about','upon','over','under','through','there','here',
  'how','why','whether'
]);

// Trimmed stop word list — drops grammar glue only. Keeps semantically-loaded words
// ("all", "no", "not", "every", "where", "what", etc.) because they carry meaning in
// scripture searches (e.g. "all things", "no man", "what does it profit").
// KJV pronouns (thee/thou/thy/ye/unto) preserved — see note above.
var STOP_WORDS_TRIMMED = new Set([
  'the','a','an','and','or','but','in','on','at','to','for','of','with','by','from',
  'that','this','these','those','is','was','are','were','be','been','being','have',
  'has','had','do','does','did','as','if','than','then','so','yet',
  'him','his','her','he','she','they','their','them','we','our','ours','you','your','yours','it','its',
  'i','me','my','mine','us','said'
]);

// ─── Book abbreviations (exhaustive — every common form) ───
// Each key → canonical book id (lowercase, no space, as used in BOOKS global).
// (each row a book, then what it is typed as)
/** @type {Record<string, string>} */ var BOOK_ABBREVS = {};
[
  'genesis:gen,ge,gn,genesis',
  'exodus:exod,ex,exo,exodus',
  'leviticus:lev,le,lv,leviticus',
  'numbers:num,nu,nm,nb,numbers',
  'deuteronomy:deut,de,dt,deu,deuteronomy,deutoronomy',
  'joshua:josh,jos,jsh,joshua',
  'judges:judg,jdg,jg,jgs,jdgs,judges',
  'ruth:ruth,ru,rth',
  '1samuel:1sam,1sa,1sm,1s,1 samuel,1samuel,isam,i samuel,1st samuel,first samuel',
  '2samuel:2sam,2sa,2sm,2s,2 samuel,2samuel,iisam,ii samuel,2nd samuel,second samuel',
  '1kings:1ki,1kin,1kgs,1k,1 kings,1kings,iki,i kings,1st kings,first kings',
  '2kings:2ki,2kin,2kgs,2k,2 kings,2kings,iiki,ii kings,2nd kings,second kings',
  '1chronicles:1chr,1ch,1chron,1 chronicles,1chronicles,ichr,i chronicles,1st chronicles,first chronicles',
  '2chronicles:2chr,2ch,2chron,2 chronicles,2chronicles,iichr,ii chronicles,2nd chronicles,second chronicles',
  'ezra:ezr,ez,ezra',
  'nehemiah:neh,ne,nehemiah,nehemia',
  'esther:est,esth,es,esther',
  'job:job,jb',
  'psalms:ps,psa,psm,pss,psal,psalm,psalms,pslm,pslam,pslams',
  'proverbs:prov,pr,pro,prv,proverbs,prob',
  'ecclesiastes:eccl,eccle,eccles,ecc,ec,qoh,qoheleth,ecclesiastes,ecclesiates',
  'songofsolomon:song,sos,ss,s of s,cant,song of songs,song of solomon,songofsolomon,canticles',
  'isaiah:isa,is,isaiah,isiah',
  'jeremiah:jer,je,jr,jeremiah,jeremia',
  'lamentations:lam,la,lamentations',
  'ezekiel:ezek,eze,ezk,ezekiel,ezekial',
  'daniel:dan,da,dn,daniel',
  'hosea:hos,ho,hosea',
  'joel:joel,jl',
  'amos:amos,am,amo',
  'obadiah:obad,ob,obadiah,obd',
  'jonah:jon,jnh,jonah',
  'micah:mic,mi,mc,micah',
  'nahum:nah,na,nahum',
  'habakkuk:hab,hb,habakkuk,habakuk',
  'zephaniah:zeph,zep,zp,zephaniah',
  'haggai:hag,hg,haggai',
  'zechariah:zech,zec,zc,zechariah,zecharia',
  'malachi:mal,ml,malachi,malichi',
  'matthew:matt,mt,mat,matthew,mathew',
  'mark:mark,mk,mrk,mr',
  'luke:luke,lk,luk,lu',
  'john:john,jn,joh,jhn',
  'acts:acts,act,ac,the acts,acts of the apostles,the acts of the apostles',
  'romans:rom,ro,rm,romans,roman',
  '1corinthians:1cor,1co,1c,1 corinthians,1corinthians,icor,i corinthians,1st corinthians,first corinthians',
  '2corinthians:2cor,2co,2c,2 corinthians,2corinthians,iicor,ii corinthians,2nd corinthians,second corinthians',
  'galatians:gal,ga,galatians',
  'ephesians:eph,ephes,ephesians',
  'philippians:phil,php,pp,philippians,phillipians,phillippians,phlppns',
  'colossians:col,co,colossians',
  '1thessalonians:1thess,1thes,1th,1ts,1 thessalonians,1thessalonians,ithess,i thessalonians,1st thessalonians,first thessalonians',
  '2thessalonians:2thess,2thes,2th,2ts,2 thessalonians,2thessalonians,iithess,ii thessalonians,2nd thessalonians,second thessalonians',
  '1timothy:1tim,1ti,1t,1 timothy,1timothy,itim,i timothy,1st timothy,first timothy',
  '2timothy:2tim,2ti,2t,2 timothy,2timothy,iitim,ii timothy,2nd timothy,second timothy',
  'titus:tit,ti,titus',
  'philemon:philem,phlm,phm,pm,philemon',
  'hebrews:heb,he,hebrews,hebrew',
  'james:jas,jms,jm,james',
  '1peter:1pet,1pe,1pt,1p,1 peter,1peter,ipet,i peter,1st peter,first peter',
  '2peter:2pet,2pe,2pt,2p,2 peter,2peter,iipet,ii peter,2nd peter,second peter',
  '1john:1jn,1jo,1joh,1jhn,1j,1 john,1john,ijn,i john,1st john,first john',
  '2john:2jn,2jo,2joh,2jhn,2j,2 john,2john,iijn,ii john,2nd john,second john',
  '3john:3jn,3jo,3joh,3jhn,3j,3 john,3john,iiijn,iii john,3rd john,third john',
  'jude:jude,jud,jd',
  'revelation:rev,re,rv,revelation,revelations,the revelation,apoc,apocalypse',
].forEach(function (row) { var at = row.split(':'); at[1].split(',').forEach(function (k) { BOOK_ABBREVS[k] = at[0]; }); });

// ─── Spanish book names (Reina-Valera 1960, es1) ───
// So "Juan 3:16" finds John 3:16. Kept apart from BOOK_ABBREVS on purpose: these
// resolve only as typed (ref-parser resolveBookToken, accents folded first, so
// "Génesis" / "Isaías" match), never as a near miss of an English slip ("judgs" is
// one edit from "judas") and never in the book suggestions. Keys are despaced;
// Génesis, Job, Joel, Daniel, Amós and Nahúm are already English keys. Judas, Jonas
// and Lucas are also names in the English text (Matthew 12:39, Philemon 24), so
// ref-parser reads them as a book only before a chapter (WORD_BOOK_NAMES).
var BOOK_NAMES_ES = {
  'exodo':'exodus','levitico':'leviticus','numeros':'numbers','deuteronomio':'deuteronomy',
  'josue':'joshua','jueces':'judges','rut':'ruth','1reyes':'1kings','2reyes':'2kings',
  '1cronicas':'1chronicles','2cronicas':'2chronicles','esdras':'ezra','nehemias':'nehemiah','ester':'esther',
  'salmos':'psalms','salmo':'psalms','proverbios':'proverbs','eclesiastes':'ecclesiastes',
  'cantares':'songofsolomon','cantardeloscantares':'songofsolomon','hechosdelosapostoles':'acts',
  'isaias':'isaiah','jeremias':'jeremiah','lamentaciones':'lamentations','ezequiel':'ezekiel',
  'oseas':'hosea','abdias':'obadiah','jonas':'jonah','miqueas':'micah','habacuc':'habakkuk','sofonias':'zephaniah',
  'hageo':'haggai','zacarias':'zechariah','malaquias':'malachi',
  'mateo':'matthew','marcos':'mark','lucas':'luke','juan':'john','hechos':'acts','romanos':'romans',
  '1corintios':'1corinthians','2corintios':'2corinthians','galatas':'galatians','efesios':'ephesians',
  'filipenses':'philippians','colosenses':'colossians','1tesalonicenses':'1thessalonians','2tesalonicenses':'2thessalonians',
  '1timoteo':'1timothy','2timoteo':'2timothy','tito':'titus','filemon':'philemon','hebreos':'hebrews','santiago':'james',
  '1pedro':'1peter','2pedro':'2peter','1juan':'1john','2juan':'2john','3juan':'3john','judas':'jude',
  'apocalipsis':'revelation'
};

// The Reina-Valera abbreviations (i18n-text-n3): "Sant 1:5" opened Song of Solomon by a near miss and "Hch 2:38"
// found nothing. Exact, despaced, accents folded, and a book only before a chapter (ref-parser): "sal", "os" or
// "ap" typed alone stays a word search. One English already owns stays English in an English edition: "Ez" is Ezra
// and "Mc" Micah there, and Ezequiel and Marcos in a Spanish one (BOOK_ABBREVS_ES_FIRST below).
var BOOK_ABBREVS_ES = {
  'jue':'judges','rt':'ruth','1r':'1kings','2r':'2kings','1re':'1kings','2re':'2kings',
  '1cr':'1chronicles','2cr':'2chronicles','esd':'ezra','sal':'psalms','ecl':'ecclesiastes','cnt':'songofsolomon',
  'lm':'lamentations','os':'hosea','abd':'obadiah','miq':'micah','sof':'zephaniah','zac':'zechariah',
  'lc':'luke','luc':'luke','hch':'acts','hech':'acts','ef':'ephesians','efe':'ephesians','fil':'philippians','flp':'philippians',
  '1tes':'1thessalonians','2tes':'2thessalonians','flm':'philemon','stg':'james','sant':'james','ap':'revelation',
  'gl':'galatians'
};

// ─── The Spanish edition's own reading (i18n-text-n2, n3) ───
// Read only while the reader's edition is Spanish (RVR): src/search/search-data.js puts these over the tables above,
// so every other edition reads exactly what it always did.
// Two abbreviations English already owns are Spanish books in a Spanish Bible: "Ez" is Ezequiel, "Mc" Marcos.
var BOOK_ABBREVS_ES_FIRST = { 'ez':'ezekiel', 'mc':'mark' };
// Spanish small words, searched as the English ones are (accents folded: "él" is "el"). None is an English word a
// reader searches the English texts for: "sin", "son", "sea", "era", "hay" and "lo" are words of the English texts
// and stay out; "a", "no", "me" and "he" are English stop words already.
var STOP_WORDS_ES = [
  'el','la','los','las','un','una','unos','unas','uno','de','del','al','y','e','o','u','que','en','es','ser',
  'mi','mis','tu','tus','su','sus','nuestro','nuestra','nuestros','nuestras','vuestro','vuestra','vuestros','vuestras',
  'se','te','ti','le','les','nos','os','yo','ella','ellos','ellas','nosotros','vosotros','usted','ustedes',
  'por','para','con','sobre','entre','hasta','desde','hacia','contra','ante','sino','pero','mas','porque','pues',
  'como','cuando','donde','si','ni','ya','muy','tambien','asi','este','esta','esto','estos','estas','ese','esa',
  'eso','esos','esas','aquel','aquella','aquello','cual','cuales','quien','quienes','ha','han','habia'
];
// English synonym keys that are also words of the Spanish Bible ("sin" is "without", "sea" "be", "pastor" a
// shepherd already): a Spanish query gets none of their English synonyms. tools/ checks this list against the
// RVR text (rvr-synonyms.test.js), so a new synonym group that clashes is caught.
var SYNONYM_KEYS_ES = [
  'angel','carnal','celestial','dragon','elias','emanuel','favor','grave','hades','honor','isaac','jeremias','jesus','jonas','labor','pagan','pastor',
  'sea','sin','sion','vine'
];
// ...and His name as the Spanish Bible prints it: RVR prints "Jehová" where a reader of the newer Spanish Bibles types
// "el Señor" ("El Señor es mi pastor", Psalm 23:1). A typed "Señor" is searched as "Jehová" too, under its own word,
// and the phrase pass reads it as printed, without the article typed before it (engine.js NAME_FORMS, bareNames).
var NAME_FORMS_ES = { 'senor':['jehova'] };
var NAME_ARTICLES_ES = ['el'];

// ─── Canonical display titles ───
var BOOK_DISPLAY = {
  genesis:'Genesis',exodus:'Exodus',leviticus:'Leviticus',numbers:'Numbers',
  deuteronomy:'Deuteronomy',joshua:'Joshua',judges:'Judges',ruth:'Ruth',
  '1samuel':'1 Samuel','2samuel':'2 Samuel','1kings':'1 Kings','2kings':'2 Kings',
  '1chronicles':'1 Chronicles','2chronicles':'2 Chronicles',ezra:'Ezra',nehemiah:'Nehemiah',
  esther:'Esther',job:'Job',psalms:'Psalms',proverbs:'Proverbs',ecclesiastes:'Ecclesiastes',
  songofsolomon:'Song of Solomon',isaiah:'Isaiah',jeremiah:'Jeremiah',lamentations:'Lamentations',
  ezekiel:'Ezekiel',daniel:'Daniel',hosea:'Hosea',joel:'Joel',amos:'Amos',obadiah:'Obadiah',
  jonah:'Jonah',micah:'Micah',nahum:'Nahum',habakkuk:'Habakkuk',zephaniah:'Zephaniah',
  haggai:'Haggai',zechariah:'Zechariah',malachi:'Malachi',matthew:'Matthew',mark:'Mark',
  luke:'Luke',john:'John',acts:'Acts',romans:'Romans','1corinthians':'1 Corinthians',
  '2corinthians':'2 Corinthians',galatians:'Galatians',ephesians:'Ephesians',
  philippians:'Philippians',colossians:'Colossians','1thessalonians':'1 Thessalonians',
  '2thessalonians':'2 Thessalonians','1timothy':'1 Timothy','2timothy':'2 Timothy',
  titus:'Titus',philemon:'Philemon',hebrews:'Hebrews',james:'James','1peter':'1 Peter',
  '2peter':'2 Peter','1john':'1 John','2john':'2 John','3john':'3 John',jude:'Jude',
  revelation:'Revelation'
};

// ─── Word numbers (for "Letter Five" etc.) ───
var WORD_NUMS = {
  one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,
  eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,
  seventeen:17,eighteen:18,nineteen:19,twenty:20,
  thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90,
  hundred:100,thousand:1000
};
var ROMAN_NUMS = { i:1, ii:2, iii:3, iv:4, v:5, vi:6, vii:7 };

// ─── Volume collection metadata ───
// Maps user-friendly volume tokens to screen + data globals.
// Populated at runtime in search.js (since data globals aren't loaded yet at data module parse time).
var VOLUME_COLLECTIONS = [
  { tokens:['v1','vol1','volume1','volumeone','one'],          id:'v1',       screen:'vot-one-letter',     dataVar:'LETTERS_V1',       prefaceVar:'LETTERS_V1_PREFACE',       label:'Volume One',    activeKey:'vol:one' },
  { tokens:['v2','vol2','volume2','volumetwo','two'],          id:'v2',       screen:'vot-letter',         dataVar:'LETTERS',          prefaceVar:null,                       label:'Volume Two',    activeKey:'vol:two' },
  { tokens:['v3','vol3','volume3','volumethree','three'],      id:'v3',       screen:'vot-three-letter',   dataVar:'LETTERS_V3',       prefaceVar:'LETTERS_V3_PREFACE',       label:'Volume Three',  activeKey:'vol:three' },
  { tokens:['v4','vol4','volume4','volumefour','four'],        id:'v4',       screen:'vot-four-letter',    dataVar:'LETTERS_V4',       prefaceVar:'LETTERS_V4_PREFACE',       label:'Volume Four',   activeKey:'vol:four' },
  { tokens:['v5','vol5','volume5','volumefive','five'],        id:'v5',       screen:'vot-five-letter',    dataVar:'LETTERS_V5',       prefaceVar:'LETTERS_V5_PREFACE',       label:'Volume Five',   activeKey:'vol:five' },
  { tokens:['v6','vol6','volume6','volumesix','six'],          id:'v6',       screen:'vot-six-letter',     dataVar:'LETTERS_V6',       prefaceVar:'LETTERS_V6_PREFACE',       label:'Volume Six',    activeKey:'vol:six' },
  { tokens:['v7','vol7','volume7','volumeseven','seven'],      id:'v7',       screen:'vot-seven-letter',   dataVar:'LETTERS_V7',       prefaceVar:'LETTERS_V7_PREFACE',       label:'Volume Seven',  activeKey:'vol:seven' },
  { tokens:['timothy','lft','letterstimothy','lettersfromtimothy','lt'], id:'timothy', screen:'vot-timothy-letter', dataVar:'LETTERS_TIMOTHY', prefaceVar:'LETTERS_TIMOTHY_PREFACE', label:"Letters from Timothy", activeKey:'vol:timothy' },
  { tokens:['flock','llf','littleflock','letterstolittleflock','lf'],    id:'flock',   screen:'vot-flock-letter',   dataVar:'LETTERS_FLOCK',   prefaceVar:'LETTERS_FLOCK_PREFACE',   label:"Letters to The Lord's Little Flock", activeKey:'vol:flock' },
  { tokens:['rebuke','lr','lordsrebuke','testamentagainstworld'],        id:'rebuke',  screen:'vot-rebuke-letter',  dataVar:'LETTERS_REBUKE',  prefaceVar:'LETTERS_REBUKE_PREFACE',  label:"A Testament Against The World: The Lord's Rebuke", activeKey:'vol:rebuke' },
  { tokens:['blessed','theblessed','tb'],                                id:'blessed', screen:'blessed-entry',      dataVar:'THE_BLESSED',     prefaceVar:null,                      label:'The Blessed',   activeKey:'vol:blessed' },
  { tokens:['wtlb1','wtlbone','wtlb_one','wordstoliveby1','wordstolivebyone','wordstoliveby partone','wtlbp1'], id:'wtlb1', screen:'wtlb-one-entry', dataVar:'WTLB_ONE', prefaceVar:null, label:'Words To Live By: Part One', activeKey:'vol:wtlb1' },
  { tokens:['wtlb2','wtlbtwo','wtlb_two','wordstoliveby2','wordstolivebytwo','wordstoliveby parttwo','wtlbp2'], id:'wtlb2', screen:'wtlb-two-entry', dataVar:'WTLB_TWO', prefaceVar:null, label:'Words To Live By: Part Two', activeKey:'vol:wtlb2' },
  { tokens:['holydays','hd','holy_days'],                                id:'holydays',screen:'holy-days-entry',    dataVar:'HOLY_DAYS',       prefaceVar:null,                      label:'Holy Days',     activeKey:'vol:holydays' }
];

var VOLUME_TOKEN_MAP = {};
for (var _vc = 0; _vc < VOLUME_COLLECTIONS.length; _vc++) {
  var _v = VOLUME_COLLECTIONS[_vc];
  for (var _t = 0; _t < _v.tokens.length; _t++) {
    VOLUME_TOKEN_MAP[_v.tokens[_t].toLowerCase()] = _v;
  }
}

// ─── BIBLE_BOOK_LIST canonical order for reverse lookup/filters ───
var OT_BOOK_IDS = [
  'genesis','exodus','leviticus','numbers','deuteronomy','joshua','judges','ruth',
  '1samuel','2samuel','1kings','2kings','1chronicles','2chronicles','ezra','nehemiah',
  'esther','job','psalms','proverbs','ecclesiastes','songofsolomon','isaiah','jeremiah',
  'lamentations','ezekiel','daniel','hosea','joel','amos','obadiah','jonah','micah',
  'nahum','habakkuk','zephaniah','haggai','zechariah','malachi'
];
var NT_BOOK_IDS = [
  'matthew','mark','luke','john','acts','romans','1corinthians','2corinthians','galatians',
  'ephesians','philippians','colossians','1thessalonians','2thessalonians','1timothy',
  '2timothy','titus','philemon','hebrews','james','1peter','2peter','1john','2john','3john',
  'jude','revelation'
];

// ─── Genre groups for facet filters ───
var GENRE_GROUPS = {
  'law':      ['genesis','exodus','leviticus','numbers','deuteronomy'],
  'history':  ['joshua','judges','ruth','1samuel','2samuel','1kings','2kings','1chronicles','2chronicles','ezra','nehemiah','esther'],
  'poetry':   ['job','psalms','proverbs','ecclesiastes','songofsolomon'],
  'major-prophets': ['isaiah','jeremiah','lamentations','ezekiel','daniel'],
  'minor-prophets': ['hosea','joel','amos','obadiah','jonah','micah','nahum','habakkuk','zephaniah','haggai','zechariah','malachi'],
  'gospels':  ['matthew','mark','luke','john'],
  'acts':     ['acts'],
  'epistles-paul': ['romans','1corinthians','2corinthians','galatians','ephesians','philippians','colossians','1thessalonians','2thessalonians','1timothy','2timothy','titus','philemon','hebrews'],
  'epistles-general': ['james','1peter','2peter','1john','2john','3john','jude'],
  'revelation': ['revelation']
};

// ─── Command palette ───
var COMMANDS = [
  { keys:['/random','random'],            action:'random',         label:'Random verse or letter' },
  { keys:['/home','/go home'],            action:'home',           label:'Go home' },
  { keys:['/settings','/go settings'],    action:'settings',       label:'Open settings' },
  { keys:['/scriptures','/go scriptures'],action:'scriptures',     label:'Go to scriptures' },
  { keys:['/volumes','/go volumes'],      action:'volumes',        label:'Go to volumes' },
  { keys:['/clear history'],              action:'clear-history',  label:'Clear search history' },
  { keys:['/clear','/clear search'],      action:'clear-query',    label:'Clear current search' },
  { keys:['/help'],                       action:'help',           label:'Show search help' },
  { keys:['/rebuild index','/reindex'],   action:'rebuild-index',  label:'Rebuild search index' }
];
var COMMAND_MAP = {};
for (var _c = 0; _c < COMMANDS.length; _c++) {
  for (var _ck = 0; _ck < COMMANDS[_c].keys.length; _ck++) {
    COMMAND_MAP[COMMANDS[_c].keys[_ck].toLowerCase()] = COMMANDS[_c];
  }
}

// ─── Export ───
/* EVERY TABLE A TABLE OF ITS OWN KEYS (sweep W24, 2026-10-13). A plain object answers for
   Object.prototype's keys too: 'constructor' read Object's function as a book, a synonym group and a
   command, and search crashed or garbled its results. Readers get null-prototype copies. */
function _bare(o) { return Object.assign(Object.create(null), o); }
window.VotSearchData = {
  STOP_WORDS: STOP_WORDS,
  STOP_WORDS_TRIMMED: STOP_WORDS_TRIMMED,
  SYNONYM_MAP: _bare({}),   // filled from search-words.json, as the named passages are (src/search/search-data.js takeReaderWords)
  BOOK_ABBREVS: _bare(BOOK_ABBREVS),
  BOOK_NAMES_ES: _bare(BOOK_NAMES_ES),
  BOOK_ABBREVS_ES: _bare(BOOK_ABBREVS_ES),
  BOOK_ABBREVS_ES_FIRST: _bare(BOOK_ABBREVS_ES_FIRST),
  STOP_WORDS_ES: STOP_WORDS_ES,
  SYNONYM_KEYS_ES: SYNONYM_KEYS_ES,
  NAME_FORMS_ES: _bare(NAME_FORMS_ES),
  NAME_ARTICLES_ES: NAME_ARTICLES_ES,
  BOOK_DISPLAY: _bare(BOOK_DISPLAY),
  NAMED_PASSAGES: [],
  NAMED_PASSAGE_INDEX: _bare({}),
  WORD_NUMS: _bare(WORD_NUMS),
  ROMAN_NUMS: _bare(ROMAN_NUMS),
  VOLUME_COLLECTIONS: VOLUME_COLLECTIONS,
  VOLUME_TOKEN_MAP: _bare(VOLUME_TOKEN_MAP),
  OT_BOOK_IDS: OT_BOOK_IDS,
  NT_BOOK_IDS: NT_BOOK_IDS,
  GENRE_GROUPS: _bare(GENRE_GROUPS),
  COMMANDS: COMMANDS,
  COMMAND_MAP: _bare(COMMAND_MAP)
};

})();
