// 祖瑪試煉 core data: save (with v1 migration), talent chain, chapters, path.
// The live simulation lives in App.tsx; everything here is deterministic data.

export const SAVE_KEY = "wang-ye-you-xi-save-v1";

/** Shooter appearance chosen in the menu: elf and archer shoot
 *  arrows, soldier and gunner fire bullets, swordsman slashes
 *  crescent sword-qi of the same width. */
export type ArcherSkin = "elf" | "archer" | "soldier" | "swordsman" | "gunner";

export const ARCHER_SKIN_INFO: Record<
  ArcherSkin,
  { name: string; tag: string; desc: string; projectile: "arrow" | "bullet" | "sword" }
> = {
  elf: {
    name: "精靈射手",
    tag: "造型 1",
    desc: "金髮精靈弓箭手，青色發光箭",
    projectile: "arrow",
  },
  archer: {
    name: "弓箭手",
    tag: "造型 2",
    desc: "棕髮紅頭巾女弓箭手（長外套、箭袋），背面拉弓逐幀動畫，射青色發光箭",
    projectile: "arrow",
  },
  soldier: {
    name: "特種兵",
    tag: "造型 3",
    desc: "迷彩特種兵（頭盔、戰術背心、步槍），舉槍連射子彈（槍口火光＋煙霧＋退殼）",
    projectile: "bullet",
  },
  swordsman: {
    name: "劍客",
    tag: "造型 4",
    desc: "黑髮斗笠劍客（紅圍巾、背斗笠），揮刀砍出月牙劍氣（寬度與箭相同）",
    projectile: "sword",
  },
  gunner: {
    name: "槍手",
    tag: "造型 5",
    desc: "紅髮槍手（長外套、紅圍巾），舉槍射子彈（槍口火光＋煙霧＋退殼）",
    projectile: "bullet",
  },
};

/** Elemental arrow chosen 1-of-3 once the talent level unlocks it. */
export type ElementKind = "explosion" | "lightning" | "freeze";

/** Talent level that unlocks the elemental arrow choice (and steel snakes). */
export const ELEMENT_UNLOCK_TALENT = 12;
/** One elemental arrow every this many volleys: 4 normal volleys, then the
 *  5th volley also fires the elemental arrow. Normal arrows keep firing as
 *  usual; the elemental arrow never pierces. */
export const ELEMENT_EVERY_VOLLEYS = 5;
/** Explosion splash radius in world units (about a 3x3 grid around the
 *  impact: the row above/below is 64 away, far left/right is out of range). */
export const EXPLOSION_RADIUS = 78;
/** Explosion splash damage as a multiple of the current attack. */
export const EXPLOSION_SPLASH_MULT = 1.0;
/** Lightning damage to every on-field section, as a multiple of attack.
 *  Deliberately less per target than the explosion splash. */
export const LIGHTNING_MULT = 0.35;
/** A frozen section stops for this long and blocks the sections behind it. */
export const FREEZE_SECONDS = 1;
/** After thawing, a section cannot be frozen again for this long, so the
 *  every-5-volleys freeze cannot lock the snake in place permanently. */
export const FREEZE_IMMUNE_SECONDS = 4;
/** Steel section HP as a multiple of the attack expected when it is
 *  reached: only a few elemental hits, far thinner than a normal section,
 *  because normal arrows are blocked by it. */
export const STEEL_HP_ATTACK_MULT = 4;

/** Talent level that unlocks the piercing arrow (node 17 in the chain).
 *  Once it is owned, demon sections start appearing in every chapter. */
export const PIERCE_UNLOCK_TALENT = 17;
/** Demon sections are thicker than normal ones: their HP is multiplied
 *  by this, then the whole chain is rescaled back near the chapter
 *  target (see buildChapterLayout) so the demon reads as a thick
 *  section without inflating the chapter's total HP. */
export const DEMON_HP_MULT = 1.7;
/** Demons are kept rare: never more than this fraction of the chapter's
 *  sections (the layout picks about 1 in 7, capped at 1 in 5). */
export const DEMON_MAX_FRACTION = 1 / 5;
/** A demon telegraphs its fireball for this long (dashed vertical line
 *  locked on the column it will fall down) before launching, so the
 *  player can dodge out of the column. */
export const FIREBALL_CHARGE_SECONDS = 0.65;
/** Fireball fall speed in world units/s: straight down, no homing. From
 *  a middle row that gives roughly a second to move out of the column. */
