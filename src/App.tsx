import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  ARCHER_SKIN_INFO,
  DEMON_STAGE_CHANCE,
  DEMON_STAGE_REWARD_MULT,
  ELEMENT_EVERY_VOLLEYS,
  ELEMENT_INFO,
  ELEMENT_UNLOCK_TALENT,
  EXPLOSION_RADIUS,
  FIREBALL_CHARGE_SECONDS,
  FIREBALL_INTERVAL_MAX,
  FIREBALL_INTERVAL_MIN,
  FIREBALL_SPEED,
  EXPLOSION_SPLASH_MULT,
  FAIL_S,
  FREEZE_IMMUNE_SECONDS,
  FREEZE_SECONDS,
  LIGHTNING_MULT,
  HEAD_COLORS,
  HEAD_START_S,
  RETREAT_GAP,
  MILESTONES,
  MILESTONE_STARS,
  PATH_LENGTH,
  PATH_POINTS,
  PIERCE_UNLOCK_TALENT,
  SECTION_COLORS,
  TALENTS,
  TALENT_COST,
  WORLD_H,
  WORLD_W,
  buildChapterLayout,
  chapterInfo,
  computeStats,
  isDemonStageChapter,
  decodeSave,
  encodeSave,
  loadSave,
  persistSave,
  pointAt,
  runRng,
  type ArcherSkin,
  type ElementKind,
  type SaveData,
  type TeamStats,
} from "./game";
import { gameAudio } from "./audio";
import {
  archerBodyUrl,
  archerBowUrl,
  arrowUrl,
  archerUrl,
  soldierUrl,
  swordsmanUrl,
  gunnerUrl,
} from "./sprites";

/** Standalone (GitHub Pages) replacement for the Muse shell's top scrim:
 *  just reserves the device safe-area inset at the top of each screen. */
function SafeAreaTopScrim() {
  return (
    <div
      aria-hidden="true"
      className="shrink-0"
      style={{ height: "env(safe-area-inset-top, 0px)" }}
    />
  );
}

// Archer sprite cut from the player's reference art (blonde elf archer seen
// from behind, green leaf skirt, brown bow overhead) with the white
// background and the baked-in arrows removed. Body and bow are separate
// layers of the same 328x356 frame so the bow can flex and the string can
// be drawn dynamically for the draw/release animation; the glowing cyan
// arrow is cut from the same art. Until the images load, the old vector
// archer/arrow drawing is used as a fallback.
function loadSprite(url: string): HTMLImageElement {
  const img = new Image();
  img.src = url;
  return img;
}
const archerBodyImg = loadSprite(archerBodyUrl);
const archerBowImg = loadSprite(archerBowUrl);
const arrowImg = loadSprite(arrowUrl);
const spriteReady = (img: HTMLImageElement): boolean => img.complete && img.naturalWidth > 0;
/** Sprite frame aspect (height / width) shared by the body and bow layers. */
const ARCHER_ASPECT = 356 / 328;

// Bow skin (archer), back view. The archer
// sheet is the player's own 18-frame sprite sheet (brown hair, red
// headband and scarf, long coat, back view) with the white background
// cut out offline, feet re-anchored per frame, and the arrows she had
// already shot plus their flash/spark effects removed - only her draw
// motion remains (the nocked arrow at full draw stays; the game's own
// cyan arrow is what flies). Cells 0-17 are the full cycle (idle ->
// reach for an arrow -> nock -> draw -> release at frame 8 -> follow
// through -> lower the bow), cells 18-20 standby idle.
const archerImg = loadSprite(archerUrl);

// Gunner skin: the player's own 18-frame sprite sheet (red hair, long
// coat, red scarf, back view), white background cut out offline and
// each frame re-anchored on her feet. Frames 0-5 raise the pistol,
// 6-8 fire (muzzle flash), 9-12 smoke, 13-17 lower it back to idle.
const gunnerImg = loadSprite(gunnerUrl);

// Soldier skin (replaces the old hunter): the player's own 18-frame
// sprite sheet (camo uniform, helmet, tactical vest, assault rifle),
// white background cut out offline, feet re-anchored per frame, the
// detached smoke puffs and ejected casings kept with their frames.
// Frames 0-5 raise the rifle, 6-8 fire (muzzle flash), 9-12 smoke,
// 13-17 lower it back to idle. She fires bullets like the gunner.
const soldierImg = loadSprite(soldierUrl);

// Swordsman skin (replaces the old sniper): the player's own 18-frame
// sprite sheet (black ponytail, straw hat on his back, red scarf),
// white background cut out offline (pale slash arcs kept), feet
// re-anchored per frame. Frames 0-2 sword down, 3-5 raise overhead,
// 6 thrust, 7 wind down, 8-9 slash arcs, 10-11 follow through,
// 12-17 recover. He slashes crescent sword-qi, same width as an arrow.
const swordsmanImg = loadSprite(swordsmanUrl);

/** An 18-frame sheet skin's geometry (gunner / soldier / swordsman):
 *  cell size, the feet-centre origin as fractions of the cell, the
 *  hero display height of one cell (members are 14 less) chosen so
 *  the body reads the same size as the other skins in battle and in
 *  the preview cards, and the frame the volley starts on (muzzle
 *  flash / slash arc) so the animation locks to the fire rate. */
interface FrameSheet {
  img: HTMLImageElement;
  cellW: number;
  cellH: number;
  originX: number;
  originY: number;
  heroH: number;
  startFrame: number;
}
const FRAME_SHEETS: Partial<Record<ArcherSkin, FrameSheet>> = {
  gunner: {
    img: gunnerImg, cellW: 225, cellH: 219,
    originX: 69 / 225, originY: 211.5 / 219, heroH: 92, startFrame: 7,
  },
  soldier: {
    img: soldierImg, cellW: 228, cellH: 226,
    originX: 56 / 228, originY: 219 / 226, heroH: 88, startFrame: 7,
  },
  swordsman: {
    img: swordsmanImg, cellW: 244, cellH: 232,
    originX: 88 / 244, originY: 225 / 232, heroH: 88, startFrame: 8,
  },
};

/** Skins that fire bullets (gunner / soldier) instead of arrows. */
const isBulletSkin = (skin: ArcherSkin): boolean =>
  ARCHER_SKIN_INFO[skin].projectile === "bullet";
/** Projectile noun for labels: 箭 / 子彈 / 劍氣. */
const projectileLabel = (skin: ArcherSkin): string =>
  ARCHER_SKIN_INFO[skin].projectile === "bullet"
    ? "子彈"
    : ARCHER_SKIN_INFO[skin].projectile === "sword"
      ? "劍氣"
      : "箭";
/** Elemental projectile noun: 元素箭 / 元素彈 / 元素劍氣. */
const elementLabel = (skin: ArcherSkin): string =>
  ARCHER_SKIN_INFO[skin].projectile === "bullet"
    ? "元素彈"
    : ARCHER_SKIN_INFO[skin].projectile === "sword"
      ? "元素劍氣"
      : "元素箭";

interface BowSheet {
  img: HTMLImageElement;
  cellW: number;
  cellH: number;
  originX: number;
  originY: number;
  attackFrames: number;
  releaseFrame: number;
  /** Hero display height of one cell (members are 12 less); the
   *  painted archer sheet needs a taller cell to put her body at
   *  the same on-screen size as the other skins. */
  displayH?: number;
  /** Painted sheets downscale with smoothing; pixel-art sheets don't. */
  smooth?: boolean;
  /** Charge-glow centre as fractions of cell width / height. */
  glowX?: number;
  glowY?: number;
}
const BOW_SHEETS: Partial<Record<ArcherSkin, BowSheet>> = {
  archer: {
    img: archerImg, cellW: 216, cellH: 248,
    originX: 80 / 216, originY: 240 / 248, attackFrames: 18, releaseFrame: 8,
    displayH: 88, smooth: true, glowX: 0.42, glowY: 0.64,
  },
};

type Screen = "home" | "battle" | "talent" | "save";
type Phase = "idle" | "warning" | "playing" | "paused" | "finished";

// Body size from the reference video: diameter ~123px of a 1080px-wide
// screen (fixed for every section), i.e. ~48 units in this 420-wide
// world. Ball centres sit 22 apart, matching the video's scale pattern.
const BALL_R = 24;
const SPACING = 22;
const ARCHER_Y = 672;
/** How fast the front part slides back after a middle section dies,
 *  relative to where it would have been: net backward motion on screen
 *  is this minus the snake's forward speed, for ~0.35s per retreat. */
const RETREAT_SPEED = 260;

// The snake starts as ONE continuous chain of sections, head to tail,
// last section included. Each section owns the arc position `s` of its
// front ball; neighbours sit exactly one ball-spacing apart. The +-
// balls have NO hp of their own: each one is mounted on a carrier
// section's body (arrows pass straight through it and hit the snake),
// and it only drops when that carrier section is destroyed. A destroyed
// section's body simply bursts (it never drops). When a middle section
// dies, the part ahead of the break slides back toward the part behind
// but stops with a gap (RETREAT_GAP, about one body diameter of clear
// road like the inter-snake gap in the video) instead of reconnecting
// into one chain; from then on both parts advance at the same speed
// and keep that gap, like separate snakes.
interface SectionEl {
  kind: "section";
  id: number; colorIdx: number; hp: number; hpMax: number; balls: number;
  s: number; flash: number; dead: boolean;
  /** Distance this section still has to slide back after a break. */
  retreatLeft: number;
  /** Steel section: normal arrows are blocked (no damage, no piercing
   *  through); only the elemental arrow hurts it, except while frozen. */
  steel: boolean;
  /** Demon section (appears once the piercing arrow is unlocked):
   *  thicker HP, and it periodically charges a fireball that falls
   *  straight down a locked column toward the archer. */
  demon: boolean;
  /** Seconds until this demon starts charging its next fireball.
   *  Only counts down while the demon is on the field and not frozen. */
  fireCooldown: number;
  /** Seconds of charge left before the fireball launches; 0 = not
   *  charging. The column (chargeX/chargeY) is locked when the charge
   *  starts and telegraphed with a dashed line, so it can be dodged. */
  chargeLeft: number;
  chargeX: number;
  chargeY: number;
  /** Engine time until which this section is frozen in place, blocking
   *  the sections behind it. 0 = not frozen. */
  frozenUntil: number;
  /** Engine time until which this section cannot be frozen again. */
  freezeImmuneUntil: number;
}
/** A demon fireball falling straight down its locked column. It never
 *  homes: move out of the column to dodge it. */
interface Fireball {
  x: number; y: number; dead: boolean;
}
interface GateEl {
  id: number;
  /** The section carrying this ball on its body; the ball drops only
   *  when that section dies. The ball itself has no hp. */
  carrierId: number;
  /** Which ball of the carrier it rides on, counted from the front. */
  ballOffset: number;
  value: number; dead: boolean;
}
interface Snake {
  id: number; speed: number; headColor: number;
  elements: SectionEl[];
  gates: GateEl[];
}
/** A detached +- gate orb dropping down: catch green, dodge red.
 *  This is the only thing that ever drops; snake body balls never do. */
interface FallingGate {
  x: number; y: number; vy: number; value: number; life: number;
}
interface Arrow {
  x: number; y: number; pierceLeft: number; hit: Set<string>; dead: boolean;
  /** Elemental arrow kind, or null for a normal arrow. Elemental arrows
   *  fire alongside the normal volley every 5th volley and never pierce:
   *  they only affect the section they hit plus their element's area. */
  element: ElementKind | null;
  /** Projectile look: arrow, bullet (gun skins) or sword-qi crescent
   *  (swordsman, same width as the arrow). Mechanics (damage, pierce,
   *  steel blocking) are unchanged; elemental shots match the look. */
  kind: "arrow" | "bullet" | "sword";
}
/** Brass casing ejected by a gun skin on each shot. */
interface Casing {
  x: number; y: number; vx: number; vy: number;
  rot: number; vr: number; life: number; maxLife: number;
}
/** Short-lived elemental visual: explosion ring, lightning bolts, ice ring. */
interface VisualEffect {
  kind: ElementKind; x: number; y: number; life: number; maxLife: number;
  /** Lightning bolt end points (section centres) for the lightning kind. */
  bolts: Array<{ x: number; y: number }>;
}
interface Particle {
  x: number; y: number; vx: number; vy: number; life: number; maxLife: number;
  color: string; r: number;
}
interface Floater {
  x: number; y: number; text: string; color: string; life: number; maxLife: number; size: number;
}
interface Engine {
  phase: Phase; chapter: number; stats: TeamStats; snakes: Snake[]; arrows: Arrow[];
  casings: Casing[];
  particles: Particle[]; floaters: Floater[]; effects: VisualEffect[];
  fallingGates: FallingGate[]; fireballs: Fireball[];
  /** Fireballs that have hit the archer this run, across all demons.
   *  The next hit costs attack -(fireballHits + 1): -1, then -2, -3... */
  fireballHits: number;
  /** Whether this run fields demon sections (piercing arrow owned,
   *  or a rare demon stage where every non-steel section is one). */
  demonsActive: boolean;
  /** Rare demon stage: hell background, all non-steel sections are
   *  demons, first-clear reward x1.5, WARNING subtitle before play. */
  demonStage: boolean;
  /** Red flash timer after a fireball hit. */
  heroFlash: number;
  heroX: number; heroTargetX: number;
  bonus: number; plaquePulse: number; time: number; fireTimer: number;
  /** Volleys fired this run; every 5th also fires the elemental arrow. */
  volleyCount: number;
  /** Throttle for the steel "blocked" floater so volleys do not spam it. */
  clangFloaterAt: number;
  totalHp: number; dealtHp: number; sectionsKilled: number; sectionsTotal: number;
  gatesTaken: number; hudTimer: number;
}
interface Hud {
  progress: number; bonus: number; attack: number;
  sectionsKilled: number; sectionsTotal: number;
  element: ElementKind | null;
  /** Normal volleys already fired toward the next elemental arrow (0-4). */
  elementCharge: number;
  /** Demon sections are in this run (piercing arrow owned, or the
   *  rare demon stage turned the whole chain). */
  demonsActive: boolean;
  /** This run is a rare demon stage (hell, reward x1.5). */
  demonStage: boolean;
  /** Fireball hits taken this run; the next hit costs -(this + 1) attack. */
  fireballHits: number;
}
interface RunResult {
  win: boolean; chapter: number; stars: number; base: number; firstClear: number;
  milestone: number; isFirstClear: boolean;
  /** Rare demon stage run; demonBonus is the extra stars the x1.5
   *  final-reward multiplier added on a first clear (0 otherwise). */
  demonStage: boolean; demonBonus: number;
  progress: number; sectionsKilled: number; sectionsTotal: number;
  fireballHits: number;
}

function makeEngine(): Engine {
  return {
    phase: "idle", chapter: 1, stats: computeStats(0, 0), snakes: [], arrows: [],
    casings: [],
    particles: [], floaters: [], effects: [], fallingGates: [], fireballs: [],
    fireballHits: 0, demonsActive: false, demonStage: false, heroFlash: 0,
    heroX: WORLD_W / 2, heroTargetX: WORLD_W / 2,
    bonus: 0, plaquePulse: 0, time: 0, fireTimer: 0, volleyCount: 0,
    clangFloaterAt: -10, totalHp: 1, dealtHp: 0,
    sectionsKilled: 0, sectionsTotal: 0, gatesTaken: 0, hudTimer: 0,
  };
}

function aliveElements(snake: Snake): SectionEl[] {
  return snake.elements.filter((el) => !el.dead);
}

/** Clear arc distance between a section's rear and the next section's
 *  front: 0 when connected, RETREAT_GAP between separated parts. */
function gapBetween(front: SectionEl, behind: SectionEl): number {
  return front.s - front.balls * SPACING - behind.s;
}

/**
 * A middle section just died. The connected part ahead of the break
 * slides back toward the part behind, stopping with RETREAT_GAP of
 * clear road between them instead of reconnecting. Sections further
 * ahead, already separated by an earlier break, keep advancing, so
 * their gap grows — as between the separate snakes in the video.
 */
function retreatFrontPart(snake: Snake, dead: SectionEl) {
  const deadIdx = snake.elements.indexOf(dead);
  // Rear neighbour: first alive section behind the dead one.
  const behind = snake.elements.slice(deadIdx + 1).find((el) => !el.dead);
  if (!behind) return; // tail-most section: nothing behind to retreat to
  // Front part: alive sections ahead of the dead one, up to the previous
  // break (a gap already at least RETREAT_GAP wide).
  const frontPart: SectionEl[] = [];
  let cursor: SectionEl | undefined = dead;
  for (let i = deadIdx - 1; i >= 0; i -= 1) {
    const el = snake.elements[i];
    if (!el || el.dead || !cursor) continue;
    if (gapBetween(el, cursor) >= RETREAT_GAP - 1) break;
    frontPart.push(el);
    cursor = el;
  }
  const nearest = frontPart[0];
  if (!nearest) return; // front-most section died: the next part leads
  const opening = gapBetween(nearest, behind);
  const retreat = opening - RETREAT_GAP;
  if (retreat <= 0) return;
  for (const el of frontPart) el.retreatLeft += retreat;
}

function frontS(snake: Snake): number {
  const front = snake.elements.find((el) => !el.dead);
  return front ? front.s : -Infinity;
}

function memberPositions(members: number, heroX: number): Array<{ x: number; hero: boolean }> {
  return Array.from({ length: members }, (_, i) => {
    const offset = i === 0 ? 0 : Math.ceil(i / 2) * 46 * (i % 2 === 1 ? -1 : 1);
    return { x: Math.min(WORLD_W - 24, Math.max(24, heroX + offset)), hero: i === 0 };
  });
}

/** Animated appearance preview card art: draws the exact same character
 *  the battle scene uses, cycling through the shoot animation, so what
 *  the player picks is what they get (bow draw, muzzle flash or
 *  slash arc, matching the battle scene). */
function SkinPreview({ skin }: { skin: ArcherSkin }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const canvas = ref.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.clearRect(0, 0, 72, 72);
      // soft ground disc so the chibi reads on the card
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.beginPath();
      ctx.ellipse(36, 60, 24, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      const phase = (now / 620) % 1; // slower than battle so it can be seen
      ctx.save();
      // 18-frame sheet sprites are taller in battle but narrower, so
      // scale 0.64 puts their preview at the same on-card height as
      // the bow skins (0.56 made the gunner look a size smaller);
      // x/y keep the muzzle flash / slash arc inside the card and
      // feet on the ground disc (the soldier shifts 2px left for her
      // wider rifle flash). The archer sheet's feet origin sits at
      // her soles, so she shifts down 5px to stand on the same
      // ground line at the same height.
      const sheetSkin = skin in FRAME_SHEETS;
      ctx.translate(36, sheetSkin ? 46 : skin === "archer" ? 43 : 38);
      const previewScale = sheetSkin ? 0.64 : 0.7;
      ctx.scale(previewScale, previewScale);
      ctx.translate(-36, -38);
      drawArcher(ctx, skin === "soldier" ? 25 : sheetSkin ? 27 : 36, 32, true, now, now / 1000, phase, 1, skin);
      ctx.restore();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [skin]);
  return (
    <canvas
      ref={ref}
      width={144}
      height={144}
      className="h-[72px] w-[72px]"
      aria-hidden
    />
  );
}

