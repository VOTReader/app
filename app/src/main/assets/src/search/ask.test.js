import { describe, it, expect } from 'vitest';
import { afterDeath, bareOf, otherWays, plainTopics, readAsk, undone } from './ask.js';

const topic = (q) => { const a = readAsk(q); return a && a.topic; };
const side = (q) => { const a = readAsk(q); return a && a.side; };

describe('readAsk: the topic a question asks for', () => {
  it('the source and "say" are no words to find, and the side named is kept', () => {
    for (const q of ['what does the bible say about tithing', 'What does the Bible say about tithing?', 'bible verses about tithing', 'verses about tithing',
      'scriptures on tithing', 'tithing in the bible', 'tithing bible verses', 'gods word on tithing', 'does the bible mention tithing', 'what did jesus say about tithing']) {
      expect(readAsk(q), q).toMatchObject({ topic: 'tithing', side: 'scriptures' });
    }
    for (const q of ['letters about tithing', 'the letter about tithing', 'what do the volumes say about tithing', 'tithing in the volumes of truth', 'answers about tithing']) {
      expect(readAsk(q), q).toMatchObject({ topic: 'tithing', side: 'volumes' });
    }
    // the Lord speaks in both
    expect(readAsk('what does god say about tithing')).toMatchObject({ topic: 'tithing', side: null });
    expect(readAsk('what does the lord say about tithing')).toMatchObject({ topic: 'tithing', side: null });
  });
  it('words the texts say themselves are no frame, nor is a phrase cut short', () => {
    for (const q of ['reasoned from the scriptures', 'christ died according to the scriptures', 'trust in the word of god', 'search for the lord', 'search for wisdom like silver', 'read your bible', 'the holy bible', 'good bible verses']) expect(readAsk(q), q).toBeNull();
    expect(topic('what does the bible say about reading the bible')).toBe('reading the bible');
    expect([topic('marriage according to the bible'), topic('angels in the scriptures'), topic('healing scriptures')]).toEqual(['marriage', 'angels', 'healing']);
  });
  it('a verse asked for by what it says is searched by its words', () => {
    expect(readAsk('where in the bible does it say god is love')).toEqual({ topic: 'god is love', side: 'scriptures', kind: 'line' });
    expect(readAsk('where does it say god is love')).toEqual({ topic: 'god is love', side: null, kind: 'line' });
    expect(topic('what verse says do not be anxious')).toBe('do not be anxious');
    expect(topic('the verse that says be still and know')).toBe('be still and know');
  });
  it('one verse asked for by its words or its subject, and who said a line', () => {
    for (const q of ['bible verse god is love', "what's the verse god is love", 'find the verse god is love', 'where is god is love in the bible']) {
      expect(readAsk(q), q).toEqual({ topic: 'god is love', side: 'scriptures', kind: 'line' });
    }
    expect(readAsk('find the verse about hope')).toEqual({ topic: 'hope', side: 'scriptures', kind: 'topic' });
    expect(readAsk('who said judge not')).toEqual({ topic: 'judge not', side: null, kind: 'line' });
    expect(readAsk('volumes of truth christmas')).toEqual({ topic: 'christmas', side: 'volumes', kind: 'topic' });
    for (const q of ['bible verse', 'find the passage', 'who said']) expect(readAsk(q), q).toBeNull();
  });
  it('who or what something is', () => {
    expect(readAsk('who is melchizedek')).toEqual({ topic: 'melchizedek', side: null, kind: 'what' });
    expect(topic('what is the unforgivable sin')).toBe('unforgivable sin');
    expect(topic('meaning of selah')).toBe('selah');
    expect(topic('selah meaning')).toBe('selah');
    expect(topic('tell me about hell')).toBe('hell');
    expect(['what is heaven like', 'what will the new earth be like', 'what do angels look like'].map(topic)).toEqual(['heaven', 'the new earth', 'angels']);
    expect(readAsk('what does gods voice sound like')).toBeNull();
    expect(readAsk('show me verses about hell')).toEqual({ topic: 'hell', side: 'scriptures', kind: 'topic' });
  });
  it('a letter asked for by its subject', () => {
    for (const q of ['where is the letter about tithing', 'which letter talks about tithing', 'what letter is about tithing', 'the letter that talks about tithing', 'the letter where god speaks about tithing',
      'is there a letter about tithing', 'that letter on tithing', 'letters that mention tithing', 'which volume talks about tithing', 'find me the letter about tithing']) {
      expect(readAsk(q), q).toMatchObject({ topic: 'tithing', side: 'volumes' });
    }
    expect(readAsk('gods view on tithing')).toMatchObject({ topic: 'tithing', side: null });
  });
  it('a book or writer asked about stays with the topic', () => {
    expect(topic('what does revelation say about the beast')).toBe('revelation the beast');
    expect(topic('what did paul say about marriage')).toBe('paul marriage');
  });
  it('a story asked for by the word', () => {
    expect(readAsk('the bible story of noah')).toEqual({ topic: 'noah', side: 'scriptures', kind: 'story' });
    expect(readAsk('the story of noah')).toEqual({ topic: 'noah', side: null, kind: 'story' });
    expect(readAsk('story about the talking donkey')).toMatchObject({ topic: 'the talking donkey', kind: 'story' });
    expect(readAsk('verses about noah').kind).toBe('topic');
  });
  it('leaves every other query as typed: a line, a title, a question with no such frame, a word on its way', () => {
    for (const q of ['be still and know that i am god', 'do pets go to heaven', 'find peace', 'love', 'the love of money', 'psalms about fear', 'what does the bible say',
      'who is responsible for the death of jesus', 'does science contradict the bible', 'is the king james the only correct bible',
      'if you did a search for hell in the complete jewish bible', 'the lord says that truth is made plain in scripture',
      'give me wisdom and an understanding heart', 'teach me your ways', 'show me your glory', 'tell me the old old story',
      'letters about', 'letter about m', 'the letter sent', '"verses about" tithing', 'verses about tithing -money', '']) {
      expect(readAsk(q), q).toBeNull();
    }
    expect(side('tithing in the bible')).toBe('scriptures');
    expect(['science and the bible', 'evolution vs the bible'].map((q) => readAsk(q))).toMatchObject([{ topic: 'science', side: null }, { topic: 'evolution', side: null }]);
  });
});