export const FIREBALL_SPEED = 300;
/** Seconds between one demon's shots (random in this range, staggered
 *  per demon so several demons do not volley in sync). */
export const FIREBALL_INTERVAL_MIN = 4.0;
export const FIREBALL_INTERVAL_MAX = 5.6;

/** Rare demon stage: the chapter after every three chapters (4, 7, 10…)
 *  rolls once at this chance. Every non-steel section becomes a demon,
 *  the battlefield turns into hell, and a first clear pays the final
 *  star reward multiplied by DEMON_STAGE_REWARD_MULT. The roll for the
 *  current frontier chapter is kept in the save, so failing and
 *  retrying the same chapter keeps the same result instead of letting
 *  the player re-roll until it triggers; the next candidate chapter
 *  rolls again. */
export const DEMON_STAGE_CHANCE = 0.5;
export const DEMON_STAGE_REWARD_MULT = 1.5;
export function isDemonStageChapter(chapter: number): boolean {
  return chapter > 1 && (chapter - 1) % 3 === 0;
}

export const ELEMENT_INFO: Record<
  ElementKind,
  { name: string; icon: string; color: string; desc: string }
> = {
  explosion: {
    name: "爆炸箭",
    icon: "💥",
    color: "#ff7a1a",
    desc: "每5輪射擊額外射出，命中爆炸，九宮格範圍內的蛇段都掉血（左右太遠的打不到）",
  },
  lightning: {
    name: "閃電箭",
    icon: "⚡",
    color: "#b26bff",
    desc: "每5輪射擊額外射出，命中後當前場上全部蛇段都被電到，單段扣血比爆炸箭少",
  },
  freeze: {
    name: "冰凍箭",
    icon: "❄️",
    color: "#4fc3f7",
    desc: "每5輪射擊額外射出，命中的蛇段冰凍1秒並擋住後面行進的蛇；鋼鐵蛇被冰凍時普通箭可以傷它",
  },
};

export interface SaveData {
  version: 2;
  /** 星星: talent currency, 20 per talent level (as in the reference). */
  stars: number;
  /** Talent level owned (0 = none, nodes unlock strictly in order). */
  talent: number;
  /** Endless attack nodes bought after level 40. */
  endless: number;
  highestUnlocked: number;
  selectedChapter: number;
  sound: boolean;
  /** Background music on/off, separate from sound effects. */
  music: boolean;
  /** Which archer appearance the squad uses. */
  archerSkin: ArcherSkin;
  /** Elemental arrow chosen 1-of-3 after the unlock level; null = not
   *  chosen yet (or not unlocked). Only one is ever active. */
  element: ElementKind | null;
  /** Candidate chapter (4, 7, 10…) whose rare demon-stage roll has
   *  already been made for the current frontier; 0 = none yet. */
  demonStageRollChapter: number;
  /** Whether that saved roll triggered the demon stage. */
  demonStageActive: boolean;
  stats: { wins: number; fails: number; kills: number; plays: number };
  updatedAt: number;
}

