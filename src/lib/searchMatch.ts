/**
 * Name matching for the top search bar.
 *
 * A query matches when it appears in the text as typed, or when it sounds the
 * same. The second case lets "శ్రీను" find "Srinu" and "Sreenu" find "Srinu",
 * which matters for voice input and for records without a Telugu name.
 */

const TE_CONSONANTS: Record<string, string> = {
  క: "k", ఖ: "k", గ: "g", ఘ: "g", ఙ: "n",
  చ: "c", ఛ: "c", జ: "j", ఝ: "j", ఞ: "n",
  ట: "t", ఠ: "t", డ: "d", ఢ: "d", ణ: "n",
  త: "t", థ: "t", ద: "d", ధ: "d", న: "n",
  ప: "p", ఫ: "p", బ: "b", భ: "b", మ: "m",
  య: "y", ర: "r", ల: "l", వ: "v", శ: "s",
  ష: "s", స: "s", హ: "h", ళ: "l", ఱ: "r",
}

const TE_VOWELS: Record<string, string> = {
  అ: "a", ఆ: "a", ఇ: "i", ఈ: "i", ఉ: "u", ఊ: "u", ఋ: "ru",
  ఎ: "e", ఏ: "e", ఐ: "ai", ఒ: "o", ఓ: "o", ఔ: "au",
}

const TE_VOWEL_SIGNS: Record<string, string> = {
  "\u0c3e": "a", "\u0c3f": "i", "\u0c40": "i", "\u0c41": "u", "\u0c42": "u", "\u0c43": "ru",
  "\u0c46": "e", "\u0c47": "e", "\u0c48": "ai", "\u0c4a": "o", "\u0c4b": "o", "\u0c4c": "au",
}

const VIRAMA = "\u0c4d"
const ANUSVARA = "\u0c02"

/** Lowercases and turns punctuation into spaces. Telugu vowel signs are kept. */
export function normalizeText(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200b-\u200d]/g, "")
    .replace(/['’.]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()
}

function teluguToLatin(word: string): string {
  let out = ""
  for (let i = 0; i < word.length; i++) {
    const ch = word[i]
    const next = word[i + 1]
    if (TE_CONSONANTS[ch]) {
      out += TE_CONSONANTS[ch]
      // A consonant carries an "a" unless a vowel sign or virama follows it.
      if (next !== VIRAMA && !(next && TE_VOWEL_SIGNS[next])) out += "a"
    } else if (ch === ANUSVARA) {
      out += "n"
    } else if (ch !== VIRAMA) {
      out += TE_VOWELS[ch] ?? TE_VOWEL_SIGNS[ch] ?? ch
    }
  }
  return out
}

/** Folds common spelling variants so that one sound has one spelling. */
function soundKey(word: string): string {
  return teluguToLatin(word)
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/ck/g, "k")
    .replace(/x/g, "ks")
    .replace(/ph|f/g, "p")
    .replace(/c(?!h|[eiy])/g, (c, offset: number, whole: string) =>
      // Telugu చ is already written "c" above; only Latin words need c -> k.
      /[\u0c00-\u0c7f]/.test(word) ? c : whole[offset + 1] === "c" ? "" : "k")
    .replace(/([kgcjtdpbs])h/g, "$1")
    .replace(/w/g, "v")
    .replace(/z/g, "j")
    .replace(/q/g, "k")
    .replace(/m(?=[pb])/g, "n")
    .replace(/(.)\1+/g, "$1")
    // "Rao" is రావు in Telugu and "Sai" is సాయి.
    .replace(/(avu|ao|au)$/, "o")
    .replace(/([aeiou])y(?=[aeiou])/g, "$1")
}

const consonantsOf = (key: string) => key[0] + key.slice(1).replace(/[aeiouy]/g, "")

function soundsLike(queryWord: string, word: string): boolean {
  // Numbers must match as typed.
  if (/\d/.test(queryWord) || /\d/.test(word)) return false
  const q = soundKey(queryWord)
  const w = soundKey(word)
  if (q.length < 2) return false
  if (w.startsWith(q)) return true
  const qc = consonantsOf(q)
  const wc = consonantsOf(w)
  return qc.length >= 3 ? wc.startsWith(qc) : qc.length === 2 && qc === wc
}

/**
 * Scores how well a query matches any of the given fields. 0 means no match;
 * a higher score is a better match.
 */
export function scoreMatch(query: string, fields: (string | null | undefined)[]): number {
  const q = normalizeText(query)
  if (!q) return 0
  const texts = fields.filter((f): f is string => !!f).map(normalizeText)

  let best = 0
  for (const text of texts) {
    if (text === q) return 5
    if (text.startsWith(q)) best = Math.max(best, 4)
    else if (` ${text}`.includes(` ${q}`)) best = Math.max(best, 3)
    else if (text.includes(q)) best = Math.max(best, 2)
  }
  if (best > 0) return best

  // Every query word must be found, but in any order and in any field.
  const words = texts.flatMap(t => t.split(" "))
  const matchesAll = q.split(" ").every(qw =>
    words.some(w => w.startsWith(qw) || soundsLike(qw, w)))
  return matchesAll ? 1 : 0
}