it('what comes after death is one question, whoever it is asked of; a child\'s and an animal\'s are their own', () => {
  const of = (/** @type {string} */ name, /** @type {string[]} */ list) => expect(list.map((q) => [q, afterDeath(q)])).toEqual(list.map((q) => [q, name]));
  of('what happens when we die', ['what happens when we die', 'what happens to us when we die', 'what happens to a person when they die', 'what happens right after you die', 'what becomes of us after death', 'where does your soul go when you die', 'where do people go after they die', 'do we go to heaven when we die']);
  of('babies in heaven', ['do babies go to heaven', 'what happens to babies when they die']);
  of('pets in heaven', ['do dogs go to heaven', 'what happens to animals when they die', 'where do pets go when they die']);
  of('', ['what happened when jesus died', 'who goes to heaven', 'do we go to heaven', 'what happens when we pray', 'where do we go to pray']);
});

it('a question asked another way is asked the way the subjects have it too', () => {
  const asks = (/** @type {string} */ q, /** @type {string} */ so) => expect([q, otherWays(q)]).toEqual([q, expect.arrayContaining([so])]);
  asks('how to keep the sabbath', 'how do i keep the sabbath');
  asks('how should christians pray', 'how do i pray');
  asks('how do you forgive yourself', 'how do i forgive myself');
  asks('how to know if you are saved', 'how do i know if i am saved');
  asks('is it wrong for a christian to get a tattoo', 'can i get a tattoo');
  asks('do we have to keep the law', 'should i keep the law');
  for (const q of ['how great is our god', 'can the blind lead the blind', 'is it not written', 'should he ask for bread', 'keep the sabbath']) expect([q, otherWays(q)]).toEqual([q, []]);
});