export const defaultSave: SaveData = {
  version: 2,
  stars: 0,
  talent: 0,
  endless: 0,
  highestUnlocked: 1,
  selectedChapter: 1,
  sound: true,
  music: true,
  archerSkin: "elf",
  element: null,
  demonStageRollChapter: 0,
  demonStageActive: false,
  stats: { wins: 0, fails: 0, kills: 0, plays: 0 },
  updatedAt: 0,
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeSave(raw: unknown): SaveData {
  if (!raw || typeof raw !== "object") return { ...defaultSave, stats: { ...defaultSave.stats } };
  const r = raw as Record<string, unknown>;
  const statsRaw =
    r.stats && typeof r.stats === "object" ? (r.stats as Record<string, unknown>) : {};
  const highestUnlocked = clampInt(r.highestUnlocked, 1, 999, 1);
  // v1 migration: 能力點數 -> 星星, owned ladder nodes -> talent levels,
  // selectedLevel -> selectedChapter. Progress is kept, not reset.
  const isV1 = r.version !== 2;
  return {
    version: 2,
    stars: clampInt(isV1 ? r.points : r.stars, 0, 999999, 0),
    talent: clampInt(isV1 ? r.owned : r.talent, 0, TALENTS.length, 0),
    endless: clampInt(r.endless, 0, 999, 0),
    highestUnlocked,
    selectedChapter: clampInt(
      isV1 ? r.selectedLevel : r.selectedChapter,
      1,
      highestUnlocked,
      1,
    ),
    sound: r.sound !== false,
    music: r.music !== false,
    archerSkin:
      r.archerSkin === "archer" ||
      r.archerSkin === "soldier" ||
      r.archerSkin === "swordsman" ||
      r.archerSkin === "gunner"
        ? r.archerSkin
        : r.archerSkin === "ro"
          ? "archer"
          : r.archerSkin === "hunter" || r.archerSkin === "forest"
            ? "soldier"
            : r.archerSkin === "sniper" || r.archerSkin === "desert"
              ? "swordsman"
              : "elf",
    element:
      r.element === "explosion" || r.element === "lightning" || r.element === "freeze"
        ? r.element
        : null,
    demonStageRollChapter: clampInt(r.demonStageRollChapter, 0, 999, 0),
    demonStageActive: r.demonStageActive === true,
    stats: {
      wins: clampInt(statsRaw.wins, 0, 999999, 0),
      fails: clampInt(statsRaw.fails, 0, 999999, 0),
      kills: clampInt(statsRaw.kills, 0, 9999999, 0),
      plays: clampInt(statsRaw.plays, 0, 999999, 0),
    },
    updatedAt: clampInt(r.updatedAt, 0, Number.MAX_SAFE_INTEGER, 0),
  };
}

export function loadSave(): SaveData {
  try {
    const text = window.localStorage.getItem(SAVE_KEY);
    if (!text) return sanitizeSave(null);
    return sanitizeSave(JSON.parse(text));
  } catch {
    return sanitizeSave(null);
  }
}

export function persistSave(save: SaveData): boolean {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function encodeSave(save: SaveData): string {
  const bytes = new TextEncoder().encode(JSON.stringify(save));
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

export function decodeSave(code: string): SaveData | null {
  try {
    const binary = atob(code.trim());
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== "object") return null;
    return sanitizeSave(parsed);
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- talent chain
// Exactly the chain shown in the reference video, levels 1-40, then endless.

export type TalentKind = "attack" | "arrows" | "squad" | "pierceUnlock" | "pierceUp";

export interface TalentNode {
  level: number;
  name: string;
  kind: TalentKind;
  value: number;
  special: boolean;
}

const atk = (level: number, value: number): TalentNode => ({
  level,
  name: `莉亞的攻擊力 +${value}`,
  kind: "attack",
  value,
  special: value >= 10,
});
const arrows = (level: number): TalentNode => ({
  level,
  name: "箭矢數量 +1",
  kind: "arrows",
  value: 1,
  special: true,
});
const squad = (level: number): TalentNode => ({
  level,
  name: "小隊數量 +1",
  kind: "squad",
  value: 1,
  special: true,
});
const pierceUp = (level: number): TalentNode => ({
  level,
  name: "貫穿之箭等級提升",
  kind: "pierceUp",
  value: 1,
  special: true,
});

export const TALENTS: TalentNode[] = [
  atk(1, 1), atk(2, 1), atk(3, 1), arrows(4), atk(5, 1), atk(6, 1), atk(7, 1),
  squad(8), atk(9, 1), atk(10, 1), atk(11, 1), arrows(12), atk(13, 1), squad(14),
  atk(15, 1), atk(16, 1),
  { level: 17, name: "莉亞解鎖貫穿之箭", kind: "pierceUnlock", value: 1, special: true },
  atk(18, 1), atk(19, 1), arrows(20), atk(21, 1), atk(22, 1), pierceUp(23),
  atk(24, 2), atk(25, 2), atk(26, 2), arrows(27), atk(28, 2), atk(29, 10),
  atk(30, 2), atk(31, 2), atk(32, 15), atk(33, 2), atk(34, 2), atk(35, 2),
  pierceUp(36), atk(37, 2), atk(38, 2), atk(39, 2), pierceUp(40),
];

export const TALENT_COST = 20;

export interface TeamStats {
  /** Flat damage per arrow before the in-run gate bonus. */
  attack: number;
  fireRate: number; // volleys per second
  members: number;
  arrowsPerMember: number;
  pierce: number; // extra sections an arrow passes through (normal arrows
  // only: the elemental arrow never pierces, and steel sections stop even
  // piercing normal arrows)
  arrowSpeed: number;
  /** Active elemental arrow, or null before the unlock / before choosing. */
  element: ElementKind | null;
}

export function computeStats(
  talent: number,
  endless: number,
  element: ElementKind | null = null,
): TeamStats {
  const stats: TeamStats = {
    attack: 1,
    // Measured from the reference video: one volley every ~0.267s.
    fireRate: 3.75,
    members: 1,
    arrowsPerMember: 1,
    pierce: 0,
    arrowSpeed: 1550,
    element: talent >= ELEMENT_UNLOCK_TALENT ? element : null,
  };
  for (let i = 0; i < Math.min(talent, TALENTS.length); i += 1) {
    const node = TALENTS[i];
    if (!node) continue;
    switch (node.kind) {
      case "attack":
        stats.attack += node.value;
        break;
      case "arrows":
        stats.arrowsPerMember += 1;
        break;
      case "squad":
        stats.members += 1;
        break;
      case "pierceUnlock":
      case "pierceUp":
        stats.pierce += 1;
        break;
    }
  }
  stats.attack += endless * 2;
  return stats;
}

// ---------------------------------------------------------------- chapters

export interface ChapterInfo {
  chapter: number;
  /** Sections in the chapter's one continuous snake chain, head to tail. */
  totalSections: number;
  /** Target HP of the front (head-end) section before per-run randomness. */
  baseHp: number;
  /** Target HP of the whole chain before per-run randomness. */
  totalHp: number;
  speed: number;
  /** Stars paid on the chapter's first clear only (replays/failures: 0). */
  winStars: number;
  /** Extra stars on the first clear, on top of winStars. */
  firstClearBonus: number;
}

/**
 * The team a player is expected to bring into a chapter: the stars from
 * first-clearing every earlier chapter (win + first-clear + milestones),
 * spent on the talent chain. Stars are paid only on a chapter's first
 * clear (replays and failures pay nothing), so this is also the most a
 * player can have earned by now; skipping talent upgrades makes a
 * chapter harder, while chapter-to-chapter difficulty keeps rising even
 * across the big talent jumps (extra arrows, squad members, pierce).
 */
export function expectedStatsForChapter(chapter: number): TeamStats {
  const cleared = Math.max(0, chapter - 1);
  let stars = cleared * 22 + cleared * chapter;
  for (const milestone of MILESTONES) {
    if (milestone < chapter) stars += MILESTONE_STARS;
  }
  const levels = Math.floor(stars / TALENT_COST);
  // Past the unlock level the player is expected to have picked an
  // elemental arrow, so chapter HP (and the steel sections that come
  // with it) is tuned assuming one is active.
  return computeStats(
    Math.min(TALENTS.length, levels),
    Math.max(0, levels - TALENTS.length),
    levels >= ELEMENT_UNLOCK_TALENT ? "explosion" : null,
  );
}

/**
 * Expected attack gained per section killed from dropped + balls: about
 * 42% of sections carry a green ball averaging +3.5, most of them caught,
 * minus the occasional red ball clipped on the way down. HP is tuned with a
 * slightly conservative 0.95 so a player who catches well is rewarded with
 * a faster clear, while missing a few greens does not make the tail
 * unkillable.
 */
const EXPECTED_BONUS_PER_KILL = 0.95;

/**
 * Overall section-HP multiplier (+35%). Raised after playtesting showed
 * the snake being wiped out before it ever broke through the middle
 * rows: simulated auto-play at this multiplier has the head regularly
 * pushing into the middle rows and beyond before the chain is
 * destroyed, while a player who keeps catching + balls (the snowball
 * the HP ramp assumes) can still clear the chapter. Much higher and
 * mid chapters became near-unclearable in simulation, which would
 * soft-lock progression since stars cannot be farmed.
 */
export const HP_MULTIPLIER = 1.35;

/**
 * Snake speed measured from the reference video (chapter 7, 1080px wide):
 * a mounted + ball advances ~170px every 0.5s along the road, i.e.
 * ~340px/s = 31.5% of the screen width per second. Scaled into this
 * 420-unit-wide world that is 340 * 420 / 1080 ≈ 132 units/s, the same
 * in every chapter, as in the video. Body diameter in the video is a
 * fixed ~123px (11.4% of width ≈ 48 world units) and the +- balls a
 * fixed ~88px (≈34 units); App.tsx draws to those proportions.
 */
export const SNAKE_SPEED = 132;
/** Arc position of the head when a chapter starts. */
export const HEAD_START_S = 1000;
/**
 * Gap left between the retreating front part and the part behind it,
 * measured like the inter-snake gap in the video (~one body diameter of
 * clear road). Killing a middle section makes the part ahead slide back
 * toward the part behind, but it stops with this gap instead of
 * reconnecting into one chain.
 */
export const RETREAT_GAP = 64;
/** Average section length (7 balls at 22 spacing), for time budgeting. */
const AVG_SECTION_LEN = 154;

/**
 * Target HP of section `index` (0 = head end, last = tail) before per-run
 * randomness. This is the core of the balance: HP climbs along the chain
 * in step with the attack the player is expected to have snowballed from
 * dropped + balls by the time that section is being shot, plus a further
 * tail-pressure factor so rear sections take ~55% longer to kill than the
 * front even after the + balls are accounted for. Without this ramp the
 * back half of the snake melted in under a second per section.
 */
function sectionTargetHp(chapter: number, index: number, totalSections: number): number {
  const expected = expectedStatsForChapter(chapter);
  // Damage per second per point of attack: every arrow of every member at
  // the reference volley rate, ~95% of arrows connecting (the body is
  // video-sized now, so a well-aimed column rarely misses), pierce arrows
  // usually finding a second section in the same column.
  const dpsPerAttack =
    expected.members *
    expected.arrowsPerMember *
    expected.fireRate *
    0.95 *
    (1 + 0.55 * expected.pierce);
  // At the video's snake speed the time budget is the head's run to the
  // fail line plus the breathing room each kill buys when the front part
  // retreats (section length minus the gap it stops at). HP is tuned a
  // little past that nominal budget (simulated auto-play showed killing
  // middle sections keeps the head pinned near the start, so the nominal
  // budget understates the real one): chapter 1 at ~98% of budget,
  // rising to ~112% in later chapters, so chapters get harder even
  // though the snake speed itself stays at the video's.
  const travelSeconds = (FAIL_S - HEAD_START_S) / SNAKE_SPEED;
  const retreatSeconds =
    ((totalSections - 1) * (AVG_SECTION_LEN - RETREAT_GAP)) / SNAKE_SPEED;
  const budgetFraction = Math.min(1.12, 0.96 + chapter * 0.02);
  const targetClearSeconds = (travelSeconds + retreatSeconds) * budgetFraction;
  const baseTtk = targetClearSeconds / (totalSections * 1.275);
  const tailPressure = 1 + 0.55 * (totalSections <= 1 ? 0 : index / (totalSections - 1));
  const expectedAttack = expected.attack + EXPECTED_BONUS_PER_KILL * index;
  // Playtesting: the snake died before ever breaking through the middle
  // rows, so section HP is raised across the board (HP_MULTIPLIER). The
  // elemental arrow adds damage / control past its unlock level, partly
  // offset by steel sections blocking normal arrows, hence the smaller
  // extra factor when an element is expected.
  const elementFactor = expected.element ? 1.04 : 1;
  return expectedAttack * dpsPerAttack * baseTtk * tailPressure * HP_MULTIPLIER * elementFactor;
}

export function chapterInfo(chapter: number): ChapterInfo {
  // Fewer, thicker sections than the old slow-snake tuning: at the
  // video's speed a 48-section chain could not be killed before the
  // head crossed the line. Chapter 7 fields 24 sections, close to the
  // ~20 visible in the reference footage.
  const totalSections = Math.min(36, 10 + chapter * 2);
  let totalHp = 0;
  for (let i = 0; i < totalSections; i += 1) {
    totalHp += sectionTargetHp(chapter, i, totalSections);
  }
  return {
    chapter,
    totalSections,
    baseHp: Math.round(sectionTargetHp(chapter, 0, totalSections)),
    totalHp: Math.round(totalHp),
    speed: SNAKE_SPEED,
    winStars: 12 + chapter * 2,
    firstClearBonus: 10,
  };
}

// ------------------------------------------------------- per-run randomness
// Every attempt at a chapter re-rolls the distribution: which sections are
// thick or thin, which sections carry a +- ball, where on the body it
// rides, and what value it has. The totals are held near the chapter's
// target (total HP within +-4%, green/red value budgets within +-8%), so
// replaying the same chapter is a similar fight with a different layout,
// never the identical snake twice.

export interface ChapterLayout {
  /** HP per section, head to tail. Steel sections carry far less HP. */
  hp: number[];
  /** +- balls: carrier section index (never the tail-most) and value. */
  gates: Array<{ carrierIndex: number; value: number }>;
  /** Indices of steel sections: normal arrows are blocked by them (and
   *  cannot pierce through), only the elemental arrow hurts them, except
   *  while frozen, when normal arrows can damage them too. Empty before
   *  the elemental arrow is unlocked and chosen. */
  steelIndices: number[];
  /** Indices of demon sections: thicker HP, and each one periodically
   *  charges and drops a fireball straight down its column. Getting hit
   *  costs attack, escalating -1, -2, -3... across all demons in the
   *  run. Normally empty before the piercing arrow is unlocked and
   *  never more than DEMON_MAX_FRACTION of the chapter's sections; in
   *  a rare demon stage every non-steel section is listed. */
  demonIndices: number[];
  totalHp: number;
  greenTotal: number;
  redTotal: number;
}

/** Split a value budget into `count` random values within [min, max]. */
function distributeBudget(
  count: number,
  budget: number,
  min: number,
  max: number,
  rng: () => number,
): number[] {
  const values = Array.from({ length: count }, () => min);
  let remaining = Math.max(0, Math.min(count * max, budget) - count * min);
  while (remaining > 0) {
    const open = values
      .map((value, i) => (value < max ? i : -1))
      .filter((i) => i >= 0);
    if (open.length === 0) break;
    const pick = open[Math.floor(rng() * open.length)] ?? 0;
    values[pick] = (values[pick] ?? min) + 1;
    remaining -= 1;
  }
  return values;
}

export function buildChapterLayout(
  chapter: number,
  rng: () => number,
  steelEnabled = false,
  demonEnabled = false,
  demonStage = false,
): ChapterLayout {
  const info = chapterInfo(chapter);
  const total = info.totalSections;

  // HP: random thickness per section (occasional elite section), then
  // rescaled so the chain total stays at the chapter target +-4%.
  const weights: number[] = [];
  for (let i = 0; i < total; i += 1) {
    let variation = Math.exp((rng() * 2 - 1) * 0.22);
    if (rng() < 0.08) variation *= 1.45;
    weights.push(sectionTargetHp(chapter, i, total) * variation);
  }
  const weightSum = weights.reduce((sum, w) => sum + w, 0);
  const hpTarget = info.totalHp * (0.96 + rng() * 0.08);
  const hp = weights.map((w) => Math.max(3, Math.round((w / weightSum) * hpTarget)));

  // Steel sections appear once the elemental arrow is unlocked and
  // chosen. A few per chapter, spaced apart and never among the first
  // sections, so the player always has room to charge the elemental
  // arrow. Their HP is only a few elemental hits (STEEL_HP_ATTACK_MULT
  // times the attack expected at that point of the chain), far thinner
  // than a normal section, because normal arrows cannot hurt them.
  const steelIndices: number[] = [];
  if (steelEnabled) {
    const steelCount = Math.max(2, Math.min(4, Math.round(total * 0.14)));
    let guard = 0;
    while (steelIndices.length < steelCount && guard < 200) {
      guard += 1;
      const idx = 3 + Math.floor(rng() * Math.max(1, total - 5));
      if (idx >= total - 1) continue;
      if (steelIndices.some((s) => Math.abs(s - idx) < 4)) continue;
      steelIndices.push(idx);
    }
    steelIndices.sort((a, b) => a - b);
  }

  // Demon sections appear once the piercing arrow is unlocked. Kept
  // rare (about 1 in 7 sections, never more than DEMON_MAX_FRACTION =
  // 1 in 5 of the chapter), spaced apart, never steel, and never among
  // the first sections or the tail-most one, so the player always has
  // room to react to the first fireball. Their HP is multiplied by
  // DEMON_HP_MULT, then the whole chain is rescaled to just under the
  // chapter target: the demon stays much thicker than its neighbours,
  // but the total HP does not grow, which offsets the attack the
  // player may lose to fireball hits (stars cannot be farmed, so an
  // HP spike here could soft-lock progression).
  // In a rare demon stage the whole chain turns: every section except
  // the steel ones is a demon, head and tail included, even before
  // the piercing arrow would normally introduce them. The same
  // multiply-and-rescale keeps the chapter's total HP at its normal
  // target, so the extra difficulty is the fireballs, not a thicker
  // wall of HP on top of them.
  const demonIndices: number[] = [];
  if (demonStage) {
    for (let i = 0; i < total; i += 1) {
      if (!steelIndices.includes(i)) demonIndices.push(i);
    }
  } else if (demonEnabled) {
    const demonCount = Math.min(
      Math.floor(total * DEMON_MAX_FRACTION),
      Math.max(1, Math.floor(total / 7)),
    );
    let guard = 0;
    while (demonIndices.length < demonCount && guard < 300) {
      guard += 1;
      const idx = 3 + Math.floor(rng() * Math.max(1, total - 4));
      if (idx >= total - 1) continue;
      if (steelIndices.includes(idx)) continue;
      if (demonIndices.some((d) => Math.abs(d - idx) < 3)) continue;
      demonIndices.push(idx);
    }
    demonIndices.sort((a, b) => a - b);
  }
  if (demonIndices.length > 0) {
    for (const idx of demonIndices) {
      hp[idx] = Math.max(3, Math.round((hp[idx] ?? 3) * DEMON_HP_MULT));
    }
    const sum = hp.reduce((acc, value) => acc + value, 0);
    const scale = (hpTarget * 0.97) / Math.max(1, sum);
    for (let i = 0; i < hp.length; i += 1) {
      hp[i] = Math.max(3, Math.round((hp[i] ?? 3) * scale));
    }
  }

  // Steel HP cap, applied after any demon rescale so steel stays thin.
  if (steelIndices.length > 0) {
    const expected = expectedStatsForChapter(chapter);
    for (const idx of steelIndices) {
      const expectedAttack = expected.attack + EXPECTED_BONUS_PER_KILL * idx;
      hp[idx] = Math.max(
        3,
        Math.min(hp[idx] ?? 3, Math.round(expectedAttack * STEEL_HP_ATTACK_MULT)),
      );
    }
  }

  // +- balls. Counts jitter by at most one; value budgets stay near the
  // chapter norm (green averages +3.5, red averages -5.5, as before).
  const eligible = total - 1; // never the tail-most section
  const jitter = () => (rng() < 0.35 ? (rng() < 0.5 ? -1 : 1) : 0);
  const greenCount = Math.max(1, Math.min(eligible, Math.round(eligible * 0.42) + jitter()));
  const redCount = Math.max(
    0,
    Math.min(eligible - greenCount, Math.round(eligible * 0.16) + jitter()),
  );

  // Green carriers are stratified along the chain (one random pick per
  // slice) so the + balls the HP ramp assumes can never all cluster at the
  // tail and starve the early fight; the exact carrier is still random.
  const greenCarriers: number[] = [];
  for (let g = 0; g < greenCount; g += 1) {
    const start = Math.floor((g * eligible) / greenCount);
    const end = Math.max(start + 1, Math.floor(((g + 1) * eligible) / greenCount));
    greenCarriers.push(start + Math.floor(rng() * (end - start)));
  }
  // Red carriers: random remaining sections, kept out of the first few so
  // a red drop cannot punish the player before any + ball has fallen.
  const redPool: number[] = [];
  for (let i = Math.min(3, eligible); i < eligible; i += 1) {
    if (!greenCarriers.includes(i)) redPool.push(i);
  }
  for (let i = redPool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const a = redPool[i] ?? 0;
    redPool[i] = redPool[j] ?? 0;
    redPool[j] = a;
  }
  const redCarriers = redPool.slice(0, redCount);

  // Budgets come from the chapter's nominal counts, not the jittered
  // counts, so one extra ball means smaller values rather than a bigger
  // total: the +/- totals stay near-identical between attempts.
  const greenBudget = Math.round(eligible * 0.42 * 3.5 * (0.94 + rng() * 0.12));
  const greenValues = distributeBudget(greenCount, greenBudget, 1, 6, rng);
  const redBudget = Math.round(eligible * 0.16 * 5.5 * (0.94 + rng() * 0.12));
  const redValues = distributeBudget(redCount, redBudget, 3, 8, rng);

  const gates: ChapterLayout["gates"] = [
    ...greenCarriers.map((carrierIndex, i) => ({
      carrierIndex,
      value: greenValues[i] ?? 1,
    })),
    ...redCarriers.map((carrierIndex, i) => ({
      carrierIndex,
      value: -(redValues[i] ?? 3),
    })),
  ];

  return {
    hp,
    gates,
    steelIndices,
    demonIndices,
    totalHp: hp.reduce((sum, value) => sum + value, 0),
    greenTotal: greenValues.reduce((sum, value) => sum + value, 0),
    redTotal: redValues.reduce((sum, value) => sum + value, 0),
  };
}

/** Milestone chapters on the home reward track; first clear pays bonus stars. */
export const MILESTONES = [2, 4, 6, 8, 10, 14, 18, 24, 30, 40];
export const MILESTONE_STARS = 20;

// -------------------------------------------------------------------- path

export const WORLD_W = 420;
export const WORLD_H = 760;

// Long S road: eight horizontal rows, then the final vertical drop past the
// red line toward the archer, matching the reference layout. The road
// spans x=38..382 (82% of the width, as in the video: 95..985 of 1080)
// so the bigger video-sized snake body fits the turns.
export const PATH_POINTS: ReadonlyArray<readonly [number, number]> = [
  [ -40, 64],
  [382, 64],
  [382, 128],
  [38, 128],
  [38, 192],
  [382, 192],
  [382, 256],
  [38, 256],
  [38, 320],
  [382, 320],
  [382, 384],
  [38, 384],
  [38, 448],
  [382, 448],
  [382, 512],
  [210, 512],
  [210, 800],
];

interface PathSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
  start: number;
}

const SEGMENTS: PathSegment[] = [];
let totalLength = 0;
for (let i = 0; i < PATH_POINTS.length - 1; i += 1) {
  const a = PATH_POINTS[i];
  const b = PATH_POINTS[i + 1];
  if (!a || !b) continue;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  SEGMENTS.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], length, start: totalLength });
  totalLength += length;
}