export function App() {
  const [save, setSave] = useState<SaveData>(() => loadSave());
  const [screen, setScreen] = useState<Screen>("home");
  const [phase, setPhase] = useState<Phase>("idle");
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [result, setResult] = useState<RunResult | null>(null);
  const [hud, setHud] = useState<Hud>({
    progress: 0, bonus: 0, attack: 1, sectionsKilled: 0, sectionsTotal: 0,
    element: null, elementCharge: 0, demonsActive: false, demonStage: false, fireballHits: 0,
  });
  const [notice, setNotice] = useState("");
  const [saveOk, setSaveOk] = useState(true);
  const [confirmReset, setConfirmReset] = useState(false);
  const [exportCode, setExportCode] = useState("");
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState("");
  const [showElementChoice, setShowElementChoice] = useState(false);
  const [pendingChapter, setPendingChapter] = useState<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Engine | null>(null);
  if (!engineRef.current) engineRef.current = makeEngine();
  const saveRef = useRef(save);
  const phaseRef = useRef<Phase>("idle");
  const screenRef = useRef<Screen>("home");
  const speedRef = useRef<1 | 2>(1);
  const viewRef = useRef({ scale: 1, ox: 0, oy: 0 });
  const keysRef = useRef<Set<string>>(new Set());
  const nextTalentRef = useRef<HTMLDivElement | null>(null);

  const stats = computeStats(save.talent, save.endless, save.element);
  const elementUnlocked = save.talent >= ELEMENT_UNLOCK_TALENT;
  const pierceUnlocked = save.talent >= PIERCE_UNLOCK_TALENT;
  const chapter = save.selectedChapter;
  const info = chapterInfo(chapter);

  function engine(): Engine {
    if (!engineRef.current) engineRef.current = makeEngine();
    return engineRef.current;
  }
  function commitSave(next: SaveData) {
    const stamped = { ...next, updatedAt: Date.now() };
    saveRef.current = stamped;
    setSave(stamped);
    setSaveOk(persistSave(stamped));
  }
  function changePhase(next: Phase) {
    phaseRef.current = next;
    engine().phase = next;
    setPhase(next);
  }
  function goScreen(next: Screen) {
    screenRef.current = next;
    setScreen(next);
    setNotice("");
  }
  function syncHud() {
    const e = engine();
    setHud({
      progress: Math.min(1, e.dealtHp / Math.max(1, e.totalHp)),
      bonus: e.bonus,
      attack: Math.max(1, e.stats.attack + e.bonus),
      sectionsKilled: e.sectionsKilled,
      sectionsTotal: e.sectionsTotal,
      element: e.stats.element,
      elementCharge: e.volleyCount % ELEMENT_EVERY_VOLLEYS,
      demonsActive: e.demonsActive,
      demonStage: e.demonStage,
      fireballHits: e.fireballHits,
    });
  }
  function vibrate(pattern: number | number[]) {
    try { navigator.vibrate?.(pattern); } catch { /* ignore */ }
  }
  function toggleSound() {
    const next = !saveRef.current.sound;
    commitSave({ ...saveRef.current, sound: next });
    gameAudio.setEnabled(next, saveRef.current.music);
    gameAudio.unlock();
    if (next) gameAudio.click();
  }
  function toggleMusic() {
    const next = !saveRef.current.music;
    commitSave({ ...saveRef.current, music: next });
    gameAudio.setEnabled(saveRef.current.sound, next);
    gameAudio.unlock();
  }
  function chooseArcherSkin(skin: ArcherSkin) {
    if (saveRef.current.archerSkin === skin) return;
    commitSave({ ...saveRef.current, archerSkin: skin });
    gameAudio.unlock();
    // Preview the skin's own attack sound so the pick is audible.
    gameAudio.attack(skin, 1);
    setNotice(`射手外觀：${ARCHER_SKIN_INFO[skin].name}（${ARCHER_SKIN_INFO[skin].desc}）`);
  }
  /** Shooter appearance picker, shared by the home menu and settings.
   *  Five looks: elf, archer, soldier, swordsman, gunner (soldier
   *  and gunner fire bullets, swordsman slashes sword-qi). The whole
   *  squad uses the chosen look; the choice is saved. */
  function archerSkinPicker() {
    const options: ArcherSkin[] = ["elf", "archer", "soldier", "swordsman", "gunner"];
    const selectedInfo = ARCHER_SKIN_INFO[save.archerSkin];
    return (
      <div>
        <div className="text-center text-sm font-black tracking-widest">
          射手外觀（全隊同步，存檔記住）
        </div>
        <div
          className="mt-1.5 flex flex-wrap justify-center gap-2"
          role="group"
          aria-label="射手外觀"
        >
          {options.map((skin) => {
            const info = ARCHER_SKIN_INFO[skin];
            const selected = save.archerSkin === skin;
            const isNew = skin !== "elf";
            return (
              <button
                key={skin}
                type="button"
                aria-label={`射手外觀：${info.name}，${info.desc}`}
                aria-pressed={selected}
                className={`relative flex w-[31%] min-w-[96px] flex-col items-center rounded-2xl border-2 px-1 pt-1 pb-1.5 active:scale-[0.97] ${
                  selected
                    ? "border-yellow-300 bg-yellow-400/25 shadow-lg"
                    : "border-white/25 bg-black/20"
                }`}
                onClick={() => chooseArcherSkin(skin)}
              >
                {isNew && (
                  <span className="absolute top-1 right-1 rounded-full bg-lime-400 px-1.5 py-px text-[9px] font-black text-lime-950">
                    NEW
                  </span>
                )}
                <SkinPreview skin={skin} />
                <span className="text-sm leading-tight font-black">
                  {selected ? "✓ " : ""}{info.name}
                </span>
                <span className="text-[10px] leading-tight font-bold text-sky-100">
                  {info.tag}{info.projectile === "bullet" ? " · 射子彈" : info.projectile === "sword" ? " · 砍劍氣" : ""}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-1.5 text-center text-xs font-bold text-sky-100">
          目前：{selectedInfo.name} — {selectedInfo.desc}
        </div>
      </div>
    );
  }

  function chooseElement(kind: ElementKind) {
    const wasUnchosen = !saveRef.current.element;
    commitSave({ ...saveRef.current, element: kind });
    gameAudio.unlock();
    gameAudio.elementShoot(kind);
    vibrate(30);
    setNotice(
      wasUnchosen
        ? `已選擇${ELEMENT_INFO[kind].name}！鋼鐵蛇也會開始出沒：普通箭打不動它，要靠元素箭。`
        : `元素箭切換為${ELEMENT_INFO[kind].name}（同時只能裝一種）`,
    );
    setShowElementChoice(false);
    const pending = pendingChapter;
    setPendingChapter(null);
    if (pending !== null) startChapter(pending);
  }

  /** Elemental arrow picker (1 of 3), shared by home / talent / settings.
   *  Before the unlock level it shows what is coming; after it, the player
   *  picks one and can switch later, but only one is ever active. */
  function elementPicker() {
    if (!elementUnlocked) {
      return (
        <div className="rounded-2xl bg-black/20 px-3 py-2.5 text-center">
          <div className="text-sm font-black tracking-widest">
            🔒 元素箭（天賦等級 {ELEMENT_UNLOCK_TALENT} 解鎖）
          </div>
          <div className="mt-0.5 text-xs font-bold text-sky-100">
            解鎖後爆炸箭／閃電箭／冰凍箭 3 擇 1，每 5 輪射擊額外射出；同時會出現普通箭打不動的鋼鐵蛇
          </div>
        </div>
      );
    }
    const kinds: ElementKind[] = ["explosion", "lightning", "freeze"];
    return (
      <div>
        <div className="text-center text-sm font-black tracking-widest">
          元素箭（3 擇 1，每 5 輪射擊額外射出，不吃穿透）
        </div>
        <div className="mt-1.5 flex justify-center gap-2" role="group" aria-label="元素箭">
          {kinds.map((kind) => {
            const info = ELEMENT_INFO[kind];
            const selected = save.element === kind;
            return (
              <button
                key={kind}
                type="button"
                aria-label={`元素箭：${info.name}，${info.desc}`}
                aria-pressed={selected}
                className={`flex w-32 flex-col items-center rounded-2xl border-2 px-2 pt-2 pb-2 active:scale-[0.97] ${
                  selected
                    ? "border-yellow-300 bg-yellow-400/25 shadow-lg"
                    : "border-white/25 bg-black/20"
                }`}
                onClick={() => chooseElement(kind)}
              >
                <span className="text-2xl leading-none" aria-hidden>{info.icon}</span>
                <span className="mt-1 text-sm font-black">
                  {selected ? "✓ " : ""}{info.name}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-1.5 text-center text-xs font-bold text-sky-100">
          {save.element
            ? `${ELEMENT_INFO[save.element].desc}。鋼鐵蛇普通箭格擋、穿不過去，元素箭才能打（冰凍時普通箭可傷）。`
            : "還沒選元素箭：選一種才能開打，鋼鐵蛇普通箭打不動，要靠元素箭。"}
        </div>
      </div>
    );
  }

  /** Full-screen 1-of-3 choice shown on unlock / when starting unchosen. */
  function elementChoiceModal() {
    if (!showElementChoice) return null;
    const kinds: ElementKind[] = ["explosion", "lightning", "freeze"];
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-5">
        <div className="w-full max-w-sm rounded-3xl bg-[#14532d] p-5 shadow-2xl">
          <div className="text-center text-2xl font-black">解鎖元素箭！</div>
          <p className="mt-1 text-center text-sm text-lime-200">
            3 擇 1（之後可在主畫面切換，同時只能裝一種）。
            每 4 輪普通射擊後，第 5 輪會額外射出元素箭，普通箭照常連射；
            元素箭不吃穿透，只打命中的蛇段與它的影響範圍。
            同時鋼鐵蛇開始出沒：普通箭會被它格擋、穿不過去，必須用元素箭打倒，
            不過它的血量比較少。
          </p>
          <div className="mt-4 space-y-2">
            {kinds.map((kind) => {
              const info = ELEMENT_INFO[kind];
              return (
                <button
                  key={kind}
                  type="button"
                  aria-label={`選擇${info.name}：${info.desc}`}
                  className="flex w-full items-center gap-3 rounded-2xl bg-white/12 px-4 py-3 text-left active:scale-[0.98]"
                  onClick={() => chooseElement(kind)}
                >
                  <span className="text-3xl leading-none" aria-hidden>{info.icon}</span>
                  <span>
                    <span className="block font-black">{info.name}</span>
                    <span className="block text-xs font-bold text-lime-100">{info.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {pendingChapter === null && (
            <button
              type="button"
              className="mt-3 w-full rounded-2xl bg-white/15 py-2.5 font-bold active:scale-[0.98]"
              onClick={() => setShowElementChoice(false)}
            >
              稍後再選
            </button>
          )}
        </div>
      </div>
    );
  }

  function startChapter(ch: number) {
    // Past the unlock level steel sections appear, and only the elemental
    // arrow can hurt them: make the player pick one first instead of
    // sending them into an unwinnable chapter.
    if (saveRef.current.talent >= ELEMENT_UNLOCK_TALENT && !saveRef.current.element) {
      setPendingChapter(ch);
      setShowElementChoice(true);
      return;
    }
    const e = engine();
    const ci = chapterInfo(ch);
    // Every attempt re-rolls the layout: HP thickness per section and the
    // +- ball carriers/values are random each run, with the totals held
    // near the chapter target so the same chapter stays a similar fight.
    // HP climbs toward the tail in step with the attack expected from
    // dropped + balls, so the back of the snake no longer melts.
    const rng = runRng();
    const steelEnabled =
      saveRef.current.talent >= ELEMENT_UNLOCK_TALENT && !!saveRef.current.element;
    // Once the piercing arrow is owned, demon sections join the chain:
    // thicker, and each drops fireballs straight down at the archer.
    const demonEnabled = saveRef.current.talent >= PIERCE_UNLOCK_TALENT;
    // Rare demon stage: the chapter after every three chapters (4, 7,
    // 10…) has a 50% chance to trigger. On the uncleared frontier the
    // roll is made once and kept in the save, so failing and retrying
    // keeps the same result instead of re-rolling until it triggers;
    // replaying an already-cleared candidate chapter rolls fresh each
    // time for fun (its reward is not paid again either way).
    const demonCandidate = isDemonStageChapter(ch);
    const onFrontier = ch >= saveRef.current.highestUnlocked;
    const savedRoll =
      demonCandidate && onFrontier && saveRef.current.demonStageRollChapter === ch;
    const demonStage = demonCandidate
      ? savedRoll
        ? saveRef.current.demonStageActive
        : Math.random() < DEMON_STAGE_CHANCE
      : false;
    const layout = buildChapterLayout(ch, rng, steelEnabled, demonEnabled, demonStage);
    const steelSet = new Set(layout.steelIndices);
    const demonSet = new Set(layout.demonIndices);
    // One snake, one chain at the start: every section (including the
    // last few at the tail) is generated back-to-back at exact ball
    // spacing, no gaps. +- balls are mounted on a section's body; they
    // take no space in the chain and have no hp. Gaps only appear when
    // a middle section dies and the front part retreats to a keeping
    // distance instead of reconnecting.
    const elements: SectionEl[] = [];
    const gates: GateEl[] = [];
    let nextId = 1;
    let cursor = HEAD_START_S;
    let colorIdx = Math.floor(rng() * 3);
    for (let i = 0; i < ci.totalSections; i += 1) {
      const balls = 6 + Math.floor(rng() * 3);
      const hp = layout.hp[i] ?? ci.baseHp;
      elements.push({
        kind: "section", id: nextId++, colorIdx, hp, hpMax: hp, balls,
        s: cursor, flash: 0, dead: false, retreatLeft: 0,
        steel: steelSet.has(i), demon: demonSet.has(i),
        // Staggered first shots so demons never open with a synced
        // volley. In a demon stage the whole chain is demons, so the
        // stagger spreads wider (and the update caps how many may
        // charge at once) instead of opening with a wall of fire.
        fireCooldown: demonStage
          ? 2.2 + (i % 8) * 0.55 + rng() * 0.8
          : 1.6 + rng() * 2.6,
        chargeLeft: 0, chargeX: 0, chargeY: 0,
        frozenUntil: 0, freezeImmuneUntil: 0,
      });
      cursor -= balls * SPACING;
      colorIdx = (colorIdx + 1 + Math.floor(rng() * 2)) % 3;
    }
    // Mount each +- ball on its carrier section (never the tail-most:
    // killing that one ends the chapter, so its ball could never be
    // caught). It rides near a random end of the body, clear of the hp
    // number in the middle.
    for (const gate of layout.gates) {
      const carrier = elements[gate.carrierIndex];
      if (!carrier) continue;
      gates.push({
        id: nextId++, carrierId: carrier.id,
        ballOffset: rng() < 0.5 ? 1 : carrier.balls - 2,
        value: gate.value, dead: false,
      });
    }
    const totalHp = layout.totalHp;
    const sectionsTotal = ci.totalSections;
    const snakes: Snake[] = [{
      id: 0, speed: ci.speed, headColor: 0, elements, gates,
    }];
    e.chapter = ch;
    e.stats = computeStats(
      saveRef.current.talent, saveRef.current.endless, saveRef.current.element,
    );
    e.snakes = snakes;
    e.arrows = []; e.casings = []; e.particles = []; e.floaters = []; e.effects = [];
    e.fallingGates = []; e.fireballs = [];
    e.fireballHits = 0; e.demonsActive = demonEnabled || demonStage;
    e.demonStage = demonStage; e.heroFlash = 0;
    e.heroX = WORLD_W / 2; e.heroTargetX = WORLD_W / 2;
    e.bonus = 0; e.plaquePulse = 0; e.time = 0; e.fireTimer = 0.25;
    e.volleyCount = 0; e.clangFloaterAt = -10;
    e.totalHp = totalHp; e.dealtHp = 0;
    e.sectionsKilled = 0; e.sectionsTotal = sectionsTotal; e.gatesTaken = 0;
    setResult(null);
    const current = saveRef.current;
    commitSave({
      ...current,
      selectedChapter: ch,
      // Keep the frontier candidate chapter's roll: retries of the
      // same chapter reuse it, the next candidate rolls again.
      ...(demonCandidate && onFrontier
        ? { demonStageRollChapter: ch, demonStageActive: demonStage }
        : {}),
      stats: { ...current.stats, plays: current.stats.plays + 1 },
    });
    goScreen("battle");
    syncHud();
    gameAudio.unlock();
    if (demonStage) {
      // WARNING subtitle first, battle only after it: the snake and
      // the shooting stay frozen while the klaxon plays (the player
      // can still drag into position).
      changePhase("warning");
      gameAudio.demonWarning();
      vibrate([90, 70, 90, 70, 160]);
    } else {
      changePhase("playing");
      gameAudio.battleStart();
    }
  }

  function finishRun(win: boolean) {
    const e = engine();
    if (e.phase === "finished") return;
    changePhase("finished");
    const ci = chapterInfo(e.chapter);
    const current = saveRef.current;
    const progress = Math.min(1, e.dealtHp / Math.max(1, e.totalHp));
    // Stars (talent points) are paid only the first time a chapter is
    // cleared: replaying a cleared chapter and failing both pay nothing,
    // so stars cannot be farmed. highestUnlocked is the next uncleared
    // chapter, so clearing it (or beyond) is a first clear.
    const isFirstClear = win && e.chapter >= current.highestUnlocked;
    const firstClear = isFirstClear ? ci.firstClearBonus : 0;
    const milestone = isFirstClear && MILESTONES.includes(e.chapter) ? MILESTONE_STARS : 0;
    const base = isFirstClear ? ci.winStars : 0;
    const rawStars = base + firstClear + milestone;
    // Rare demon stage: the final reward is multiplied by 1.5 (rounded
    // up to whole stars). It still only pays on a first clear, so a
    // replayed demon stage cannot farm the multiplier.
    const stars =
      e.demonStage && isFirstClear
        ? Math.ceil(rawStars * DEMON_STAGE_REWARD_MULT)
        : rawStars;
    const demonBonus = stars - rawStars;
    commitSave({
      ...current,
      stars: current.stars + stars,
      highestUnlocked: win ? Math.max(current.highestUnlocked, e.chapter + 1) : current.highestUnlocked,
      stats: {
        ...current.stats,
        wins: current.stats.wins + (win ? 1 : 0),
        fails: current.stats.fails + (win ? 0 : 1),
        kills: current.stats.kills + e.sectionsKilled,
      },
    });
    e.fireballs = [];
    for (const snake of e.snakes) {
      for (const el of snake.elements) el.chargeLeft = 0;
    }
    setResult({
      win, chapter: e.chapter, stars, base, firstClear, milestone, isFirstClear,
      demonStage: e.demonStage, demonBonus, progress,
      sectionsKilled: e.sectionsKilled, sectionsTotal: e.sectionsTotal,
      fireballHits: e.fireballHits,
    });
    syncHud();
    if (win) {
      gameAudio.win();
      vibrate([40, 60, 40]);
    } else {
      gameAudio.lose();
      vibrate(160);
    }
  }

  function leaveBattle() {
    changePhase("idle");
    setResult(null);
    goScreen("home");
  }

  function burst(x: number, y: number, color: string, count: number, power = 120) {
    const e = engine();
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const v = 30 + Math.random() * power;
      e.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
        life: 0, maxLife: 0.35 + Math.random() * 0.4, color, r: 2 + Math.random() * 4,
      });
    }
  }
  function floater(x: number, y: number, text: string, color: string, size = 17) {
    engine().floaters.push({
      x: x + (Math.random() - 0.5) * 14, y, text, color, life: 0, maxLife: 0.75, size,
    });
  }

  // Arrows only ever hit snake sections: the +- balls mounted on the
  // body have no hp and cannot be shot.
  type Target = { snake: Snake; section: SectionEl; x: number; y: number };

  /** A destroyed section bursts where it stands: the body balls shatter
   *  into particles and never drop. Only +- gate orbs drop. */
  function burstSection(section: SectionEl) {
    const color = section.steel
      ? { body: "#cbd5e1", dark: "#64748b", light: "#f1f5f9" }
      : section.demon
        ? DEMON_COLOR
        : SECTION_COLORS[section.colorIdx] ?? SECTION_COLORS[0];
    for (let i = 0; i < section.balls; i += 1) {
      const s = section.s - i * SPACING;
      if (s < 0 || s > PATH_LENGTH) continue;
      const pos = pointAt(s);
      burst(pos.x, pos.y, color?.body ?? "#fff", 3, 90);
    }
  }

  /** The carrier section died, so its mounted ball drops from where it
   *  rode on the body: catch green, dodge red. */
  function dropGate(gate: GateEl, s: number) {
    const e = engine();
    const pos = pointAt(Math.max(0, Math.min(PATH_LENGTH, s)));
    e.fallingGates.push({ x: pos.x, y: pos.y, vy: 30, value: gate.value, life: 0 });
    floater(
      pos.x, pos.y - 24,
      gate.value > 0 ? `+${gate.value} 掉下來了，接住！` : `${gate.value} 掉下來了，快躲開！`,
      gate.value > 0 ? "#7CFC00" : "#ff6b6b", 16,
    );
    gameAudio.gateDrop(gate.value > 0);
  }

  function applyDamage(
    target: Target,
    damage: number,
    opts: { floaterColor?: string; silent?: boolean; floaterSize?: number } = {},
  ) {
    const e = engine();
    if (!opts.silent) gameAudio.hit();
    const { section } = target;
    const dealt = Math.min(section.hp, damage);
    section.hp -= damage;
    section.flash = 1;
    e.dealtHp += dealt;
    floater(
      target.x, target.y - 14, String(damage),
      opts.floaterColor ?? "#b6ff5e", opts.floaterSize ?? 16,
    );
    const color = section.steel
      ? { body: "#cbd5e1" }
      : section.demon
        ? { body: "#ff5a1f" }
        : SECTION_COLORS[section.colorIdx] ?? SECTION_COLORS[0];
    burst(target.x, target.y, color?.body ?? "#fff", 3, 70);
    if (section.hp <= 0 && !section.dead) {
      section.dead = true;
      section.chargeLeft = 0; // a charging demon dies before it can fire
      e.sectionsKilled += 1;
      burstSection(section);
      burst(target.x, target.y, color?.body ?? "#fff", 10, 120);
      gameAudio.burst();
      // The +- ball mounted on this section loses its ride and drops.
      // That is the only way a ball ever comes off the snake.
      for (const gate of target.snake.gates) {
        if (!gate.dead && gate.carrierId === section.id) {
          gate.dead = true;
          dropGate(gate, section.s - gate.ballOffset * SPACING);
        }
      }
      // The part ahead of the break slides back, but stops with a gap
      // instead of reconnecting to the part behind.
      retreatFrontPart(target.snake, section);
      const allDead = e.snakes.every((sn) =>
        sn.elements.every((el) => el.dead));
      if (allDead) finishRun(true);
    }
  }

  /** Centre point of a section's on-road body, for area effects. */
  function sectionCentre(section: SectionEl): { x: number; y: number } | null {
    const midS = section.s - ((section.balls - 1) / 2) * SPACING;
    if (midS < -BALL_R || midS > PATH_LENGTH + BALL_R) return null;
    const pos = pointAt(Math.max(0, Math.min(PATH_LENGTH, midS)));
    return { x: pos.x, y: pos.y };
  }

  /** True while any ball of the section is on the road (on the field). */
  function sectionOnField(section: SectionEl): boolean {
    return section.s >= 0 && section.s - (section.balls - 1) * SPACING <= PATH_LENGTH;
  }

  /**
   * The elemental arrow lands. It never pierces: only the section it hit
   * plus its element's area is affected. Normal arrows in the same volley
   * are unaffected and keep their own pierce behaviour.
   * - explosion: 3x3-grid splash around the impact; sections further left
   *   or right than EXPLOSION_RADIUS take nothing.
   * - lightning: every on-field section is zapped for less per target.
   * - freeze: the hit section freezes for 1s and blocks the queue behind
   *   it; a frozen steel section can be hurt by normal arrows. A section
   *   is freeze-immune for a few seconds after thawing so the snake can
   *   never be locked in place permanently.
   * Steel sections take elemental damage normally.
   */
  function applyElementalHit(target: Target, damage: number, kind: ElementKind) {
    const e = engine();
    const info = ELEMENT_INFO[kind];
    if (kind === "explosion") {
      gameAudio.explosion();
      vibrate(35);
      e.effects.push({
        kind, x: target.x, y: target.y, life: 0, maxLife: 0.38, bolts: [],
      });
      burst(target.x, target.y, "#ff7a1a", 22, 190);
      burst(target.x, target.y, "#ffd23e", 14, 130);
      floater(target.x, target.y - 34, "💥 爆炸！", info.color, 20);
      applyDamage(target, damage, { floaterColor: info.color, silent: true });
      const splash = Math.max(1, Math.round(damage * EXPLOSION_SPLASH_MULT));
      for (const snake of e.snakes) {
        for (const section of snake.elements) {
          if (section.dead || section === target.section) continue;
          // 3x3 grid: any ball within the radius of the impact point.
          let inRange = false;
          for (let i = 0; i < section.balls && !inRange; i += 1) {
            const s = section.s - i * SPACING;
            if (s < 0 || s > PATH_LENGTH) continue;
            const pos = pointAt(s);
            if (Math.hypot(pos.x - target.x, pos.y - target.y) <= EXPLOSION_RADIUS) {
              inRange = true;
            }
          }
          if (!inRange) continue;
          const centre = sectionCentre(section);
          if (!centre) continue;
          applyDamage(
            { snake, section, x: centre.x, y: centre.y }, splash,
            { floaterColor: info.color, silent: true, floaterSize: 15 },
          );
          if (e.phase !== "playing") return;
        }
      }
      return;
    }
    if (kind === "lightning") {
      gameAudio.lightning();
      vibrate(25);
      const bolts: Array<{ x: number; y: number }> = [];
      const victims: Target[] = [];
      for (const snake of e.snakes) {
        for (const section of snake.elements) {
          if (section.dead || section === target.section) continue;
          if (!sectionOnField(section)) continue;
          const centre = sectionCentre(section);
          if (!centre) continue;
          bolts.push(centre);
          victims.push({ snake, section, x: centre.x, y: centre.y });
        }
      }
      e.effects.push({
        kind, x: target.x, y: target.y, life: 0, maxLife: 0.32, bolts,
      });
      burst(target.x, target.y, info.color, 16, 150);
      floater(target.x, target.y - 34, "⚡ 閃電！", info.color, 20);
      applyDamage(target, damage, { floaterColor: info.color, silent: true });
      const zap = Math.max(1, Math.round(damage * LIGHTNING_MULT));
      for (const victim of victims) {
        if (victim.section.dead) continue;
        applyDamage(victim, zap, {
          floaterColor: info.color, silent: true, floaterSize: 14,
        });
        if (e.phase !== "playing") return;
      }
      return;
    }
    // freeze
    gameAudio.freeze();
    vibrate(20);
    e.effects.push({
      kind, x: target.x, y: target.y, life: 0, maxLife: 0.4, bolts: [],
    });
    burst(target.x, target.y, "#a5f3fc", 18, 120);
    const section = target.section;
    applyDamage(target, damage, { floaterColor: info.color, silent: true });
    if (section.dead || e.phase !== "playing") return;
    if (e.time >= section.freezeImmuneUntil) {
      section.frozenUntil = e.time + FREEZE_SECONDS;
      section.freezeImmuneUntil = section.frozenUntil + FREEZE_IMMUNE_SECONDS;
      floater(
        target.x, target.y - 34,
        section.steel ? "❄️ 鋼鐵蛇凍住了，普通箭可打！" : "❄️ 冰凍 1 秒！",
        info.color, section.steel ? 17 : 20,
      );
    } else {
      floater(target.x, target.y - 34, "冰凍免疫中", "#cbd5e1", 14);
    }
  }

  /** A normal arrow clangs off a steel section: no damage, and the arrow
   *  stops there even if it had pierce left. Frozen steel is vulnerable. */
  function steelBlocks(target: Target): boolean {
    const e = engine();
    const { section } = target;
    if (!section.steel) return false;
    if (e.time < section.frozenUntil) return false;
    gameAudio.steelClang();
    burst(target.x, target.y, "#e2e8f0", 4, 90);
    if (e.time - e.clangFloaterAt > 0.7) {
      e.clangFloaterAt = e.time;
      floater(
        target.x, target.y - 26,
        `🛡 格擋！要用${elementLabel(saveRef.current.archerSkin)}`,
        "#e2e8f0", 15,
      );
    }
    return true;
  }

  /** Particles, floaters and dropping +- gate orbs. Runs while playing
   *  and behind the result banner so the last gate orb still falls. */
  function updateVisual(dt: number, collect: boolean) {
    const e = engine();
    const keptGates: FallingGate[] = [];
    for (const orb of e.fallingGates) {
      orb.life += dt;
      orb.vy += 780 * dt;
      orb.y += orb.vy * dt;
      // Green orbs drift a little toward the archer when close, so a
      // well-aimed kill is not lost to a few pixels.
      if (orb.value > 0 && orb.y > ARCHER_Y - 190) {
        const dx = e.heroX - orb.x;
        if (Math.abs(dx) < 96) orb.x += Math.sign(dx) * Math.min(Math.abs(dx), 170 * dt);
      }
      const caught =
        collect && orb.y >= ARCHER_Y - 64 && Math.abs(orb.x - e.heroX) <= 58;
      if (caught) {
        e.gatesTaken += 1;
        e.bonus = Math.max(-(e.stats.attack - 1), e.bonus + orb.value);
        e.plaquePulse = 1;
        floater(e.heroX, ARCHER_Y - 96,
          orb.value > 0 ? `攻擊 +${orb.value}` : `攻擊 ${orb.value}`,
          orb.value > 0 ? "#7CFC00" : "#ff6b6b", 24);
        burst(orb.x, orb.y, orb.value > 0 ? "#4ade80" : "#ef4444", 18, 150);
        gameAudio.gateCatch(orb.value > 0);
        if (orb.value > 0) vibrate(25);
        else vibrate([50, 40, 50]);
        syncHud();
        continue;
      }
      if (orb.y > WORLD_H - 16) {
        if (collect) {
          floater(orb.x, WORLD_H - 44,
            orb.value > 0 ? `錯過 +${orb.value}` : `躲開 ${orb.value}`,
            orb.value > 0 ? "#ffd23e" : "#b6ff5e", 15);
        }
        continue;
      }
      keptGates.push(orb);
    }
    e.fallingGates = keptGates;

    for (const fx of e.effects) fx.life += dt;
    e.effects = e.effects.filter((fx) => fx.life < fx.maxLife);
    for (const p of e.particles) {
      p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt;
    }
    e.particles = e.particles.filter((p) => p.life < p.maxLife);
    for (const c of e.casings) {
      c.life += dt; c.x += c.vx * dt; c.y += c.vy * dt;
      c.vy += 620 * dt; c.rot += c.vr * dt;
    }
    e.casings = e.casings.filter((c) => c.life < c.maxLife);
    for (const f of e.floaters) { f.life += dt; f.y -= 46 * dt; }
    e.floaters = e.floaters.filter((f) => f.life < f.maxLife);
  }

  function update(dt: number) {
    const e = engine();
    e.time += dt;
    e.plaquePulse = Math.max(0, e.plaquePulse - dt * 2.4);
    const keys = keysRef.current;
    if (keys.has("left")) e.heroTargetX -= 460 * dt;
    if (keys.has("right")) e.heroTargetX += 460 * dt;
    e.heroTargetX = Math.min(WORLD_W - 30, Math.max(30, e.heroTargetX));
    e.heroX += (e.heroTargetX - e.heroX) * Math.min(1, dt * 22);

    for (const snake of e.snakes) {
      const alive = aliveElements(snake);
      // Movement is computed front to back so a frozen section blocks the
      // queue behind it: a section may not close the gap to the section
      // ahead below zero, so sections behind a frozen one pile up and
      // stop, while sections ahead of it keep advancing.
      const moves: number[] = [];
      for (let i = 0; i < alive.length; i += 1) {
        const el = alive[i];
        if (!el) { moves.push(0); continue; }
        el.flash = Math.max(0, el.flash - dt * 7);
        if (e.time < el.frozenUntil) {
          moves.push(0); // frozen solid: no advance, no retreat
          continue;
        }
        let move = snake.speed * dt;
        // Slide back after a break: net motion is backward on screen
        // until the gap to the part behind is down to RETREAT_GAP.
        if (el.retreatLeft > 0) {
          const step = Math.min(el.retreatLeft, RETREAT_SPEED * dt);
          move -= step;
          el.retreatLeft -= step;
        }
        const ahead = alive[i - 1];
        if (ahead) {
          const maxMove = gapBetween(ahead, el) + (moves[i - 1] ?? 0);
          if (move > maxMove) move = Math.max(maxMove, move - snake.speed * dt);
        }
        moves.push(move);
      }
      alive.forEach((el, i) => { el.s += moves[i] ?? 0; });
      // Never let a retreating part close past the gap it should keep
      // (e.g. two breaks in quick succession), and never overlap the
      // part behind.
      for (let i = 0; i < alive.length - 1; i += 1) {
        const front = alive[i];
        const behind = alive[i + 1];
        if (!front || !behind) continue;
        const gap = gapBetween(front, behind);
        if (gap < 0) {
          front.s -= gap;
          front.retreatLeft = 0;
        } else if (gap <= RETREAT_GAP && gap > SPACING && front.retreatLeft > 0) {
          // Reached the keeping gap: stop this part's retreat. Sections
          // connected ahead of it stop too, so the part stays whole.
          front.retreatLeft = 0;
          for (let j = i - 1; j >= 0; j -= 1) {
            const ahead = alive[j];
            const next = alive[j + 1];
            if (!ahead || !next || gapBetween(ahead, next) > SPACING) break;
            ahead.retreatLeft = 0;
          }
        }
      }
    }
    for (const snake of e.snakes) {
      if (frontS(snake) >= FAIL_S) {
        finishRun(false);
        return;
      }
    }

    // Demon sections charge and drop fireballs straight down a locked
    // column. The charge is telegraphed (dashed line + growing orb) so
    // the player can step out of the column; the fireball itself never
    // homes. A frozen demon neither charges nor fires, and killing a
    // demon mid-charge cancels its shot. Demons still off the field do
    // not count down, so entering demons never fire instantly.
    // In a demon stage every section is a demon, so shots are capped:
    // only a few may charge / be in flight at once (the rest wait and
    // retry shortly) and each demon's own interval is longer. Without
    // the cap the whole chain would volley at once and there would be
    // nowhere to dodge to.
    e.heroFlash = Math.max(0, e.heroFlash - dt * 2.2);
    let activeShots = e.fireballs.length;
    for (const snake of e.snakes) {
      for (const el of snake.elements) {
        if (el.demon && !el.dead && el.chargeLeft > 0) activeShots += 1;
      }
    }
    const maxActiveShots = e.chapter < 7 ? 2 : 3;
    for (const snake of e.snakes) {
      for (const el of snake.elements) {
        if (!el.demon || el.dead) continue;
        if (e.time < el.frozenUntil) continue;
        if (el.chargeLeft > 0) {
          el.chargeLeft -= dt;
          if (el.chargeLeft <= 0) {
            el.chargeLeft = 0;
            el.fireCooldown = e.demonStage
              ? 9 + Math.random() * 4
              : FIREBALL_INTERVAL_MIN +
                Math.random() * (FIREBALL_INTERVAL_MAX - FIREBALL_INTERVAL_MIN);
            e.fireballs.push({ x: el.chargeX, y: el.chargeY, dead: false });
            burst(el.chargeX, el.chargeY, "#ff7a1a", 10, 110);
            gameAudio.fireballLaunch();
          }
          continue;
        }
        const centre = sectionCentre(el);
        if (!centre || !sectionOnField(el)) continue;
        el.fireCooldown -= dt;
        if (el.fireCooldown <= 0) {
          if (centre.y >= ARCHER_Y - 150) {
            // Too close to the archer (final drop): no point-blank shots.
            el.fireCooldown = 0.6;
            continue;
          }
          if (e.demonStage && activeShots >= maxActiveShots) {
            // Demon stage shot cap: wait for a slot instead of adding
            // another telegraph column to an already full sky.
            el.fireCooldown = 0.35;
            continue;
          }
          activeShots += 1;
          el.chargeLeft = FIREBALL_CHARGE_SECONDS;
          el.chargeX = centre.x;
          el.chargeY = centre.y;
          gameAudio.demonCharge();
        }
      }
    }
    for (const fb of e.fireballs) {
      if (fb.dead) continue;
      fb.y += FIREBALL_SPEED * dt;
      if (Math.random() < 0.65) {
        e.particles.push({
          x: fb.x + (Math.random() - 0.5) * 12, y: fb.y - 12,
          vx: (Math.random() - 0.5) * 30, vy: -46 - Math.random() * 40,
          life: 0, maxLife: 0.3 + Math.random() * 0.22,
          color: Math.random() < 0.5 ? "#ff7a1a" : "#ffd23e",
          r: 2.4 + Math.random() * 3.4,
        });
      }
      // Hit: the fireball reaches the archer's row inside her column.
      // Only the hero counts; squad members are not targeted.
      if (fb.y >= ARCHER_Y - 24 && Math.abs(fb.x - e.heroX) <= 26) {
        fb.dead = true;
        e.fireballHits += 1;
        const penalty = e.fireballHits; // -1, then -2, -3... across demons
        e.bonus = Math.max(-(e.stats.attack - 1), e.bonus - penalty);
        e.plaquePulse = 1;
        e.heroFlash = 1;
        floater(e.heroX, ARCHER_Y - 104, `🔥 火球命中！攻擊 -${penalty}`, "#ff8a3d", 23);
        burst(e.heroX, ARCHER_Y - 18, "#ff5a1f", 22, 170);
        burst(e.heroX, ARCHER_Y - 18, "#ffd23e", 12, 120);
        gameAudio.fireballHit();
        vibrate([60, 40, 60]);
        syncHud();
        continue;
      }
      if (fb.y > ARCHER_Y + 42) {
        fb.dead = true;
        burst(fb.x, ARCHER_Y + 38, "#ff7a1a", 8, 80);
        if (Math.abs(fb.x - e.heroX) < 86) {
          floater(fb.x, ARCHER_Y + 8, "閃開了！", "#b6ff5e", 15);
        }
      }
    }
    e.fireballs = e.fireballs.filter((fb) => !fb.dead);

    e.fireTimer -= dt;
    const interval = 1 / e.stats.fireRate;
    while (e.fireTimer <= 0) {
      e.fireTimer += interval;
      e.volleyCount += 1;
      const projKind = ARCHER_SKIN_INFO[saveRef.current.archerSkin].projectile;
      const bullet = projKind === "bullet";
      gameAudio.attack(
        saveRef.current.archerSkin,
        e.stats.members * e.stats.arrowsPerMember,
      );
      for (const member of memberPositions(e.stats.members, e.heroX)) {
        for (let i = 0; i < e.stats.arrowsPerMember; i += 1) {
          const offset = (i - (e.stats.arrowsPerMember - 1) / 2) * 15;
          e.arrows.push({
            x: member.x + offset,
            y: bullet ? ARCHER_Y - 16 : projKind === "sword" ? ARCHER_Y - 22 : ARCHER_Y - 34,
            pierceLeft: e.stats.pierce, hit: new Set<string>(), dead: false,
            element: null, kind: projKind,
          });
          if (bullet) {
            // Ejected brass casing flicks out to the right and falls.
            e.casings.push({
              x: member.x + offset + 16, y: ARCHER_Y - 12,
              vx: 62 + Math.random() * 46, vy: -118 - Math.random() * 52,
              rot: Math.random() * Math.PI, vr: 9 + Math.random() * 8,
              life: 0, maxLife: 0.72,
            });
          }
        }
      }
      // Every 5th volley (after 4 normal ones) the hero also fires the
      // elemental arrow. It coexists with the normal arrows and never
      // pierces, whatever the pierce talent level is.
      if (e.stats.element && e.volleyCount % ELEMENT_EVERY_VOLLEYS === 0) {
        gameAudio.elementShoot(e.stats.element);
        e.arrows.push({
          x: e.heroX, y: bullet ? ARCHER_Y - 20 : projKind === "sword" ? ARCHER_Y - 26 : ARCHER_Y - 40,
          pierceLeft: 0, hit: new Set<string>(), dead: false,
          element: e.stats.element, kind: projKind,
        });
        syncHud();
      }
    }

    const damage = Math.max(1, e.stats.attack + e.bonus);
    for (const arrow of e.arrows) {
      if (arrow.dead) continue;
      const prevY = arrow.y;
      arrow.y -= e.stats.arrowSpeed * dt;
      if (arrow.y < -30) { arrow.dead = true; continue; }
      let best: Target | null = null;
      for (const snake of e.snakes) {
        for (const el of snake.elements) {
          if (el.dead) continue;
          if (arrow.hit.has(`s${el.id}`)) continue;
          for (let i = 0; i < el.balls; i += 1) {
            const s = el.s - i * SPACING;
            if (s < 0 || s > PATH_LENGTH) continue;
            const pos = pointAt(s);
            if (Math.abs(pos.x - arrow.x) > BALL_R + 3) continue;
            if (pos.y < arrow.y - BALL_R || pos.y > prevY + BALL_R) continue;
            if (!best || pos.y > best.y) {
              best = { snake, section: el, x: pos.x, y: pos.y };
            }
          }
        }
      }
      if (best) {
        arrow.hit.add(`s${best.section.id}`);
        if (arrow.element) {
          // Elemental arrow: no pierce, only the hit section plus its
          // element's area. It is also the only arrow that can hurt a
          // steel section that is not frozen.
          applyElementalHit(best, damage, arrow.element);
          arrow.dead = true;
          if (e.phase !== "playing") return;
        } else if (steelBlocks(best)) {
          // Steel section: the normal arrow is blocked and stops here,
          // even with pierce left. Frozen steel does not block.
          arrow.dead = true;
        } else {
          applyDamage(best, damage);
          if (e.phase !== "playing") return;
          if (arrow.pierceLeft > 0) arrow.pierceLeft -= 1;
          else arrow.dead = true;
        }
      }
    }
    e.arrows = e.arrows.filter((a) => !a.dead);

    updateVisual(dt, true);

    e.hudTimer -= dt;
    if (e.hudTimer <= 0) { e.hudTimer = 0.15; syncHud(); }
  }

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      if (screenRef.current !== "battle") return;
      if (phaseRef.current === "playing") {
        const steps = speedRef.current;
        for (let i = 0; i < steps; i += 1) update(dt);
      } else if (phaseRef.current === "finished") {
        updateVisual(dt, false);
      }
      const canvas = canvasRef.current;
      if (canvas) drawScene(canvas, engine(), viewRef.current, now, saveRef.current.archerSkin);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Demon stage WARNING subtitle: hold the battle frozen under the
  // klaxon for a few seconds, then start fighting. Leaving during the
  // warning cancels the timer (phase/screen change runs the cleanup).
  useEffect(() => {
    if (screen !== "battle" || phase !== "warning") return;
    const t = window.setTimeout(() => {
      if (screenRef.current !== "battle" || phaseRef.current !== "warning") return;
      changePhase("playing");
      gameAudio.battleStart();
    }, 2800);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, phase]);

  // BGM + SFX: browsers need a user gesture before audio can start, so
  // unlock on the first press anywhere; keep toggles and music intensity
  // (menu vs battle) in sync with the save and the current screen.
  useEffect(() => {
    gameAudio.setEnabled(saveRef.current.sound, saveRef.current.music);
    const unlock = () => gameAudio.unlock();
    const onVisibility = () => gameAudio.setSuspended(document.hidden);
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    gameAudio.setEnabled(save.sound, save.music);
  }, [save.sound, save.music]);

  useEffect(() => {
    gameAudio.setMode(screen === "battle" && phase === "playing" ? "battle" : "menu");
  }, [screen, phase]);

  useEffect(() => {
    const dirFor = (key: string) =>
      key === "ArrowLeft" || key === "a" || key === "A" ? "left"
      : key === "ArrowRight" || key === "d" || key === "D" ? "right" : null;
    const down = (event: KeyboardEvent) => {
      const dir = dirFor(event.key);
      if (dir) { keysRef.current.add(dir); event.preventDefault(); }
    };
    const up = (event: KeyboardEvent) => {
      const dir = dirFor(event.key);
      if (dir) keysRef.current.delete(dir);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  useEffect(() => {
    if (screen === "talent") {
      const t = window.setTimeout(() => {
        nextTalentRef.current?.scrollIntoView({ block: "center", behavior: "auto" });
      }, 60);
      return () => window.clearTimeout(t);
    }
  }, [screen]);

  function canvasPos(event: ReactPointerEvent<HTMLCanvasElement>): { x: number; y: number } {
    const rect = event.currentTarget.getBoundingClientRect();
    const view = viewRef.current;
    return {
      x: (event.clientX - rect.left - view.ox) / view.scale,
      y: (event.clientY - rect.top - view.oy) / view.scale,
    };
  }
  function onPointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    // Dragging also works under the demon-stage WARNING so the player
    // can take position before the battle starts.
    if (phaseRef.current !== "playing" && phaseRef.current !== "warning") return;
    const x = Math.min(WORLD_W - 30, Math.max(30, canvasPos(event).x));
    engine().heroTargetX = x;
    if (phaseRef.current === "warning") engine().heroX = x;
  }
  function onPointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (
      (phaseRef.current !== "playing" && phaseRef.current !== "warning") ||
      event.buttons === 0
    ) return;
    const x = Math.min(WORLD_W - 30, Math.max(30, canvasPos(event).x));
    engine().heroTargetX = x;
    if (phaseRef.current === "warning") engine().heroX = x;
  }

  function buyTalent() {
    const current = saveRef.current;
    if (current.stars < TALENT_COST) {
      setNotice("星星不足：只有第一次過關章節才會發星星，重打和失敗都不發。");
      gameAudio.error();
      vibrate(60);
      return;
    }
    if (current.talent < TALENTS.length) {
      commitSave({ ...current, stars: current.stars - TALENT_COST, talent: current.talent + 1 });
      const node = TALENTS[current.talent];
      setNotice(
        current.talent + 1 === PIERCE_UNLOCK_TALENT
          ? `等級 ${current.talent + 1} 解鎖：${node?.name ?? ""}。😈 惡魔蛇也會開始出沒：血量較厚、會垂直射火球，中彈攻擊 -1、-2、-3…遞減，要閃躲！`
          : `等級 ${current.talent + 1} 解鎖：${node?.name ?? ""}`,
      );
      if (current.talent + 1 === ELEMENT_UNLOCK_TALENT && !current.element) {
        setPendingChapter(null);
        setShowElementChoice(true);
      }
    } else {
      commitSave({ ...current, stars: current.stars - TALENT_COST, endless: current.endless + 1 });
      setNotice("莉亞的攻擊力 +2（無盡天賦）");
    }
    gameAudio.talentUp();
    vibrate(30);
    window.setTimeout(() => {
      nextTalentRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
  }

  async function copyExport() {
    const code = encodeSave(saveRef.current);
    setExportCode(code);
    try {
      await navigator.clipboard.writeText(code);
      setNotice("存檔碼已複製，貼到記事本就能備份。");
    } catch {
      setNotice("複製失敗，請長按下方存檔碼手動複製。");
    }
  }
  function importSave() {
    const decoded = decodeSave(importText);
    if (!decoded) {
      setImportError("存檔碼讀不懂，請確認有完整貼上。");
      return;
    }
    setImportError("");
    commitSave(decoded);
    setNotice("存檔已匯入，進度接續完成。");
  }
  function resetSave() {
    commitSave({
      version: 2, stars: 0, talent: 0, endless: 0, highestUnlocked: 1,
      selectedChapter: 1, sound: saveRef.current.sound, music: saveRef.current.music,
      archerSkin: saveRef.current.archerSkin,
      element: null,
      demonStageRollChapter: 0,
      demonStageActive: false,
      stats: { wins: 0, fails: 0, kills: 0, plays: 0 }, updatedAt: Date.now(),
    });
    setConfirmReset(false);
    setNotice("存檔已重置，從第 1 章重新開始。");
  }

  const nextNode = TALENTS[save.talent];
  const chapterState =
    chapter < save.highestUnlocked ? "已通關" : chapter === save.highestUnlocked ? "進行中" : "未解鎖";
  // Rare demon stage candidate (chapter after every three: 4, 7, 10…).
  // On the frontier the roll is saved once made, so the home screen can
  // say whether this chapter already triggered; before the first start
  // it only shows the 50% chance, keeping the WARNING a surprise.
  const demonCandidate = isDemonStageChapter(chapter);
  const demonRollKnown =
    demonCandidate &&
    chapter >= save.highestUnlocked &&
    save.demonStageRollChapter === chapter;
  const demonKnownActive = demonRollKnown && save.demonStageActive;

  // ------------------------------------------------------------------ battle
  if (screen === "battle") {
    return (
      <div
        className={`flex h-dvh flex-col text-white select-none ${
          hud.demonStage ? "bg-[#1a0205]" : "bg-[#4c9a2a]"
        }`}
      >
        <SafeAreaTopScrim />
        {elementChoiceModal()}
        <div className="relative flex-1 overflow-hidden">
          <canvas
            ref={canvasRef}
            className="absolute inset-0 h-full w-full touch-none"
            aria-label={`第${engine().chapter}章${hud.demonStage ? "惡魔關卡，地獄戰場，" : ""}戰鬥畫面，拖動手指左右移動射手`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
          />
          {/* top progress + controls */}
          <div className="absolute inset-x-0 top-0 flex items-center gap-2 px-3 pt-2">
            <div className="h-3.5 flex-1 overflow-hidden rounded-full border border-black/25 bg-black/35">
              <div
                className="h-full rounded-full bg-gradient-to-r from-lime-300 to-yellow-300 transition-[width] duration-200"
                style={{ width: `${Math.round(hud.progress * 100)}%` }}
              />
            </div>
            <span className="rounded-full bg-black/40 px-2 py-0.5 text-xs font-bold">
              {hud.sectionsKilled}/{hud.sectionsTotal} 段
            </span>
            <button
              type="button"
              aria-label={speed === 1 ? "切換二倍速" : "切換一倍速"}
              className="rounded-full bg-black/45 px-2.5 py-1 text-xs font-black"
              onClick={() => {
                const next = speed === 1 ? 2 : 1;
                setSpeed(next);
                speedRef.current = next;
              }}
            >
              {speed}x
            </button>
            <button
              type="button"
              aria-label={save.music ? "關閉背景音樂" : "開啟背景音樂"}
              className="rounded-full bg-black/45 px-2.5 py-1 text-xs font-black"
              onClick={toggleMusic}
            >
              {save.music ? "🎵" : "🔇"}
            </button>
            <button
              type="button"
              aria-label={
                phase === "warning"
                  ? "惡魔關卡警告中，戰鬥即將開始"
                  : phase === "playing"
                    ? "暫停"
                    : "繼續"
              }
              className="rounded-full bg-black/45 px-2.5 py-1 text-xs font-black"
              onClick={() => {
                if (phase === "playing") changePhase("paused");
                else if (phase === "paused") changePhase("playing");
              }}
            >
              {phase === "warning" ? "⚠" : phase === "playing" ? "⏸" : "▶"}
            </button>
          </div>
          <div className="pointer-events-none absolute inset-x-0 top-9 text-center text-[11px] font-bold text-white/90 [text-shadow:0_1px_2px_rgba(0,0,0,0.6)]">
            {hud.demonStage
              ? "😈 惡魔關卡 x1.5 · 全蛇惡魔化（鋼鐵除外）· 紅線快閃！"
              : hud.demonsActive
                ? "😈 惡魔蛇火球垂直落下，看到紅色虛線快閃開！中彈攻擊遞減"
              : hud.element
                ? `拖動移動${save.archerSkin === "elf" || save.archerSkin === "archer" ? "莉亞" : ARCHER_SKIN_INFO[save.archerSkin].name} · 接綠球躲紅球 · 鋼鐵蛇要用${elementLabel(save.archerSkin)}打`
                : `拖動移動${save.archerSkin === "elf" || save.archerSkin === "archer" ? "莉亞" : ARCHER_SKIN_INFO[save.archerSkin].name} · 打掉搭載 +球的蛇段接住它 · -球掉下來要躲開`}
          </div>
          {hud.element && (
            <div
              className="pointer-events-none absolute top-14 left-3 flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-xs font-black"
              aria-label={`${ELEMENT_INFO[hud.element].name}充能 ${hud.elementCharge}／${ELEMENT_EVERY_VOLLEYS - 1}，${hud.elementCharge >= ELEMENT_EVERY_VOLLEYS - 1 ? "下一輪射出" : "集滿後下一輪射出"}`}
            >
              <span aria-hidden>{ELEMENT_INFO[hud.element].icon}</span>
              <span>{ELEMENT_INFO[hud.element].name}</span>
              <span className="flex gap-0.5" aria-hidden>
                {Array.from({ length: ELEMENT_EVERY_VOLLEYS - 1 }, (_, i) => (
                  <span
                    key={i}
                    className={`h-2 w-2 rounded-full ${
                      i < hud.elementCharge ? "bg-yellow-300" : "bg-white/30"
                    }`}
                  />
                ))}
              </span>
              {hud.elementCharge >= ELEMENT_EVERY_VOLLEYS - 1 && (
                <span className="text-yellow-300">下一輪！</span>
              )}
            </div>
          )}
          {hud.demonsActive && (
            <div
              className="pointer-events-none absolute top-14 right-3 flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-xs font-black text-orange-200"
              aria-label={`惡魔蛇火球已命中 ${hud.fireballHits} 發，下一發命中攻擊減 ${hud.fireballHits + 1}`}
            >
              <span aria-hidden>😈🔥</span>
              <span>下一發命中 攻擊 -{hud.fireballHits + 1}</span>
            </div>
          )}
          {/* back arrow, bottom-left like the reference */}
          <button
            type="button"
            aria-label="返回主畫面"
            className="absolute bottom-3 left-3 flex h-11 w-14 items-center justify-center rounded-xl bg-white/90 text-2xl font-black text-sky-700 shadow-lg active:scale-95"
            onClick={() => {
              if (phase === "playing") changePhase("paused");
              else leaveBattle();
            }}
          >
            ←
          </button>
          <div className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-sm font-black tracking-widest [text-shadow:0_1px_3px_rgba(0,0,0,0.7)]">
            第{engine().chapter}章{hud.demonStage ? " · 😈 惡魔關卡 · 獎勵 x1.5" : ""}
          </div>

          {phase === "warning" && (
            <div
              role="alert"
              aria-live="assertive"
              aria-label={`警告，惡魔關卡出現，第${engine().chapter}章全部蛇惡魔化，鋼鐵蛇除外，最終獎勵一點五倍，戰鬥即將開始`}
              className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/45 px-4"
            >
              <div className="demon-warning-stripes h-5 w-[110%] -rotate-1 shadow-lg" aria-hidden />
              <div className="demon-warning-slam mt-3 w-full max-w-md border-4 border-red-600 bg-black/85 px-4 py-5 text-center shadow-[0_0_45px_rgba(225,6,0,0.65)]">
                <div className="demon-warning-flash text-4xl font-black tracking-[0.28em] text-red-500 [text-shadow:0_0_18px_rgba(225,6,0,0.9)]">
                  ⚠ WARNING ⚠
                </div>
                <div className="mt-3 text-5xl leading-tight font-black tracking-widest text-white [text-shadow:0_3px_0_rgba(225,6,0,0.85)]">
                  惡魔關卡
                  <br />
                  出現！！
                </div>
                <div className="mt-3 text-sm font-black tracking-widest text-red-200">
                  第{engine().chapter}章 · 全蛇惡魔化（鋼鐵蛇除外）
                </div>
                <div className="mt-1 text-base font-black tracking-widest text-yellow-300">
                  最終獎勵 x{DEMON_STAGE_REWARD_MULT}
                </div>
                <div className="mt-3 text-xs font-bold tracking-[0.3em] text-red-300">
                  地獄戰場展開中……
                </div>
              </div>
              <div className="demon-warning-stripes mt-3 h-5 w-[110%] -rotate-1 shadow-lg" aria-hidden />
            </div>
          )}

          {phase === "paused" && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/55 px-6">
              <div
                className={`w-full max-w-xs rounded-3xl p-5 text-center shadow-2xl ${
                  hud.demonStage ? "bg-[#3b0710]" : "bg-[#14532d]"
                }`}
              >
                <div className="text-2xl font-black">
                  {hud.demonStage ? "😈 惡魔關卡 · 暫停中" : "暫停中"}
                </div>
                <p className="mt-1 text-sm text-lime-200">
                  {hud.demonStage ? "全蛇惡魔化（鋼鐵蛇除外）· 最終獎勵 x1.5 · " : ""}
                  攻擊 {hud.attack}（門加成 {hud.bonus >= 0 ? `+${hud.bonus}` : hud.bonus}）
                  {hud.element
                    ? ` · ${ELEMENT_INFO[hud.element].icon}${ELEMENT_INFO[hud.element].name}每5輪射出`
                    : ""}
                  {hud.demonsActive
                    ? ` · 😈火球已中 ${hud.fireballHits} 發，下一發攻擊 -${hud.fireballHits + 1}`
                    : ""}
                </p>
                <button
                  type="button"
                  className="mt-4 w-full rounded-2xl bg-yellow-400 py-3 text-lg font-black text-amber-900 active:scale-[0.98]"
                  onClick={() => changePhase("playing")}
                >
                  繼續戰鬥
                </button>
                <button
                  type="button"
                  className="mt-2 w-full rounded-2xl bg-white/15 py-3 font-bold active:scale-[0.98]"
                  onClick={leaveBattle}
                >
                  離開本章（不結算）
                </button>
              </div>
            </div>
          )}

          {phase === "finished" && result && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 px-6">
              <div
                className={`w-[120%] -rotate-2 py-3 text-center text-4xl font-black tracking-[0.3em] shadow-xl ${
                  result.demonStage
                    ? result.win
                      ? "bg-gradient-to-r from-red-800 via-orange-400 to-red-800 text-white"
                      : "bg-gradient-to-r from-black via-red-700 to-black text-white"
                    : result.win
                      ? "bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500 text-amber-900"
                      : "bg-gradient-to-r from-violet-700 via-violet-400 to-violet-700 text-white"
                }`}
              >
                {result.demonStage
                  ? result.win
                    ? "惡魔關卡勝利"
                    : "惡魔關卡失敗"
                  : result.win
                    ? "勝利"
                    : "失敗"}
              </div>
              <div className="mt-4 rounded-full bg-black/50 px-4 py-1 font-black">
                第{result.chapter}章{result.demonStage ? " · 😈 惡魔關卡" : ""}
              </div>
              <div
                className={`mt-4 w-full max-w-xs rounded-3xl p-4 text-center shadow-2xl ${
                  result.demonStage ? "bg-[#2b050b]/95" : "bg-[#173d2a]/95"
                }`}
              >
                <div className="text-xs font-bold tracking-widest text-lime-300">獎勵</div>
                <div className="mt-1 text-3xl font-black text-yellow-300">⭐ x{result.stars}</div>
                <div className="mt-2 space-y-0.5 text-sm text-lime-100">
                  {result.isFirstClear ? (
                    <>
                      <div>首次通關 +{result.base}</div>
                      {result.firstClear > 0 && <div>首通獎勵 +{result.firstClear}</div>}
                      {result.milestone > 0 && <div>進度里程碑 +{result.milestone}</div>}
                      {result.demonBonus > 0 && (
                        <div className="font-black text-orange-300">
                          😈 惡魔關卡最終獎勵 x{DEMON_STAGE_REWARD_MULT} +{result.demonBonus}
                        </div>
                      )}
                    </>
                  ) : result.win ? (
                    <div>
                      {result.demonStage ? "😈 惡魔關卡通關！" : ""}
                      這章已經通關過了，星星只有第一次過關才發
                      {result.demonStage ? "，x1.5 不重複發" : ""}
                    </div>
                  ) : (
                    <div>
                      推進 {Math.round(result.progress * 100)}% · 星星只有第一次過關才發
                    </div>
                  )}
                  <div className="text-lime-300">
                    消滅蛇段 {result.sectionsKilled}/{result.sectionsTotal}
                  </div>
                  {result.fireballHits > 0 && (
                    <div className="text-orange-300">
                      😈 被惡魔蛇火球打中 {result.fireballHits} 發
                    </div>
                  )}
                </div>
                {result.win && (
                  <button
                    type="button"
                    className="mt-4 w-full rounded-2xl bg-yellow-400 py-3 text-lg font-black text-amber-900 active:scale-[0.98]"
                    onClick={() => startChapter(result.chapter + 1)}
                  >
                    下一章 →
                  </button>
                )}
                <button
                  type="button"
                  className="mt-2 w-full rounded-2xl bg-lime-500 py-3 font-black text-lime-950 active:scale-[0.98]"
                  onClick={() => startChapter(result.chapter)}
                >
                  {result.win ? "再玩一次" : "再挑戰一次"}
                </button>
                <button
                  type="button"
                  className="mt-2 w-full rounded-2xl bg-white/15 py-3 font-bold active:scale-[0.98]"
                  onClick={leaveBattle}
                >
                  返回
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ talent
  if (screen === "talent") {
    const reversed = [...TALENTS].reverse();
    return (
      <div className="flex h-dvh flex-col bg-gradient-to-b from-[#3d7ea6] to-[#2b5f83] text-white select-none">
        <SafeAreaTopScrim />
        {elementChoiceModal()}
        <div className="flex items-center justify-between px-4 pt-3">
          <span className="rounded-full bg-black/45 py-1 pr-3 pl-1.5 text-sm font-black">
            ⭐ {save.stars}
          </span>
          <span className="text-xs font-bold text-sky-100">
            攻擊 {stats.attack} · {projectileLabel(save.archerSkin)} {stats.arrowsPerMember} · 小隊 {stats.members}
            {stats.pierce > 0 ? ` · 貫穿 ${stats.pierce}` : ""}
            {stats.element ? ` · ${ELEMENT_INFO[stats.element].icon}${ELEMENT_INFO[stats.element].name}` : ""}
          </span>
        </div>
        <div className="mx-auto mt-2 rounded-full bg-[#cdeef7] px-10 py-1.5 text-lg font-black tracking-widest text-[#1d4e63] shadow">
          祖瑪天賦
        </div>
        <div className="px-5 pt-2">{elementPicker()}</div>
        <div className="relative mt-3 flex-1 overflow-y-auto px-5 pb-4">
          <div className="relative mx-auto max-w-sm">
            <div className="absolute top-2 bottom-2 left-1/2 w-1.5 -translate-x-1/2 rounded bg-black/30" />
            {reversed.map((node) => {
              const owned = node.level <= save.talent;
              const isNext = node.level === save.talent + 1;
              return (
                <div
                  key={node.level}
                  ref={isNext ? nextTalentRef : undefined}
                  className="relative mb-2.5"
                >
                  <button
                    type="button"
                    aria-label={`等級${node.level} ${node.name}${owned ? "，已解鎖" : isNext ? "，點按升級" : "，未解鎖"}`}
                    onClick={() => {
                      if (isNext) buyTalent();
                      else if (!owned) setNotice(`先解鎖等級 ${save.talent + 1}，天賦要逐級往上點。`);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg border-b-4 px-3 py-2.5 text-left shadow-md transition active:scale-[0.99] ${
                      owned
                        ? node.special
                          ? "border-amber-700 bg-gradient-to-r from-amber-400 to-orange-400 text-amber-950"
                          : "border-sky-700 bg-gradient-to-r from-sky-300 to-sky-400 text-sky-950"
                        : node.special
                          ? "border-black/40 bg-gradient-to-r from-[#8a6a3b] to-[#6e542c] text-amber-100/80"
                          : "border-black/40 bg-gradient-to-r from-[#2e5a70] to-[#26505f] text-sky-100/70"
                    } ${isNext ? "ring-4 ring-yellow-300" : ""}`}
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 text-base ${
                        owned ? "border-lime-200 bg-lime-500" : "border-lime-900/50 bg-lime-800"
                      }`}
                    >
                      {node.kind === "squad" ? "🧑" : node.kind === "arrows" ? "🏹" : node.kind === "attack" ? "🌿" : "➹"}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-black">
                        等級:{node.level} {node.name}
                      </span>
                      {node.level === ELEMENT_UNLOCK_TALENT && (
                        <span className="block text-xs font-bold">
                          ＋ 解鎖元素箭 3 擇 1（爆炸／閃電／冰凍），鋼鐵蛇開始出沒
                        </span>
                      )}
                      {node.level === PIERCE_UNLOCK_TALENT && (
                        <span className="block text-xs font-bold">
                          ＋ 😈 惡魔蛇開始出沒：血厚、垂直火球要閃躲，中彈攻擊 -1、-2、-3…遞減（數量最多關卡段數 1/5）
                        </span>
                      )}
                      {isNext && <span className="text-xs font-bold">下一級 · 點按升級</span>}
                    </span>
                    {!owned && <span aria-hidden className="text-sm">🔒</span>}
                    {owned && <span aria-hidden className="font-black">✓</span>}
                  </button>
                </div>
              );
            })}
            {save.talent >= TALENTS.length && (
              <div
                ref={nextTalentRef}
                className="relative mb-2.5 rounded-lg border-b-4 border-amber-700 bg-gradient-to-r from-amber-400 to-orange-400 px-3 py-3 text-center font-black text-amber-950 shadow-md"
              >
                天賦全滿 · 無盡升級：莉亞的攻擊力 +2（已點 {save.endless} 次）
              </div>
            )}
          </div>
        </div>
        {notice && (
          <div className="px-5 pb-1 text-center text-sm font-bold text-yellow-200">{notice}</div>
        )}
        <div className="relative px-5 pt-1 pb-safe">
          <button
            type="button"
            aria-label="返回主畫面"
            className="absolute bottom-4 left-4 flex h-11 w-14 items-center justify-center rounded-xl bg-white/90 text-2xl font-black text-sky-700 shadow-lg active:scale-95"
            onClick={() => goScreen("home")}
          >
            ←
          </button>
          <button
            type="button"
            aria-label={`升級，花費星星 ${TALENT_COST}`}
            className={`mx-auto mb-3 block w-44 rounded-2xl border-b-4 py-2.5 text-center shadow-xl active:scale-[0.97] ${
              save.stars >= TALENT_COST
                ? "border-amber-600 bg-gradient-to-b from-yellow-300 to-amber-400 text-amber-900"
                : "border-slate-600 bg-slate-400/70 text-slate-800"
            }`}
            onClick={buyTalent}
          >
            <span className="block text-lg leading-tight font-black">升級</span>
            <span className="block text-sm leading-tight font-black">⭐ x{TALENT_COST}</span>
          </button>
          {nextNode && (
            <div className="pb-2 text-center text-xs font-bold text-sky-100">
              下一級：等級{nextNode.level} {nextNode.name}
            </div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------- save
  if (screen === "save") {
    return (
      <div className="h-dvh overflow-y-auto bg-gradient-to-b from-[#3d7ea6] to-[#2b5f83] text-white select-none">
        <SafeAreaTopScrim />
        {elementChoiceModal()}
        <div className="mx-auto max-w-md px-5 pt-4 pb-safe">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="返回主畫面"
              className="flex h-11 w-14 items-center justify-center rounded-xl bg-white/90 text-2xl font-black text-sky-700 shadow active:scale-95"
              onClick={() => goScreen("home")}
            >
              ←
            </button>
            <h1 className="text-xl font-black tracking-widest">存檔與設定</h1>
          </div>
          <div className="mt-4 rounded-3xl bg-white/10 p-4 text-sm leading-6">
            <div>⭐ 星星 {save.stars} · 天賦等級 {save.talent}{save.endless > 0 ? ` +無盡${save.endless}` : ""}{save.element ? ` · ${ELEMENT_INFO[save.element].icon}${ELEMENT_INFO[save.element].name}` : ""}</div>
            <div>進度：第 {save.highestUnlocked} 章 · 通關 {save.stats.wins} · 失敗 {save.stats.fails} · 消滅蛇段 {save.stats.kills}</div>
            <div>{saveOk ? "進度自動存在這支手機裡，遊玩不耗 token。" : "⚠ 本機存檔寫入失敗，請用存檔碼備份。"}</div>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              aria-label={save.music ? "關閉背景音樂" : "開啟背景音樂"}
              className="flex-1 rounded-2xl bg-white/15 py-3 font-black active:scale-[0.98]"
              onClick={toggleMusic}
            >
              背景音樂：{save.music ? "開 🎵" : "關 🔇"}
            </button>
            <button
              type="button"
              aria-label={save.sound ? "關閉音效" : "開啟音效"}
              className="flex-1 rounded-2xl bg-white/15 py-3 font-black active:scale-[0.98]"
              onClick={toggleSound}
            >
              音效：{save.sound ? "開 🔊" : "關 🔇"}
            </button>
          </div>
          <div className="mt-4">{archerSkinPicker()}</div>
          <div className="mt-4">{elementPicker()}</div>
          <button
            type="button"
            className="mt-4 w-full rounded-2xl bg-yellow-400 py-3 font-black text-amber-900 active:scale-[0.98]"
            onClick={() => void copyExport()}
          >
            匯出存檔碼（複製）
          </button>
          {exportCode && (
            <textarea
              readOnly
              aria-label="存檔碼"
              className="mt-2 h-20 w-full rounded-xl bg-black/30 p-2 text-xs break-all"
              value={exportCode}
              onFocus={(e) => e.currentTarget.select()}
            />
          )}
          <label className="mt-4 block text-sm font-bold" htmlFor="import-code">匯入存檔碼</label>
          <textarea
            id="import-code"
            className="mt-1 h-20 w-full rounded-xl bg-black/30 p-2 text-xs"
            placeholder="貼上存檔碼"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
          />
          {importError && <div className="mt-1 text-sm font-bold text-red-300">{importError}</div>}
          <button
            type="button"
            className="mt-2 w-full rounded-2xl bg-lime-500 py-3 font-black text-lime-950 active:scale-[0.98]"
            onClick={importSave}
          >
            匯入並接續進度
          </button>
          {notice && <div className="mt-3 text-center text-sm font-bold text-yellow-200">{notice}</div>}
          {!confirmReset ? (
            <button
              type="button"
              className="mt-6 w-full rounded-2xl bg-red-500/25 py-3 font-bold text-red-200 active:scale-[0.98]"
              onClick={() => setConfirmReset(true)}
            >
              重置存檔
            </button>
          ) : (
            <div className="mt-6 rounded-2xl bg-red-950/60 p-4 text-center">
              <div className="font-black">真的要全部重來？星星、天賦、章節都會歸零。</div>
              <div className="mt-3 flex gap-2">
                <button type="button" className="flex-1 rounded-xl bg-white/15 py-2.5 font-bold" onClick={() => setConfirmReset(false)}>
                  取消
                </button>
                <button type="button" className="flex-1 rounded-xl bg-red-500 py-2.5 font-black" onClick={resetSave}>
                  確定重置
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------- home
  return (
    <div className="flex h-dvh flex-col overflow-y-auto bg-gradient-to-b from-[#4a90b8] via-[#3d7ea6] to-[#2b5f83] text-white select-none">
      <SafeAreaTopScrim />
        {elementChoiceModal()}
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pt-3 pb-safe">
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-black/45 py-1 pr-3 pl-1.5 text-sm font-black">⭐ {save.stars}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={save.music ? "關閉背景音樂" : "開啟背景音樂"}
              className="rounded-full bg-black/35 px-2.5 py-1.5 text-sm font-black active:scale-95"
              onClick={toggleMusic}
            >
              {save.music ? "🎵" : "🔇"}
            </button>
            <button
              type="button"
              aria-label={save.sound ? "關閉音效" : "開啟音效"}
              className="rounded-full bg-black/35 px-2.5 py-1.5 text-sm font-black active:scale-95"
              onClick={toggleSound}
            >
              {save.sound ? "🔊" : "🔇"}
            </button>
            <button
              type="button"
              aria-label="存檔與設定"
              className="rounded-full bg-black/35 px-3 py-1.5 text-sm font-black active:scale-95"
              onClick={() => goScreen("save")}
            >
              ⚙ 存檔
            </button>
          </div>
        </div>

        <h1 className="mt-3 text-center text-3xl font-black tracking-[0.2em] text-yellow-200 [text-shadow:0_2px_0_rgba(0,0,0,0.35)]">
          祖瑪試煉
        </h1>
        <div className="mt-1 text-center text-xs font-bold text-sky-100">
          天賦等級 {save.talent} · 攻擊 {stats.attack} · {projectileLabel(save.archerSkin)} {stats.arrowsPerMember} · 小隊 {stats.members}
          {stats.pierce > 0 ? ` · 貫穿之箭 ${stats.pierce}` : ""}
          {stats.element ? ` · ${ELEMENT_INFO[stats.element].icon}${ELEMENT_INFO[stats.element].name}` : ""}
        </div>

        {/* chapter progress reward track */}
        <div className="mt-4 rounded-2xl bg-black/20 px-3 pt-2.5 pb-2">
          <div className="flex items-end justify-between">
            {MILESTONES.slice(0, 6).map((m) => {
              const claimed = save.highestUnlocked > m;
              const current = save.highestUnlocked === m;
              return (
                <div key={m} className="flex flex-col items-center gap-0.5">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-lg border-2 text-base ${
                      claimed
                        ? "border-yellow-300 bg-yellow-400"
                        : current
                          ? "border-yellow-200 bg-sky-300"
                          : "border-white/25 bg-white/10 opacity-60"
                    }`}
                  >
                    {claimed ? "✓" : "⭐"}
                  </span>
                  <span className="text-[10px] font-black">{m}章</span>
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/40">
            <div
              className="h-full bg-gradient-to-r from-lime-300 to-yellow-300"
              style={{ width: `${Math.min(100, ((save.highestUnlocked - 1) / 10) * 100)}%` }}
            />
          </div>
          <div className="mt-1 text-center text-[11px] font-bold text-sky-100">
            首通里程碑章節額外 +{MILESTONE_STARS} 星星
          </div>
        </div>

        <div className="mt-5 text-center text-xl font-black tracking-widest">第{chapter}章</div>
        <div className="mt-2 flex items-center justify-center gap-2">
          <button
            type="button"
            aria-label="上一章"
            disabled={chapter <= 1}
            className="flex h-12 w-10 items-center justify-center rounded-xl bg-white/20 text-xl font-black disabled:opacity-30 active:scale-95"
            onClick={() => commitSave({ ...saveRef.current, selectedChapter: Math.max(1, chapter - 1) })}
          >
            ◀
          </button>
          <div
            className={`relative w-56 overflow-hidden rounded-2xl border-4 shadow-xl ${
              demonKnownActive
                ? "border-red-500 bg-[#3b0710]"
                : demonCandidate
                  ? "border-red-300/90 bg-[#5da83c]"
                  : "border-lime-200/80 bg-[#5da83c]"
            }`}
          >
            <svg viewBox="0 0 420 760" className="block h-40 w-full" aria-hidden>
              <polyline
                points={PATH_POINTS.map(([x, y]) => `${x},${y}`).join(" ")}
                fill="none"
                stroke={demonKnownActive ? "#8a2f1b" : "#d9c08a"}
                strokeWidth="52" strokeLinejoin="round" strokeLinecap="round"
              />
              {Array.from({ length: 26 }, (_, i) => {
                const pos = pointAt(60 + i * 21);
                const colors = demonKnownActive
                  ? ["#4a1538", "#93356b", "#ff5a1f"]
                  : ["#f43f4e", "#2fb9e8", "#ffd23e"];
                return (
                  <circle key={i} cx={pos.x} cy={pos.y} r="17" fill={colors[Math.floor(i / 5) % 3]} />
                );
              })}
              <circle cx="210" cy="688" r="20" fill="#f7d08a" />
              <path d="M186 668 Q210 644 234 668" fill="none" stroke="#8a5a2b" strokeWidth="7" strokeLinecap="round" />
            </svg>
            {demonCandidate && (
              <div className="absolute top-1.5 right-1.5 rounded-full bg-red-700 px-2 py-0.5 text-[10px] font-black text-white shadow">
                {demonKnownActive
                  ? "😈 惡魔關卡"
                  : demonRollKnown
                    ? "😈 本章未觸發"
                    : "😈 50% 惡魔關卡"}
              </div>
            )}
            <div
              className={`absolute inset-x-0 bottom-0 bg-gradient-to-t pt-5 pb-1.5 text-center font-black ${
                demonKnownActive
                  ? "from-red-900/95 to-transparent"
                  : "from-lime-500/95 to-transparent"
              }`}
            >
              {chapterState}
            </div>
          </div>
          <button
            type="button"
            aria-label="下一章"
            disabled={chapter >= save.highestUnlocked}
            className="flex h-12 w-10 items-center justify-center rounded-xl bg-white/20 text-xl font-black disabled:opacity-30 active:scale-95"
            onClick={() =>
              commitSave({
                ...saveRef.current,
                selectedChapter: Math.min(save.highestUnlocked, chapter + 1),
              })
            }
          >
            ▶
          </button>
        </div>
        <div className="mt-2 text-center text-xs font-bold text-sky-100">
          一條蛇 {info.totalSections} 段相連{elementUnlocked && save.element ? " · 含鋼鐵蛇（普通箭格擋）" : ""}{pierceUnlocked && !demonKnownActive ? " · 含😈惡魔蛇（火球閃躲）" : ""}
          {chapter >= save.highestUnlocked
            ? ` · 首次過關 ⭐${info.winStars + info.firstClearBonus}${
                MILESTONES.includes(chapter) ? ` · 里程碑 +${MILESTONE_STARS}` : ""
              }`
            : " · 已通關，重打不發星星"}
          {demonCandidate && (
            <span className="font-black text-red-200">
              {demonKnownActive
                ? " · 😈 本章已觸發惡魔關卡：全蛇惡魔化（鋼鐵蛇除外）、地獄背景、最終獎勵 x1.5"
                : demonRollKnown
                  ? " · 😈 本章未觸發惡魔關卡（下一候選章重新判定）"
                  : chapter >= save.highestUnlocked
                    ? " · 😈 稀有惡魔關卡 50% 機率觸發：全蛇惡魔化（鋼鐵蛇除外）、地獄背景、最終獎勵 x1.5"
                    : " · 😈 重打有 50% 機率觸發惡魔關卡（獎勵不重複發）"}
            </span>
          )}
        </div>

        <div className="mt-3 flex items-stretch justify-center gap-2">
          <button
            type="button"
            className="w-36 rounded-2xl border-b-4 border-amber-600 bg-gradient-to-b from-yellow-300 to-amber-400 py-2.5 text-amber-900 shadow-xl active:scale-[0.97]"
            onClick={() => startChapter(chapter)}
          >
            <span className="block text-lg leading-tight font-black">新遊戲</span>
            <span className="block text-xs leading-tight font-black">🎟 x1</span>
          </button>
          <button
            type="button"
            className="w-28 rounded-2xl border-b-4 border-sky-800 bg-gradient-to-b from-sky-400 to-sky-500 py-2.5 shadow-xl active:scale-[0.97]"
            onClick={() => goScreen("talent")}
          >
            <span className="block text-lg leading-tight font-black">🌿 天賦</span>
            <span className="block text-xs leading-tight font-bold">
              {nextNode ? `下一級 ⭐${TALENT_COST}` : "已全滿"}
            </span>
          </button>
        </div>
        {save.stars >= TALENT_COST && nextNode && (
          <div className="mt-2 text-center text-sm font-black text-yellow-200">
            ⭐ 星星夠了，去天賦點等級 {nextNode.level}：{nextNode.name}
          </div>
        )}
        {elementUnlocked && !save.element && (
          <button
            type="button"
            className="mt-2 w-full rounded-2xl bg-yellow-400 py-2.5 font-black text-amber-900 active:scale-[0.98]"
            onClick={() => { setPendingChapter(null); setShowElementChoice(true); }}
          >
            ⚠ 先選元素箭（3 擇 1）才能開打
          </button>
        )}
        {notice && <div className="mt-1.5 text-center text-sm font-bold text-yellow-200">{notice}</div>}

        <div className="mt-3">{archerSkinPicker()}</div>
        <div className="mt-3">{elementPicker()}</div>
        <p className="mt-auto pt-4 pb-2 text-center text-xs leading-5 text-sky-100/90">
          {isBulletSkin(save.archerSkin) ? `拖動左右移動${ARCHER_SKIN_INFO[save.archerSkin].name}，子彈會自動連射（槍口火光＋退殼）。` : save.archerSkin === "swordsman" ? "拖動左右移動劍客，揮刀會自動連砍出月牙劍氣。" : "拖動左右移動莉亞，箭會自動連射。"}蛇的血量加厚了，蛇頭會一路突破到中段甚至更下面，別讓它衝過紅線。蛇身開局整條相連，打死中間的蛇段時前段會往回退、停在間隔處不會直接接回；打爆蛇段只會爆開、不會掉下來；+- 球本身沒血量，是搭載在蛇身上，
          打掉搭載它的那段蛇，球才會掉下來：綠色 +球接住加攻擊，紅色 -球躲開。越後面的蛇段血量越厚，要靠接 +球把攻擊疊上去才打得動；
          每局血量與 +- 球的位置、數值都會重新隨機，同章總難度相近，章節越後越難。消滅全部蛇段通關。
          天賦等級 {ELEMENT_UNLOCK_TALENT} 解鎖元素箭 3 擇 1（爆炸／閃電／冰凍）：每 4 輪普通射擊後第 5 輪額外射出，普通箭照常連射，元素箭不吃穿透。
          解鎖後灰色鋼鐵蛇會出沒，普通箭會被它格擋、穿不過去，必須用元素箭打倒（它血量較少；被冰凍時普通箭可以傷它）。
          天賦等級 {PIERCE_UNLOCK_TALENT} 點出貫穿之箭後，😈 惡魔蛇會出沒（數量不多，最多關卡蛇段總數的 1/5）：血量比較厚，還會蓄力後朝你垂直射下火球，
          看到紅色虛線就離開那一欄閃躲；每中一發攻擊遞減，第一發 -1、第二發 -2、第三發 -3，不同惡魔蛇之間累加（每局重新計算）。
          每隔三關後的下一關（第 4、7、10…章）有 50% 機率觸發稀有😈惡魔關卡：先跳 WARNING 警告字幕，接著背景變地獄、畫面上全部蛇變成惡魔蛇（鋼鐵蛇除外），
          最終獎勵 x1.5；同一章失敗重打維持同一次判定，通關後下一候選章重新判定。
          星星（天賦點數）只有第一次過關才會發，重打已通關的章節和失敗都不發。
        </p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ drawing

const FONT = `ui-rounded, "PingFang TC", "Microsoft JhengHei", sans-serif`;
const DECOR = Array.from({ length: 60 }, (_, i) => {
  const seed = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  const frac = seed - Math.floor(seed);
  const seed2 = Math.sin(i * 269.5 + 183.3) * 28001.8384;
  const frac2 = seed2 - Math.floor(seed2);
  return { x: frac * WORLD_W, y: frac2 * WORLD_H, kind: i % 4, r: 2 + frac * 3 };
});

function roundRect(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawScene(
  canvas: HTMLCanvasElement,
  e: Engine,
  view: { scale: number; ox: number; oy: number },
  now: number,
  skin: ArcherSkin,
) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const targetW = Math.round(rect.width * dpr);
  const targetH = Math.round(rect.height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const scale = Math.min(rect.width / WORLD_W, rect.height / WORLD_H);
  view.scale = scale;
  view.ox = (rect.width - WORLD_W * scale) / 2;
  view.oy = (rect.height - WORLD_H * scale) / 2;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = e.demonStage ? "#160205" : "#3f7d24";
  ctx.fillRect(0, 0, rect.width, rect.height);
  ctx.translate(view.ox, view.oy);
  ctx.scale(scale, scale);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, WORLD_W, WORLD_H);
  ctx.clip();

  // Ground: green meadow normally; in a demon stage the whole field
  // is hell — black-red cracked earth, lava seams, embers and ash
  // where the flowers and mushrooms used to be.
  const ground = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  if (e.demonStage) {
    ground.addColorStop(0, "#3d0710");
    ground.addColorStop(0.55, "#570b12");
    ground.addColorStop(1, "#24030a");
  } else {
    ground.addColorStop(0, "#67b83e");
    ground.addColorStop(0.6, "#57a834");
    ground.addColorStop(1, "#4c9a2a");
  }
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  for (const d of DECOR) {
    if (e.demonStage) {
      if (d.kind === 0) {
        // glowing ember
        const glow = 0.55 + Math.sin(now / 380 + d.x) * 0.3;
        ctx.fillStyle = `rgba(255,122,26,${glow.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 1.15, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffd23e";
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 0.45, 0, Math.PI * 2); ctx.fill();
      } else if (d.kind === 1) {
        // scorched rock patch
        ctx.fillStyle = "rgba(12,2,4,0.55)";
        ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 3.4, d.r * 1.8, 0.4, 0, Math.PI * 2); ctx.fill();
      } else if (d.kind === 2) {
        // lava pool
        ctx.fillStyle = "#c22e0e";
        ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 2.6, d.r * 1.25, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ff7a1a";
        ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 1.7, d.r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffd23e";
        ctx.beginPath(); ctx.ellipse(d.x - d.r * 0.4, d.y - d.r * 0.15, d.r * 0.7, d.r * 0.32, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        // glowing ground crack
        ctx.strokeStyle = "rgba(255,90,31,0.75)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(d.x - 9, d.y + 4);
        ctx.lineTo(d.x - 3, d.y - 1);
        ctx.lineTo(d.x + 2, d.y + 3);
        ctx.lineTo(d.x + 9, d.y - 3);
        ctx.stroke();
        ctx.strokeStyle = "rgba(255,210,62,0.65)";
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(d.x - 3, d.y - 1);
        ctx.lineTo(d.x + 2, d.y + 3);
        ctx.stroke();
      }
    } else if (d.kind === 0) {
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffd23e";
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 0.45, 0, Math.PI * 2); ctx.fill();
    } else if (d.kind === 1) {
      ctx.fillStyle = "rgba(46,110,28,0.5)";
      ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 3.2, d.r * 1.7, 0, 0, Math.PI * 2); ctx.fill();
    } else if (d.kind === 2) {
      ctx.fillStyle = "#e4572e";
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 1.5, Math.PI, 0); ctx.fill();
      ctx.fillStyle = "#fff3e0";
      ctx.fillRect(d.x - d.r * 0.7, d.y, d.r * 1.4, d.r * 1.1);
    } else {
      ctx.strokeStyle = "rgba(38,96,24,0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.quadraticCurveTo(d.x - 3, d.y - 7, d.x - 5, d.y - 10);
      ctx.moveTo(d.x, d.y);
      ctx.quadraticCurveTo(d.x + 3, d.y - 7, d.x + 5, d.y - 10);
      ctx.stroke();
    }
  }

  // Road: dirt normally, black basalt with a lava seam in hell. Kept
  // lighter than the demon bodies so the dark-violet chain and its
  // HP numbers stay readable on it.
  const tracePath = () => {
    ctx.beginPath();
    PATH_POINTS.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
  };
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  tracePath();
  ctx.strokeStyle = e.demonStage ? "#2a0705" : "#b99c63";
  ctx.lineWidth = 58;
  ctx.stroke();
  tracePath();
  ctx.strokeStyle = e.demonStage ? "#8a2f1b" : "#dcc48f";
  ctx.lineWidth = 50;
  ctx.stroke();
  if (e.demonStage) {
    tracePath();
    ctx.strokeStyle = "rgba(255,90,31,0.5)";
    ctx.lineWidth = 3;
    ctx.setLineDash([16, 22]);
    ctx.lineDashOffset = -now / 60;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // red fail line across the final drop
  const failPos = pointAt(FAIL_S);
  ctx.strokeStyle = "#ef2b4c";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(failPos.x - 24, failPos.y);
  ctx.lineTo(failPos.x + 24, failPos.y);
  ctx.stroke();

  // the one continuous snake chain
  for (const snake of e.snakes) drawSnake(ctx, snake, now, e.time);

  // demon fireball telegraphs: dashed vertical line down the locked
  // column plus a growing charge orb, so the player can step aside.
  for (const snake of e.snakes) {
    for (const el of snake.elements) {
      if (!el.demon || el.dead || el.chargeLeft <= 0) continue;
      const k = 1 - el.chargeLeft / FIREBALL_CHARGE_SECONDS;
      ctx.save();
      ctx.globalAlpha = 0.35 + k * 0.45;
      ctx.strokeStyle = "#ff3b1f";
      ctx.lineWidth = 2.5 + k * 2.5;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -now / 28;
      ctx.beginPath();
      ctx.moveTo(el.chargeX, el.chargeY + 16);
      ctx.lineTo(el.chargeX, ARCHER_Y + 38);
      ctx.stroke();
      ctx.setLineDash([]);
      // landing marker on the archer row
      ctx.globalAlpha = 0.5 + k * 0.5;
      ctx.strokeStyle = "#ff8a3d";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(el.chargeX, ARCHER_Y + 34, 24 + Math.sin(now / 90) * 3, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      drawFireball(ctx, el.chargeX, el.chargeY - 6, now, 0.45 + k * 0.75);
    }
  }
  // fireballs in flight: straight down, no homing
  for (const fb of e.fireballs) drawFireball(ctx, fb.x, fb.y, now, 1);

  // +- gate orbs dropping toward the archer: catch green, dodge red.
  // (Snake body balls never drop; destroyed sections burst in place.)
  for (const orb of e.fallingGates) {
    // +- balls are ~88px in the video, i.e. ~34 units across here.
    drawGateOrb(ctx, orb.x, orb.y, orb.value, now, orb.value, 17);
  }

  // arrows: glowing cyan arrows cut from the reference art (normal
  // composite so the cyan stays cyan on the bright road), with a short
  // fading trail under each tail.
  for (const arrow of e.arrows) {
    if (arrow.element) {
      if (arrow.kind === "bullet") drawElementalBullet(ctx, arrow.x, arrow.y, arrow.element, now);
      else if (arrow.kind === "sword") drawElementalSwordQi(ctx, arrow.x, arrow.y, arrow.element, now);
      else drawElementalArrow(ctx, arrow.x, arrow.y, arrow.element, now);
      continue;
    }
    if (arrow.kind === "bullet") {
      drawBullet(ctx, arrow.x, arrow.y, now);
      continue;
    }
    if (arrow.kind === "sword") {
      drawSwordQi(ctx, arrow.x, arrow.y, now);
      continue;
    }
    const grad = ctx.createLinearGradient(arrow.x, arrow.y + 52, arrow.x, arrow.y + 16);
    grad.addColorStop(0, "rgba(103,232,249,0)");
    grad.addColorStop(1, "rgba(103,232,249,0.35)");
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(arrow.x, arrow.y + 52);
    ctx.lineTo(arrow.x, arrow.y + 18);
    ctx.stroke();
    if (spriteReady(arrowImg)) {
      const h = 54;
      const w = (h * arrowImg.naturalWidth) / arrowImg.naturalHeight;
      ctx.drawImage(arrowImg, arrow.x - w / 2, arrow.y - 14, w, h);
    } else {
      ctx.fillStyle = "#a5f3fc";
      ctx.beginPath();
      ctx.moveTo(arrow.x, arrow.y - 13);
      ctx.lineTo(arrow.x - 4, arrow.y - 3);
      ctx.lineTo(arrow.x + 4, arrow.y - 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(165,243,252,0.95)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(arrow.x, arrow.y - 3);
      ctx.lineTo(arrow.x, arrow.y + 26);
      ctx.stroke();
    }
  }

  // elemental impact effects: explosion ring over its 3x3 grid, lightning
  // bolts to every zapped section, ice ring on the frozen section.
  for (const fx of e.effects) drawEffect(ctx, fx);

  // archers + bonus plaque. The draw animation is locked to the volley
  // rhythm: phase 0 is the instant a volley is released, phase 1 the next.
  const volleyPhase =
    e.phase === "playing"
      ? Math.min(1, Math.max(0, 1 - e.fireTimer * e.stats.fireRate))
      : null;
  for (const member of memberPositions(e.stats.members, e.heroX)) {
    drawArcher(ctx, member.x, ARCHER_Y, member.hero, now, e.time, volleyPhase, e.stats.arrowsPerMember, skin);
  }
  // ejected brass casings from the gun skins
  for (const c of e.casings) drawCasing(ctx, c);
  drawPlaque(ctx, e);

  // red flash when a fireball just hit the archer
  if (e.heroFlash > 0) {
    ctx.fillStyle = `rgba(255,60,20,${(e.heroFlash * 0.2).toFixed(3)})`;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  }

  // particles + floaters
  for (const p of e.particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const f of e.floaters) {
    ctx.globalAlpha = Math.max(0, 1 - f.life / f.maxLife);
    ctx.font = `900 ${f.size}px ${FONT}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = e.demonStage ? "rgba(40,4,6,0.9)" : "rgba(20,60,10,0.85)";
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  // Border: leafy vines normally, black rock spires with ember tips
  // in hell.
  if (e.demonStage) {
    ctx.fillStyle = "#12030a";
    for (let y = 6; y < WORLD_H; y += 26) {
      ctx.beginPath(); ctx.ellipse(4, y, 9, 15, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(WORLD_W - 4, y + 13, 9, 15, -0.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#ff5a1f";
    for (let y = 18; y < WORLD_H; y += 26) {
      const flicker = 0.7 + Math.sin(now / 240 + y) * 0.3;
      ctx.globalAlpha = flicker;
      ctx.beginPath(); ctx.ellipse(7, y, 4, 8, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(WORLD_W - 7, y + 13, 4, 8, 0.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else {
    ctx.fillStyle = "#2e6e1c";
    for (let y = 6; y < WORLD_H; y += 26) {
      ctx.beginPath(); ctx.ellipse(4, y, 9, 15, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(WORLD_W - 4, y + 13, 9, 15, -0.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#3f8f28";
    for (let y = 18; y < WORLD_H; y += 26) {
      ctx.beginPath(); ctx.ellipse(7, y, 6, 10, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(WORLD_W - 7, y + 13, 6, 10, 0.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawGateOrb(
  ctx: CanvasRenderingContext2D, x: number, y: number, value: number,
  now: number, pulseSeed: number, radius: number,
) {
  const green = value > 0;
  const pulse = 1 + Math.sin(now / 220 + pulseSeed) * 0.05;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pulse, pulse);
  const grad = ctx.createRadialGradient(-radius * 0.3, -radius * 0.35, 3, 0, 0, radius + 2);
  grad.addColorStop(0, green ? "#d9ffb0" : "#ffd0d0");
  grad.addColorStop(0.45, green ? "#5ed93e" : "#f43f4e");
  grad.addColorStop(1, green ? "#2f9e1f" : "#b3122e");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.font = `900 ${Math.round(radius * 0.88)}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = green ? "rgba(20,80,10,0.8)" : "rgba(90,0,20,0.8)";
  const label = value > 0 ? `+${value}` : `${value}`;
  ctx.strokeText(label, 0, 1);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, 0, 1);
  ctx.restore();
}

const STEEL_COLOR = { body: "#94a3b8", dark: "#475569", light: "#e2e8f0" };
/** Demon sections: dark violet-black body with ember light, so they
 *  read as a threat at a glance next to the bright normal sections. */
const DEMON_COLOR = { body: "#4a1538", dark: "#24081c", light: "#93356b" };

/** A demon fireball (or its charging orb, scaled by `scale`): glowing
 *  core with a flickering flame tail pointing up, against the fall. */
function drawFireball(
  ctx: CanvasRenderingContext2D, x: number, y: number, now: number, scale: number,
) {
  const flicker = 1 + Math.sin(now / 46 + x) * 0.14;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 34 * flicker);
  halo.addColorStop(0, "rgba(255,150,40,0.75)");
  halo.addColorStop(1, "rgba(255,60,10,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 34 * flicker, 0, Math.PI * 2);
  ctx.fill();
  // flame tail
  ctx.fillStyle = "#ff5a1f";
  ctx.beginPath();
  ctx.moveTo(-11, -4);
  ctx.quadraticCurveTo(-7, -30 * flicker, 0, -42 * flicker);
  ctx.quadraticCurveTo(7, -30 * flicker, 11, -4);
  ctx.quadraticCurveTo(0, 3, -11, -4);
  ctx.fill();
  ctx.fillStyle = "#ff9a2e";
  ctx.beginPath();
  ctx.moveTo(-7, -3);
  ctx.quadraticCurveTo(-4, -20 * flicker, 0, -28 * flicker);
  ctx.quadraticCurveTo(4, -20 * flicker, 7, -3);
  ctx.quadraticCurveTo(0, 2, -7, -3);
  ctx.fill();
  // core
  const core = ctx.createRadialGradient(-3, -3, 1, 0, 0, 15);
  core.addColorStop(0, "#fff7d6");
  core.addColorStop(0.45, "#ffd23e");
  core.addColorStop(0.8, "#ff7a1a");
  core.addColorStop(1, "#e63b12");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSnake(
  ctx: CanvasRenderingContext2D, snake: Snake, now: number, time: number,
) {
  // One continuous chain, drawn tail to head so front balls overlap the
  // ones behind. Balls still off the road (s < 0, tail yet to enter) are
  // skipped rather than clamped onto the entry point, so the entering
  // tail stays evenly spaced and connected to the section ahead.
  const alive = aliveElements(snake);
  for (let ei = alive.length - 1; ei >= 0; ei -= 1) {
    const el = alive[ei];
    if (!el) continue;
    const color = el.steel
      ? STEEL_COLOR
      : el.demon
        ? DEMON_COLOR
        : SECTION_COLORS[el.colorIdx] ?? SECTION_COLORS[0];
    if (!color) continue;
    const frozen = time < el.frozenUntil;
    for (let i = el.balls - 1; i >= 0; i -= 1) {
      const s = el.s - i * SPACING;
      if (s < 0 || s > PATH_LENGTH) continue;
      const pos = pointAt(s);
      drawBall(ctx, pos.x, pos.y, pos.angle, color, el.flash, 1, el.steel, frozen, el.demon);
    }
  }
  // +- balls mounted on their carrier section's body, smaller than the
  // body balls like the reference. They have no hp and no hp arc.
  for (const gate of snake.gates) {
    if (gate.dead) continue;
    const carrier = snake.elements.find((el) => el.id === gate.carrierId);
    if (!carrier || carrier.dead) continue;
    const s = carrier.s - gate.ballOffset * SPACING;
    if (s < 0 || s > PATH_LENGTH) continue;
    const pos = pointAt(s);
    drawGateOrb(ctx, pos.x, pos.y, gate.value, now, gate.id, 17);
  }
  // section HP numbers
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const el of alive) {
    const midS = el.s - ((el.balls - 1) / 2) * SPACING;
    if (midS < 0 || midS > PATH_LENGTH) continue;
    const pos = pointAt(midS);
    const label = String(Math.max(0, Math.ceil(el.hp)));
    // Later chapters and tail sections carry much bigger HP numbers;
    // shrink the digits so they stay on the body instead of spilling over
    // the neighbouring sections.
    const fontSize = label.length <= 3 ? 19 : label.length === 4 ? 16 : label.length === 5 ? 13 : 11;
    ctx.font = `900 ${fontSize}px ${FONT}`;
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = "rgba(0,0,0,0.72)";
    ctx.strokeText(label, pos.x, pos.y + 1);
    ctx.fillStyle =
      time < el.frozenUntil ? "#a5f3fc" : el.steel ? "#fde68a" : el.demon ? "#ffb37a" : "#ffffff";
    ctx.fillText(label, pos.x, pos.y + 1);
    if (el.demon) {
      ctx.font = `900 15px ${FONT}`;
      ctx.lineWidth = 3.5;
      const icon = time < el.frozenUntil ? "❄" : el.chargeLeft > 0 ? "🔥" : "😈";
      ctx.strokeText(icon, pos.x, pos.y - BALL_R - 6);
      ctx.fillText(icon, pos.x, pos.y - BALL_R - 6);
    } else if (el.steel) {
      ctx.font = `900 13px ${FONT}`;
      ctx.lineWidth = 3.5;
      ctx.strokeText(time < el.frozenUntil ? "❄" : "🛡", pos.x, pos.y - BALL_R - 4);
      ctx.fillText(time < el.frozenUntil ? "❄" : "🛡", pos.x, pos.y - BALL_R - 4);
    } else if (time < el.frozenUntil) {
      ctx.font = `900 15px ${FONT}`;
      ctx.lineWidth = 3.5;
      ctx.strokeText("❄", pos.x, pos.y - BALL_R - 4);
      ctx.fillText("❄", pos.x, pos.y - BALL_R - 4);
    }
  }
  // A head on the front of each separated part and a tail tip on its
  // rear, like the separate snakes in the video. Parts are split where
  // a break left a gap; the unbroken chain is a single part.
  let partIndex = 0;
  for (let i = 0; i < alive.length; i += 1) {
    const el = alive[i];
    if (!el) continue;
    const ahead = alive[i - 1];
    const behind = alive[i + 1];
    const isPartFront = !ahead || gapBetween(ahead, el) > SPACING;
    const isPartRear = !behind || gapBetween(el, behind) > SPACING;
    if (isPartFront) {
      const s = el.s + 12;
      if (s >= 0 && s <= PATH_LENGTH) {
        const pos = pointAt(s);
        drawHead(
          ctx, pos.x, pos.y, pos.angle,
          (snake.headColor + partIndex) % HEAD_COLORS.length, now, el.steel, el.demon,
        );
      }
      partIndex += 1;
    }
    if (isPartRear && behind) {
      // Tail tip pointing back toward the following part.
      const s = el.s - (el.balls - 1) * SPACING - BALL_R - 4;
      if (s >= 0 && s <= PATH_LENGTH) {
        const pos = pointAt(s);
        drawTailTip(ctx, pos.x, pos.y, pos.angle);
      }
    }
  }
}

function drawTailTip(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = "#e11d48";
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(10, -13);
  ctx.lineTo(-18, 0);
  ctx.lineTo(10, 13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawBall(
  ctx: CanvasRenderingContext2D, x: number, y: number, angle: number,
  color: { body: string; dark: string; light: string }, flash: number,
  alpha = 1, steel = false, frozen = false, demon = false,
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  const grad = ctx.createRadialGradient(-6, -9, 4, 0, 0, BALL_R);
  grad.addColorStop(0, color.light);
  grad.addColorStop(0.55, color.body);
  grad.addColorStop(1, color.dark);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  if (steel) {
    // armoured plate: dark rim + rivets, so steel reads at a glance
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R - 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#e2e8f0";
    for (const [rx, ry] of [[-14, -14], [14, -14], [-14, 14], [14, 14]] as const) {
      ctx.beginPath();
      ctx.arc(rx, ry, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (demon) {
    // ember rim, back spikes and glowing cracks
    ctx.strokeStyle = "#ff5a1f";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R - 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#2a0a20";
    for (const dx of [-13, 0, 13]) {
      ctx.beginPath();
      ctx.moveTo(dx - 6, -BALL_R + 7);
      ctx.lineTo(dx, -BALL_R - 8);
      ctx.lineTo(dx + 6, -BALL_R + 7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255,90,31,0.8)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,122,26,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-15, 6); ctx.lineTo(-6, 1); ctx.lineTo(-9, 12);
    ctx.moveTo(14, -8); ctx.lineTo(7, -2); ctx.lineTo(13, 7);
    ctx.stroke();
  }
  // scale chevrons
  ctx.strokeStyle = color.dark;
  ctx.globalAlpha = alpha * 0.55;
  ctx.lineWidth = 3;
  for (const dx of [-10, 1, 12]) {
    ctx.beginPath();
    ctx.moveTo(dx - 7, -13);
    ctx.lineTo(dx + 4, 0);
    ctx.lineTo(dx - 7, 13);
    ctx.stroke();
  }
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.ellipse(-7, -11, 8, 5, -0.5, 0, Math.PI * 2);
  ctx.fill();
  if (flash > 0) {
    ctx.globalAlpha = alpha * flash * 0.6;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha;
  }
  if (frozen) {
    // ice shell over the whole ball
    ctx.globalAlpha = alpha * 0.55;
    ctx.fillStyle = "#bae6fd";
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R + 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = "rgba(224,242,254,0.95)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, BALL_R - 1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-12, -16); ctx.lineTo(-3, -4); ctx.lineTo(-10, 8);
    ctx.moveTo(13, -13); ctx.lineTo(5, -1); ctx.lineTo(12, 12);
    ctx.stroke();
  }
  ctx.restore();
}

/** The elemental arrow in flight: a fat glowing arrow in the element's
 *  colour, clearly distinct from the cyan normal arrows. */
function drawElementalArrow(
  ctx: CanvasRenderingContext2D, x: number, y: number,
  kind: ElementKind, now: number,
) {
  const info = ELEMENT_INFO[kind];
  const pulse = 1 + Math.sin(now / 60) * 0.12;
  ctx.save();
  ctx.translate(x, y);
  // glow halo + trail
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 30 * pulse);
  halo.addColorStop(0, info.color);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 30 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  const trail = ctx.createLinearGradient(0, 58, 0, 10);
  trail.addColorStop(0, "rgba(0,0,0,0)");
  trail.addColorStop(1, info.color);
  ctx.strokeStyle = trail;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 58);
  ctx.lineTo(0, 12);
  ctx.stroke();
  // shaft + head
  ctx.strokeStyle = info.color;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 20);
  ctx.lineTo(0, -12);
  ctx.stroke();
  ctx.fillStyle = info.color;
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(-9, -8);
  ctx.lineTo(9, -8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(0, -19);
  ctx.lineTo(-4.5, -9);
  ctx.lineTo(4.5, -9);
  ctx.closePath();
  ctx.fill();
  ctx.font = `900 15px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(info.icon, 0, 16);
  ctx.restore();
}

/** Elemental impact visuals. */
function drawEffect(ctx: CanvasRenderingContext2D, fx: VisualEffect) {
  const k = Math.min(1, fx.life / fx.maxLife);
  const info = ELEMENT_INFO[fx.kind];
  ctx.save();
  if (fx.kind === "explosion") {
    // ring expanding to the exact splash radius, so the 3x3 grid the
    // player sees is the area that actually took damage
    ctx.globalAlpha = (1 - k) * 0.9;
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 6 - k * 4;
    ctx.beginPath();
    ctx.arc(fx.x, fx.y, EXPLOSION_RADIUS * (0.25 + 0.75 * k), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = (1 - k) * 0.35;
    ctx.fillStyle = "#ffd23e";
    ctx.beginPath();
    ctx.arc(fx.x, fx.y, EXPLOSION_RADIUS * (0.25 + 0.75 * k), 0, Math.PI * 2);
    ctx.fill();
  } else if (fx.kind === "lightning") {
    ctx.globalAlpha = (1 - k) * 0.95;
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = "round";
    for (const bolt of fx.bolts) {
      // jagged bolt from the impact point to each zapped section
      const mx = (fx.x + bolt.x) / 2 + (Math.sin(bolt.x * 12.9 + bolt.y) * 18);
      const my = (fx.y + bolt.y) / 2 + (Math.cos(bolt.y * 7.7 + bolt.x) * 18);
      ctx.beginPath();
      ctx.moveTo(fx.x, fx.y);
      ctx.lineTo(mx, my);
      ctx.lineTo(bolt.x, bolt.y);
      ctx.stroke();
    }
    ctx.fillStyle = "#f5d0fe";
    ctx.beginPath();
    ctx.arc(fx.x, fx.y, 10 * (1 - k) + 3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.globalAlpha = (1 - k) * 0.9;
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(fx.x, fx.y, 26 + k * 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = `900 ${22 + k * 10}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("❄", fx.x, fx.y);
  }
  ctx.restore();
}

function drawHead(
  ctx: CanvasRenderingContext2D, x: number, y: number, angle: number,
  colorIdx: number, now: number, steel = false, demon = false,
) {
  const base = HEAD_COLORS[colorIdx] ?? HEAD_COLORS[0];
  if (!base) return;
  const color = steel
    ? { body: "#94a3b8", crest: "#475569", eye: "#fbbf24" }
    : demon
      ? { body: "#4a1538", crest: "#ff5a1f", eye: "#ffb020" }
      : base;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const wag = Math.sin(now / 130) * 0.06;
  ctx.rotate(wag);
  // Head is wider than the body in the video (~170px vs 123px body).
  ctx.scale(1.3, 1.3);
  // crest spikes
  ctx.fillStyle = color.crest;
  for (const [dx, dy, len] of [[-14, -10, 16], [-17, 0, 19], [-14, 10, 16]] as const) {
    ctx.beginPath();
    ctx.moveTo(dx, dy - 5);
    ctx.lineTo(dx - len, dy);
    ctx.lineTo(dx, dy + 5);
    ctx.closePath();
    ctx.fill();
  }
  if (demon) {
    // curved horns sweeping back from the skull
    ctx.fillStyle = "#1c0614";
    ctx.strokeStyle = "rgba(255,90,31,0.85)";
    ctx.lineWidth = 1.6;
    for (const dy of [-13, 13]) {
      ctx.beginPath();
      ctx.moveTo(-2, dy);
      ctx.quadraticCurveTo(-18, dy * 1.7, -30, dy * 1.35);
      ctx.quadraticCurveTo(-16, dy * 0.95, -6, dy * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  // skull
  const grad = ctx.createRadialGradient(2, -6, 4, 0, 0, 24);
  grad.addColorStop(0, color.body);
  grad.addColorStop(1, color.body);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(2, 0, 23, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 2;
  ctx.stroke();
  // snout + jaw
  ctx.fillStyle = color.body;
  ctx.beginPath();
  ctx.ellipse(18, 3, 12, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7f1d2d";
  ctx.beginPath();
  ctx.ellipse(20, 6, 9, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // fangs
  ctx.fillStyle = "#ffffff";
  for (const dy of [1, 10]) {
    ctx.beginPath();
    ctx.moveTo(24, dy);
    ctx.lineTo(27, dy + 2);
    ctx.lineTo(23, dy + 5);
    ctx.closePath();
    ctx.fill();
  }
  // tongue
  ctx.strokeStyle = "#ff5d8f";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(28, 6);
  ctx.lineTo(36, 6);
  ctx.moveTo(36, 6);
  ctx.lineTo(40, 2.5);
  ctx.moveTo(36, 6);
  ctx.lineTo(40, 9.5);
  ctx.stroke();
  // angry eyes
  for (const dy of [-9, 9]) {
    ctx.fillStyle = "#1a1a1a";
    ctx.beginPath();
    ctx.ellipse(8, dy, 7.5, 6, dy < 0 ? -0.5 : 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color.eye;
    ctx.beginPath();
    ctx.ellipse(9.5, dy, 3.4, 4.4, dy < 0 ? -0.5 : 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.beginPath();
    ctx.ellipse(10.5, dy, 1.4, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}


/** A bullet in flight (gun skins): small copper slug with a bright
 *  tracer, clearly not an arrow — no shaft, no fletching. */
function drawBullet(ctx: CanvasRenderingContext2D, x: number, y: number, now: number) {
  const flicker = 0.85 + Math.sin(now / 34 + x) * 0.15;
  ctx.save();
  ctx.translate(x, y);
  // tracer
  const trail = ctx.createLinearGradient(0, 40, 0, 6);
  trail.addColorStop(0, "rgba(255,170,40,0)");
  trail.addColorStop(1, `rgba(255,196,64,${0.55 * flicker})`);
  ctx.strokeStyle = trail;
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 40);
  ctx.lineTo(0, 7);
  ctx.stroke();
  // glow
  const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 13);
  halo.addColorStop(0, "rgba(255,214,110,0.75)");
  halo.addColorStop(1, "rgba(255,150,30,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.fill();
  // slug: pointed copper tip over a darker base
  const slug = ctx.createLinearGradient(-3.4, 0, 3.4, 0);
  slug.addColorStop(0, "#8a4b16");
  slug.addColorStop(0.38, "#f2b05e");
  slug.addColorStop(0.62, "#ffe1a3");
  slug.addColorStop(1, "#a85f1d");
  ctx.fillStyle = slug;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.quadraticCurveTo(3.6, -5, 3.4, 1);
  ctx.lineTo(3.4, 7);
  ctx.lineTo(-3.4, 7);
  ctx.lineTo(-3.4, 1);
  ctx.quadraticCurveTo(-3.6, -5, 0, -11);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(90,45,5,0.65)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#5b4632";
  ctx.fillRect(-3.4, 4.6, 6.8, 2.4);
  ctx.restore();
}

/**
 * Sword-qi in flight (swordsman skin): a glowing crescent moon blade
 * flying point-up. Its total width is 12 units, the same as the
 * glowing arrow's width, so the hit column reads identically.
 */
function drawSwordQi(ctx: CanvasRenderingContext2D, x: number, y: number, now: number) {
  const flicker = 0.85 + Math.sin(now / 40 + x) * 0.15;
  ctx.save();
  ctx.translate(x, y);
  // fading trail under the crescent
  const trail = ctx.createLinearGradient(0, 44, 0, 8);
  trail.addColorStop(0, "rgba(165,243,252,0)");
  trail.addColorStop(1, `rgba(165,243,252,${0.4 * flicker})`);
  ctx.strokeStyle = trail;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 44);
  ctx.lineTo(0, 10);
  ctx.stroke();
  // halo
  const halo = ctx.createRadialGradient(0, -2, 1, 0, -2, 15);
  halo.addColorStop(0, `rgba(207,250,254,${0.65 * flicker})`);
  halo.addColorStop(1, "rgba(103,232,249,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, -2, 15, 0, Math.PI * 2);
  ctx.fill();
  // crescent: outer edge bulging up, inner edge scooped, tips down.
  // Tips at x = -6 / +6: 12 units wide, same as the arrow.
  const blade = ctx.createLinearGradient(0, -16, 0, 12);
  blade.addColorStop(0, "#ffffff");
  blade.addColorStop(0.45, "#cffafe");
  blade.addColorStop(1, "#22d3ee");
  ctx.fillStyle = blade;
  ctx.beginPath();
  ctx.moveTo(-6, 11);
  ctx.quadraticCurveTo(-5.5, -8, 0, -16);
  ctx.quadraticCurveTo(5.5, -8, 6, 11);
  ctx.quadraticCurveTo(3, -1, 0, -3.5);
  ctx.quadraticCurveTo(-3, -1, -6, 11);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(8,145,178,0.8)";
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();
}

/** Elemental shot for the swordsman: a fat glowing elemental crescent. */
function drawElementalSwordQi(
  ctx: CanvasRenderingContext2D, x: number, y: number,
  kind: ElementKind, now: number,
) {
  const info = ELEMENT_INFO[kind];
  const pulse = 1 + Math.sin(now / 60) * 0.12;
  ctx.save();
  ctx.translate(x, y);
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 30 * pulse);
  halo.addColorStop(0, info.color);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 30 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.scale(1.7 * pulse, 1.7 * pulse);
  const blade = ctx.createLinearGradient(0, -16, 0, 12);
  blade.addColorStop(0, "#ffffff");
  blade.addColorStop(0.45, info.color);
  blade.addColorStop(1, info.color);
  ctx.fillStyle = blade;
  ctx.beginPath();
  ctx.moveTo(-6, 11);
  ctx.quadraticCurveTo(-5.5, -8, 0, -16);
  ctx.quadraticCurveTo(5.5, -8, 6, 11);
  ctx.quadraticCurveTo(3, -1, 0, -3.5);
  ctx.quadraticCurveTo(-3, -1, -6, 11);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = info.color;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  ctx.font = `900 14px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(info.icon, 0, 24);
  ctx.restore();
}

/** Elemental shot for a gun skin: a fat glowing elemental bullet. */
function drawElementalBullet(
  ctx: CanvasRenderingContext2D, x: number, y: number,
  kind: ElementKind, now: number,
) {
  const info = ELEMENT_INFO[kind];
  const pulse = 1 + Math.sin(now / 60) * 0.12;
  ctx.save();
  ctx.translate(x, y);
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 30 * pulse);
  halo.addColorStop(0, info.color);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 30 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  const trail = ctx.createLinearGradient(0, 56, 0, 10);
  trail.addColorStop(0, "rgba(0,0,0,0)");
  trail.addColorStop(1, info.color);
  ctx.strokeStyle = trail;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 56);
  ctx.lineTo(0, 12);
  ctx.stroke();
  // big elemental slug
  const slug = ctx.createLinearGradient(-6, 0, 6, 0);
  slug.addColorStop(0, info.color);
  slug.addColorStop(0.45, "#ffffff");
  slug.addColorStop(1, info.color);
  ctx.fillStyle = slug;
  ctx.beginPath();
  ctx.moveTo(0, -19);
  ctx.quadraticCurveTo(6.4, -8, 6, 2);
  ctx.lineTo(6, 12);
  ctx.lineTo(-6, 12);
  ctx.lineTo(-6, 2);
  ctx.quadraticCurveTo(-6.4, -8, 0, -19);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = info.color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = `900 14px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(info.icon, 0, 22);
  ctx.restore();
}

/** Ejected brass casing tumbling away from a gun skin. */
function drawCasing(ctx: CanvasRenderingContext2D, c: Casing) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, 1 - c.life / c.maxLife);
  ctx.translate(c.x, c.y);
  ctx.rotate(c.rot);
  const grad = ctx.createLinearGradient(-2.2, 0, 2.2, 0);
  grad.addColorStop(0, "#9a6a1c");
  grad.addColorStop(0.5, "#ffd873");
  grad.addColorStop(1, "#b07f24");
  ctx.fillStyle = grad;
  roundRect(ctx, -2.2, -4, 4.4, 8, 1.2);
  ctx.fill();
  ctx.fillStyle = "#7c5514";
  ctx.fillRect(-2.6, 3, 5.2, 1.8); // rim
  ctx.restore();
}

/**
 * An 18-frame sheet skin (gunner / soldier / swordsman), frame-
 * animated from the player's sprite sheet: the cycle starts on the
 * muzzle-flash / slash-arc frame the instant a volley fires (phase
 * 0), runs through smoke / follow-through and lowering frames, then
 * raises the weapon again ready for the next shot, so the animation
 * stays locked to the volley rhythm (the soldier's rifle reads as
 * automatic fire with the bullet stream, casings and gunshot
 * sound). Idle cycles the weapon-down frames. Feet stay planted at
 * y + 34 like the other skins.
 */
function drawFrameShooter(
  ctx: CanvasRenderingContext2D, x: number, y: number, hero: boolean,
  now: number, phase: number | null, sheet: FrameSheet,
) {
  const h = hero ? sheet.heroH : sheet.heroH - 14;
  const w = (h * sheet.cellW) / sheet.cellH;
  const feetY = y + 34;
  let cell: number;
  if (phase !== null) {
    // 18 frames per volley starting at the flash / slash frame:
    // fire -> smoke / follow-through -> lower -> raise -> next shot.
    cell = (sheet.startFrame + Math.floor(phase * 18)) % 18;
  } else {
    const step = Math.floor(now / 420 + x) % 4;
    cell = [16, 17, 0, 17][step] ?? 0;
  }
  const bob = phase === null ? Math.sin(now / 420 + x) * 1.1 : 0;
  ctx.save();
  ctx.translate(x, feetY + bob);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(0, 2 - bob, w * 0.2, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(
    sheet.img,
    cell * sheet.cellW, 0, sheet.cellW, sheet.cellH,
    -w * sheet.originX, -h * sheet.originY, w, h,
  );
  ctx.restore();
}

/**
 * The archer look (back view),
 * frame-animated from its sprite sheet: the bow attack is locked
 * to the volley rhythm so the release frame lands on the instant a
 * volley fires (phase 0), then she recovers, raises the bow and draws
 * to full aim before the next shot. Idle (paused / finished) cycles
 * the standby-bow frames. Feet stay planted at y + 34 like the elf
 * archer; the arrows in flight stay the glowing cyan ones either way.
 */
function drawBowSprite(
  ctx: CanvasRenderingContext2D, x: number, y: number, hero: boolean,
  now: number, phase: number | null, sheet: BowSheet,
) {
  const heroH = sheet.displayH ?? 82;
  const h = hero ? heroH : heroH - 12;
  const w = (h * sheet.cellW) / sheet.cellH;
  const feetY = y + 34;
  let cell: number;
  let draw = 0; // 0 = just released, 1 = full draw, for the charge glow
  if (phase !== null) {
    // Start the cycle at the release frame so phase 0 (volley fired)
    // matches the sprite, then raise/draw back to full aim.
    cell = (sheet.releaseFrame + Math.floor(phase * sheet.attackFrames))
      % sheet.attackFrames;
    const t = Math.min(1, Math.max(0, (phase - 0.3) / 0.55));
    draw = t * t * (3 - 2 * t);
  } else {
    const step = Math.floor(now / 420 + x) % 4;
    cell = sheet.attackFrames + (step === 3 ? 1 : step);
  }
  const bob = phase === null ? Math.sin(now / 420 + x) * 1.1 : 0;

  ctx.save();
  ctx.translate(x, feetY + bob);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(0, 2 - bob, w * 0.32, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // charge glow at the bow (right hand) while she draws
  if (draw > 0.03) {
    const gx = w * (sheet.glowX ?? 0.34);
    const gy = -h * (sheet.glowY ?? 0.52);
    const glow = ctx.createRadialGradient(gx, gy, 2, gx, gy, w * 0.55);
    glow.addColorStop(0, `rgba(165,243,252,${0.45 * draw})`);
    glow.addColorStop(1, "rgba(165,243,252,0)");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(gx, gy, w * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.imageSmoothingEnabled = sheet.smooth ?? false;
  ctx.drawImage(
    sheet.img,
    cell * sheet.cellW, 0, sheet.cellW, sheet.cellH,
    -w * sheet.originX, -h * sheet.originY, w, h,
  );
  ctx.restore();
}

/**
 * The elf archer from the reference art, animated procedurally around the
 * volley rhythm (one cycle per shot, ~0.267s): after a release the bow
 * kicks down and the body springs back, then the string is drawn down
 * toward her head with a glowing arrow nocked and charge light building
 * at the bow, trembling at full draw until the next release. The single
 * source image has no separate arm frames, so the draw is sold with the
 * bow layer flexing/raising, the dynamic string, the nocked arrow and
 * the body squash instead. `phase` is null when not fighting (idle bob,
 * string at rest). Feet stay planted at y + 34 like the old archer.
 */
function drawArcher(
  ctx: CanvasRenderingContext2D, x: number, y: number, hero: boolean,
  now: number, time: number, phase: number | null, arrowsPerMember: number,
  skin: ArcherSkin,
) {
  const bowSheet = BOW_SHEETS[skin];
  if (bowSheet && spriteReady(bowSheet.img)) {
    drawBowSprite(ctx, x, y, hero, now, phase, bowSheet);
    return;
  }
  const frameSheet = FRAME_SHEETS[skin];
  if (frameSheet && spriteReady(frameSheet.img)) {
    drawFrameShooter(ctx, x, y, hero, now, phase, frameSheet);
    return;
  }
  if (!spriteReady(archerBodyImg) || !spriteReady(archerBowImg)) {
    drawArcherVector(ctx, x, y, hero, now, time);
    return;
  }
  const w = hero ? 66 : 56;
  const h = w * ARCHER_ASPECT;
  const feetY = y + 34;

  let draw = 0; // 0 = string at rest, 1 = full draw
  let recoil = 0; // release kick, decays after each volley
  if (phase !== null) {
    const t = Math.min(1, Math.max(0, (phase - 0.14) / 0.68));
    draw = t * t * (3 - 2 * t); // smoothstep pull
    if (phase > 0.82) draw += Math.sin(now / 28 + x) * 0.012; // full-draw tremble
    recoil = Math.exp(-phase * 7);
  }
  const bob = phase === null ? Math.sin(now / 320 + x) * 1.4 : Math.sin(now / 180 + x) * 0.5;
  const sway = Math.sin(now / 620 + x * 0.7) * 0.012 - draw * 0.014;
  const squashY = 1 - draw * 0.032 + recoil * 0.034;
  const bowLift = -draw * 3.2 + recoil * 2.6;
  const bowFlexX = 1 - draw * 0.035 + recoil * 0.012;
  const nockDrop = draw * h * 0.185 - recoil * 1.5;

  ctx.save();
  ctx.translate(x, feetY + bob);
  ctx.rotate(sway);
  // ground shadow (the art's own shadow was cut away)
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(0, 2 - bob, w * 0.3, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // body, squashing around the feet as she draws
  ctx.save();
  ctx.scale(1 + draw * 0.012, squashY);
  ctx.drawImage(archerBodyImg, -w / 2, -h, w, h);
  ctx.restore();

  // geometry inside the sprite frame (fractions measured on the art):
  // bow tips, and the string's rest point at the bow's centre band.
  const tipY = -h + h * 0.25 + bowLift;
  const tipLX = (-w / 2 + w * 0.098) * bowFlexX;
  const tipRX = (-w / 2 + w * 0.905) * bowFlexX;
  const nockX = 0;
  const nockY = -h + h * 0.138 + bowLift + nockDrop;

  // charge glow at the bow while drawing
  if (draw > 0.03) {
    const glow = ctx.createRadialGradient(0, nockY - h * 0.04, 2, 0, nockY - h * 0.04, w * 0.42);
    glow.addColorStop(0, `rgba(165,243,252,${0.5 * draw})`);
    glow.addColorStop(1, "rgba(165,243,252,0)");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, nockY - h * 0.04, w * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // bowstring: tips to the pulled nock point
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  ctx.lineWidth = 1.4;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(tipLX, tipY);
  ctx.lineTo(nockX, nockY);
  ctx.lineTo(tipRX, tipY);
  ctx.stroke();

  // nocked glowing arrows, pulled down with the string, gone on release
  if (phase !== null && draw > 0.04 && spriteReady(arrowImg)) {
    const ah = h * 0.54;
    const aw = (ah * arrowImg.naturalWidth) / arrowImg.naturalHeight;
    ctx.save();
    ctx.globalAlpha = Math.min(1, draw * 2.4);
    for (let i = 0; i < arrowsPerMember; i += 1) {
      const offset = (i - (arrowsPerMember - 1) / 2) * 15;
      ctx.drawImage(arrowImg, offset - aw / 2, nockY + 3 - ah, aw, ah);
    }
    ctx.restore();
  }

  // bow layer on top, flexing as the string pulls
  ctx.save();
  ctx.translate(0, bowLift);
  ctx.scale(bowFlexX, 1);
  ctx.drawImage(archerBowImg, -w / 2, -h, w, h);
  ctx.restore();

  ctx.restore();
}

/** Original hand-drawn archer, kept only as a pre-load fallback. */
function drawArcherVector(
  ctx: CanvasRenderingContext2D, x: number, y: number, hero: boolean, now: number, time: number,
) {
  const bob = Math.sin(now / 180 + x) * 1.6;
  const s = hero ? 1.18 : 1;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(s, s);
  // shadow
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(0, 30 - bob, 17, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // dress
  ctx.fillStyle = hero ? "#1f9d8a" : "#3b82c4";
  ctx.beginPath();
  ctx.moveTo(-13, 28);
  ctx.quadraticCurveTo(-11, 2, -6, -6);
  ctx.lineTo(6, -6);
  ctx.quadraticCurveTo(11, 2, 13, 28);
  ctx.quadraticCurveTo(0, 33, -13, 28);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillRect(-13, 24, 26, 3.5);
  // arms raised to the bow
  ctx.strokeStyle = "#f2c894";
  ctx.lineWidth = 5.5;
  ctx.lineCap = "round";
  const recoil = Math.sin(time * Math.PI * 2 * 3.75) * 1.2;
  ctx.beginPath();
  ctx.moveTo(-5, -2);
  ctx.quadraticCurveTo(-16, -14, -19, -26 + recoil);
  ctx.moveTo(5, -2);
  ctx.quadraticCurveTo(16, -14, 19, -26 + recoil);
  ctx.stroke();
  // hair (back of head, seen from behind like the reference)
  const hair = ctx.createLinearGradient(0, -30, 0, 16);
  hair.addColorStop(0, "#f7d08a");
  hair.addColorStop(1, "#e8a94e");
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.ellipse(0, -12, 12, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 2, 8.5, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  // hair ornament
  ctx.fillStyle = "#2fb9e8";
  ctx.beginPath();
  ctx.arc(10, -20, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(10, -20, 1.7, 0, Math.PI * 2);
  ctx.fill();
  // bow overhead
  ctx.strokeStyle = "#7a4a21";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, -14 + recoil, 24, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 1.4;
  const bx = Math.cos(Math.PI * 1.12) * 24;
  const by = -14 + recoil + Math.sin(Math.PI * 1.12) * 24;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(0, -26 + recoil);
  ctx.lineTo(-bx, by);
  ctx.stroke();
  ctx.restore();
}

function drawPlaque(ctx: CanvasRenderingContext2D, e: Engine) {
  const pulse = 1 + e.plaquePulse * 0.22;
  ctx.save();
  ctx.translate(e.heroX, ARCHER_Y - 80);
  ctx.scale(pulse, pulse);
  // glow cone down to the archer
  const cone = ctx.createLinearGradient(0, 14, 0, 44);
  cone.addColorStop(0, "rgba(190,242,100,0.35)");
  cone.addColorStop(1, "rgba(190,242,100,0)");
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(-30, 12);
  ctx.lineTo(30, 12);
  ctx.lineTo(10, 46);
  ctx.lineTo(-10, 46);
  ctx.closePath();
  ctx.fill();
  const positive = e.bonus >= 0;
  const grad = ctx.createLinearGradient(0, -17, 0, 17);
  if (positive) {
    grad.addColorStop(0, "#d8f76a");
    grad.addColorStop(1, "#8fd41f");
  } else {
    grad.addColorStop(0, "#fca5a5");
    grad.addColorStop(1, "#ef4444");
  }
  ctx.fillStyle = grad;
  roundRect(ctx, -42, -17, 84, 34, 9);
  ctx.fill();
  ctx.strokeStyle = positive ? "#5c8a12" : "#991b1b";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // corner ornaments
  ctx.fillStyle = "#f59e0b";
  for (const [cx, cy] of [[-42, -17], [42, -17], [-42, 17], [42, 17]] as const) {
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = `900 21px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 4;
  ctx.strokeStyle = positive ? "rgba(50,90,5,0.75)" : "rgba(90,0,0,0.75)";
  const label = e.bonus >= 0 ? `+${e.bonus}` : `${e.bonus}`;
  ctx.strokeText(label, 0, 1);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, 0, 1);
  ctx.restore();
}