it('what a reader says of himself is the same whenever it was and whoever did it', () => {
  const is = (/** @type {string} */ bare, /** @type {string[]} */ list) => expect(list.map((q) => [q, bareOf(q)])).toEqual(list.map((q) => [q, bare]));
  is('my mom died', ['my mom died when i was ten', 'my mom died last year', 'my mom died two years ago', 'my mom died in 2019', 'when i was 12 my mom died', 'last night my mom died', 'my mom died a few weeks ago', 'my mom died on christmas']);
  is('my uncle touched me', ['my uncle touched me when i was little', 'my uncle touched me as a little kid', 'when i was a kid my uncle touched me', 'my uncle touched me when i was only five years old']);
  is('i was raped', ['i was raped by my ex', 'i was raped by a friend of mine', 'i was raped by my uncle when i was ten', 'last summer i was raped by some guy']);
  for (const q of ['while we were still sinners christ died for us', 'we were slaves in egypt', 'this is my body', 'in the last days', 'i was young and now am old', 'my husband drinks every night', 'i was healed by his stripes']) expect(bareOf(q)).toBe(q);
});

describe('plainTopics: what a plain question may be about, the whole of it first', () => {
  it.each([
    ['How do I pray?', ['how do i pray', 'pray', 'i pray']],
    ['is it a sin to drink alcohol', ['is it a sin to drink alcohol', 'drink alcohol', 'it a sin to drink alcohol']],
    ['why does god allow suffering', ['why does god allow suffering', 'suffering', 'god allow suffering']],
    ['how to deal with anger', ['how to deal with anger', 'anger', 'deal with anger']],
    ['how do i overcome fear', ['how do i overcome fear', 'overcome fear', 'fear', 'i overcome fear']],
    ['should i get a tattoo', ['should i get a tattoo', 'tattoo', 'i get a tattoo']],
    ['is smoking a sin', ['is smoking a sin', 'smoking', 'smoking a sin']],
    ['do pets go to heaven', ['do pets go to heaven', 'pets', 'pets go to heaven']],
    ['when is jesus coming back', ['when is jesus coming back', 'jesus coming back']],
    ['is the rapture biblical', ['is the rapture biblical', 'rapture', 'rapture biblical']],
    ['is ai evil', ['is ai evil', 'ai', 'ai evil']],
    ['should christians use tarot cards', ['should christians use tarot cards', 'use tarot cards', 'christians use tarot cards']],
    ['how to believe in God', ['how to believe in god', 'believe in god']],
    ['should i watch and pray', ['should i watch and pray', 'watch and pray', 'i watch and pray']],
  ])('%s', (q, list) => { expect(plainTopics(q).map((t) => t.topic)).toEqual(list); });
  it('one that leaves out a word asked is not the whole of it', () => {
    expect(plainTopics('how do i overcome fear').filter((t) => !t.whole)).toEqual([{ topic: 'fear', whole: false }]);
    expect(plainTopics('how to deal with anger').every((t) => t.whole)).toBe(true);
  });
  it.each([['struggling with depression', 'depression'], ['overcoming fear', 'fear'], ['dealing with my anger', 'anger'], ['addicted to porn', 'porn'], ['gambling addiction help', 'gambling'], ['Gambling problems?', 'gambling']])('a line that asks for help: %s', (q, topic) => {
    expect(plainTopics(q)[1]).toEqual({ topic, whole: false });
  });
  it('what is done with a thing is off it', () => { expect(['take the vaccine', 'play the lottery', 'do yoga', 'the vaccine'].map(undone)).toEqual(['vaccine', 'lottery', 'yoga', 'the vaccine']); });
  it.each(['why are you so afraid', 'why are you weeping', 'do you love me', 'do not worry', 'will of god', 'forgiveness', 'the lord is my shepherd', 'how beautiful are the feet', 'struggled with god', 'struggling with god', 'living with christ', 'addicted to the ministry'])('no question: %s', (q) => { expect(plainTopics(q)).toEqual([]); });
});