export const PATH_LENGTH = totalLength;
/** A head crossing this arc length (the red line) loses the chapter. */
export const FAIL_S = PATH_LENGTH - 190;

export interface PathPos {
  x: number;
  y: number;
  angle: number;
}

export function pointAt(s: number): PathPos {
  const clamped = Math.max(0, Math.min(totalLength, s));
  for (const seg of SEGMENTS) {
    if (clamped <= seg.start + seg.length || seg === SEGMENTS[SEGMENTS.length - 1]) {
      const t = seg.length === 0 ? 0 : (clamped - seg.start) / seg.length;
      return {
        x: seg.x1 + (seg.x2 - seg.x1) * t,
        y: seg.y1 + (seg.y2 - seg.y1) * t,
        angle: Math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1),
      };
    }
  }
  const last = PATH_POINTS[PATH_POINTS.length - 1] ?? [210, 800];
  return { x: last[0], y: last[1], angle: Math.PI / 2 };
}

// Snake section colours cycle red / blue / yellow like the reference, with a
// matching head tint per snake.
export const SECTION_COLORS: ReadonlyArray<{ body: string; dark: string; light: string }> = [
  { body: "#f43f4e", dark: "#c81e3a", light: "#fb8a94" },
  { body: "#2fb9e8", dark: "#1593c4", light: "#8fe0f7" },
  { body: "#ffd23e", dark: "#eda90c", light: "#ffe98a" },
];

export const HEAD_COLORS: ReadonlyArray<{ body: string; crest: string; eye: string }> = [
  { body: "#f43f4e", crest: "#ffd23e", eye: "#7ee787" },
  { body: "#2fb9e8", crest: "#f43f4e", eye: "#ff5d73" },
  { body: "#ffd23e", crest: "#f43f4e", eye: "#222222" },
  { body: "#a855f7", crest: "#ffd23e", eye: "#7ee787" },
  { body: "#22c55e", crest: "#ffd23e", eye: "#ff5d73" },
];

let runCounter = 0;

/**
 * Fresh RNG for every attempt: replaying a chapter re-rolls the HP
 * distribution and the +- ball carriers/values instead of repeating the
 * identical snake. Totals are normalized in buildChapterLayout, so the
 * fight stays a similar difficulty with a different layout.
 */
export function runRng(): () => number {
  runCounter += 1;
  let seed =
    (Math.floor(Math.random() * 4294967296) ^
      Date.now() ^
      Math.imul(runCounter, 2654435761)) >>>
    0;
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
