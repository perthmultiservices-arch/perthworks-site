import type { Memory } from "./types";

/**
 * Mémoire extensible : on ne donne au salarié que les souvenirs utiles à la question.
 * Recherche plein texte BM25 (accents ignorés, mots vides retirés, pluriels simplifiés)
 * + petit bonus de fraîcheur. Les souvenirs épinglés sont toujours rappelés.
 */

const STOPWORDS = new Set(
  (
    "a afin ai aie aient aies ait alors as au aucun aussi autre aux avec avoir avons ayez bah bien c ca car ce ceci cela celle celles celui cependant certain ces cet cette ceux chaque chez ci comme comment d dans de des deux devrait doit donc dont du elle elles en encore est et etaient etait ete etre eu eux fait faire fais fait faut hors ici il ils j je jusqu l la le les leur leurs lui m ma mais me meme mes moi mon n ne ni non nos notre nous on ont ou par parce pas peu peut plus pour pourquoi qu quand que quel quelle quelles quels qui quoi s sa sans se ses si sien son sont sous soyez sur t ta tandis te tes toi ton tous tout toute toutes tres tu un une unes uns va vers voici voila vos votre vous vu y " +
    "the and for with this that from are was were will would should could have has had not you your our its into about"
  ).split(" "),
);

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function tokenize(text: string): string[] {
  return normalize(text)
    .split(/[^a-z0-9@]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map((t) => (t.length > 4 && (t.endsWith("s") || t.endsWith("x")) ? t.slice(0, -1) : t));
}

export interface RecallOptions {
  /** id du salarié qui va répondre (ses souvenirs perso + ceux de l'équipe) */
  employeeId?: string;
  limit?: number;
  pinnedLimit?: number;
}

export function recall(memories: Memory[], query: string, opts: RecallOptions = {}): Memory[] {
  const { employeeId, limit = 10, pinnedLimit = 12 } = opts;
  const visible = memories.filter((m) => m.scope === "team" || (employeeId && m.scope === employeeId));
  if (visible.length === 0) return [];

  const pinned = visible.filter((m) => m.pinned).slice(-pinnedLimit);
  const pool = visible.filter((m) => !m.pinned);
  const qTokens = Array.from(new Set(tokenize(query)));
  if (qTokens.length === 0 || pool.length === 0) return pinned;

  // BM25
  const docs = pool.map((m) => tokenize(m.text));
  const N = docs.length;
  const avgLen = docs.reduce((s, d) => s + d.length, 0) / N || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  const k1 = 1.4;
  const b = 0.75;
  const now = Date.now();

  const scored = pool.map((m, i) => {
    const d = docs[i];
    const tf = new Map<string, number>();
    for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const q of qTokens) {
      const f = tf.get(q);
      if (!f) continue;
      const n = df.get(q) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avgLen)));
    }
    if (score > 0) {
      const ageDays = (now - m.createdAt) / 86_400_000;
      score *= 1 + 0.25 * Math.exp(-ageDays / 30); // léger bonus aux souvenirs récents
      if (m.scope !== "team") score *= 1.15; // ses propres souvenirs comptent un peu plus
    }
    return { m, score };
  });

  const best = scored
    .filter((s) => s.score > 0.35)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.m);
  return [...pinned, ...best];
}

/** Similarité de Jaccard sur les mots : évite d'enregistrer deux fois le même souvenir. */
export function isDuplicate(text: string, memories: Memory[], threshold = 0.75): boolean {
  const a = new Set(tokenize(text));
  if (a.size === 0) return true;
  return memories.some((m) => {
    const bSet = new Set(tokenize(m.text));
    let inter = 0;
    for (const t of a) if (bSet.has(t)) inter++;
    const union = a.size + bSet.size - inter;
    return union > 0 && inter / union >= threshold;
  });
}

/** Recherche simple pour la page Mémoire. */
export function searchMemories(memories: Memory[], query: string): Memory[] {
  const q = normalize(query.trim());
  if (!q) return memories;
  const words = q.split(/\s+/);
  return memories.filter((m) => {
    const t = normalize(m.text);
    return words.every((w) => t.includes(w));
  });
}
