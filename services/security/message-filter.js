// What chats and comments refuse: insults in Arabic, English and Franco, and spam. Everything else passes, in any language.
const INSULTS = new Set(
  `fuck fucker fucking fucked motherfucker shit bullshit bitch bitches asshole bastard cunt whore slut pussy dickhead faggot nigger nigga wtf stfu
كسم كسمك كسمكم كس احا متناك متناكه منيوك منيك شرموط شرموطه شراميط خول خولات عرص معرص طيز طيزك قحبه عاهره زاني وسخه نيك بنيك
kosom kosomak ksm ksmk kosomk a7a metnak mtnak metnaka manyok manyak sharmota sharmoota sharmuta sharmot 5awal khawal 5wl 3ars m3rs teezak tezak a7ba`.split(
    /\s+/
  )
);
const PHRASES =
  /(?:^| )(?:(?:يا )?(?:ابن|بنت|ولاد|يا) (?:ال)?(?:كلب|كلبه|حمار|حماره|وسخه|شرموطه|متناكه|قحبه|جزمه)|يلعن (?:ابوك|امك|دينك|اهلك)|كس (?:ام|امك|اختك)|(?:ebn|bent|wlad|ibn) (?:el|al|l)? ?(?:kalb|wes5a|weskha|sharmota)|ya (?:kalb|7omar|homar|7mar|7ywan)|yl3n (?:abok|omak|dinak)|kos (?:om|omak|omk|o5tak)|son of a bitch|(?:kill|hang) yourself|fuck ?off)(?: |$)/;
const once = text => text.replace(/(.)\1+/gu, '$1');
function plain(text) {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\u064b-\u065f\u0670\u0640\u200b-\u200f]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/(?:^|(?<= ))(?:[\p{L}\p{N}] ){2,}[\p{L}\p{N}](?= |$)/gu, letters => letters.replaceAll(' ', '')); // f u c k
}
const SINGLE = new Map([...INSULTS].map(word => [once(word), word])); // "shiiit" is found, "as" for "ass" is not on the list
const isInsult = text => {
  const words = plain(text);
  return (
    PHRASES.test(words) ||
    PHRASES.test(once(words)) ||
    words.split(' ').some(word => INSULTS.has(word) || (/(.)\1\1/u.test(word) && SINGLE.has(once(word))))
  );
};
// before: the texts this person sent in the last minutes, newest first.
function refusedMessage(text, before = []) {
  if (isInsult(text)) return 'Not sent. Please use respectful language.';
  const same = plain(text);
  if (
    /(.)\1{14,}/u.test(text) ||
    (text.match(/https?:\/\/|www\./gi) || []).length > 3 ||
    (same && before.filter(other => plain(other) === same).length >= 3)
  )
    return 'Not sent. This message looks like spam.';
  return '';
}
module.exports = { refusedMessage };
