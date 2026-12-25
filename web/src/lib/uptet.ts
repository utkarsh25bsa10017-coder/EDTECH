/**
 * What the UPTET packs really hold. Must match content/papers/uptet when this
 * goes live: `python3 pipeline/uptet.py --check` compares these numbers with the papers.
 */
export const UPTET = {
  /** Full mocks per paper (Paper I and Paper II each). */
  mocks: 15,
  /** Most-probable sets; each set is one Paper I and one Paper II. */
  probable: 5,
  /** Subject tests of 30 questions. */
  sectional: 27,
  /** Papers of 150 made only from mock questions. */
  revision: 6,
  /** Topic-wise questions that are in no mock, set or test. */
  practice: 5950,
} as const;
