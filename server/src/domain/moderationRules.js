const banned = /(?:\bf(?:u|\*)?ck(?:er|ing|ed|s)?\b|\bshit(?:ty|head)?\b|\bbitch(?:es)?\b|\basshole\b|\bcunt\b|\bbastard\b|\bdickhead\b|\bdumbass\b|\bfagg?(?:ot|ots)?\b|\bnigg(?:er|a|ers|as)\b|\bretard(?:ed)?\b|\bchutiya\b|\bmadarchod\b|\bbehenchod\b|\bbhenchod\b|\bkill\s+yourself\b)/u;
const substitutions = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i', '+': 't' };

export function isAbusive(text) {
  const original = text.normalize('NFKD').toLowerCase().replace(/[\p{M}\p{Cf}]/gu, '');
  const clean = original.replace(/[013457@$+]|\b!(?=[a-z0-9])/g, char => substitutions[char]);
  const compact = clean.replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
  const separatedLetters = compact.replace(/\b(?:[a-z] ){2,}[a-z]\b/g, word => word.replaceAll(' ', ''));
  return banned.test(original) || banned.test(clean) || banned.test(compact) || banned.test(separatedLetters);
}
