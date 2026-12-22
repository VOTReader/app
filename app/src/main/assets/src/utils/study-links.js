/* study-links — where a "Further study" row of the Matthew Study Bible leads (data/matthew.js, chapter.links).

   The study names pages on two sites, and nearly every one of them is in the app: 57 topics of Answers, and on
   thevolumesoftruth.com a letter, a study, The Blessed, the page of studies. Such a row opens the page here, with
   the way back a tapped reference has (navigateToLink); a page the app does not carry stays a link to the web, so
   the row's own sign (a chevron or the out arrow, UiParts ListLink) says which it is before the tap.

   An endpoint for a letter names its id alone: navigateToLink finds its screen, and fetches the letters first when
   they are not there yet. study-links.test.js opens every link the study has. */
import { answersEndpointForUrl } from './answers-links.js';

const STATE_OF_THE_DEAD = { screen: 'bible-study-index', studyId: 'state-of-the-dead' };

/** The study's links to anything but Answers, by address (rb.gy/wz75yb is the site's short link to its own page).
    @type {Record<string, any>} */
const PAGES = {
  'rb.gy/wz75yb': STATE_OF_THE_DEAD,
  'thevolumesoftruth.com/the_state_of_the_dead_and_the_fate_of_the_wicked': STATE_OF_THE_DEAD,
  'thevolumesoftruth.com/bible/letter_studies': { screen: 'studies-home' },
  'thevolumesoftruth.com/the_blessed:_more_declarations_of_blessedness': { screen: 'blessed-index' },
  'thevolumesoftruth.com/judge_not_others': { type: 'letter', letterId: 'judge-not-others-for-that-by-which-you-judge-is-how-you-shall-be-judged' },
  'thevolumesoftruth.com/wisdom_regarding_those_who_killed_the_messiah': { type: 'letter', letterId: 'wisdom-regarding-those-who-killed-the-messiah-who-is-called-christ' },
};

/**
 * The navigateToLink endpoint a study link opens in the app, or null when the page is only on the web.
 * @param {string} url
 */
export function studyLinkEndpoint(url) {
  const answers = answersEndpointForUrl(url);
  if (answers) return answers;
  const at = String(url || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
  return Object.prototype.hasOwnProperty.call(PAGES, at) ? PAGES[at] : null;
}
