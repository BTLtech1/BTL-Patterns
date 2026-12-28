// BTL Macropad - light toy: physics, drawing and WLED realtime packets.
// Pure logic (no Arduino calls) so it can be unit-tested on a PC.
#pragma once
#include <stdint.h>
#include <string.h>
#include <math.h>

namespace toy {

// Push the toy dial to step through these.
enum class Mode : uint8_t {
  Ball,     // flick the dial: the light flies, slows down and bounces off the ends
  Follow,   // the light follows the dial exactly
  Paint,    // like Follow, but it leaves a rainbow trail that stays
  Wander,   // drifts around on its own (random nudges); turn the dial to push it
  Fireworks,// flick to launch a rocket up the strip (harder = higher), turn to steer, it bursts into sparks
  Swing,    // an extra (too much like Spring): off the dial, still playable. Hangs like a pendulum in the middle; turn in rhythm to pump it higher
  Spring,   // turn to stretch a rubber band; let go and it snaps back and wobbles
  Bounce,   // LED 0 is the floor: turn to throw the ball up, it falls and bounces lower each time
  Campfire, // turn to stoke a fire at LED 0; it grows, crackles and dies down if you stop
  Rain,     // drops twinkle along the strip; the dial blows the wind left or right
  Swarm,    // a cloud of fireflies chases the dial position; the second dial splits off a blue cloud, and two clouds that sit together for 2 s are one again
  RainVsFire,// blue rain from one end, red fire from the other; the dial moves where they clash
  Toggle,   // draw & erase: every LED the cursor passes flips on/off, so going back over a trail erases it
  Laser,    // laser pointer: one red LED, no trail, darts where you turn it (cats chase it)
  Pacman,   // plays by itself: Pac-Man runs up the strip ahead of four ghosts; a power dot turns them blue and he chases them back; the dial speeds him up a little
  Beams,    // plays by itself: beams in random colours cross the strip from both ends, some slow as they pass through each other and mix into a new colour (never white) where they overlap; the dials set speed and how many
  Fusion,   // balls bounce off each other pinball-style, trading colour each bump; once two are close in colour they merge, and a ball that grows too big bursts. The dial takes over one ball to ram the rest
  Pinball,  // each dial is a paddle at one end: knock the balls about; a hard hit makes a ball pass through the others, mixing colours; squeeze them all together and they explode
  Pong,     // a bouncy ball between two paddles: flick your dial out to swing as it arrives (turn back into your wall twice: an ice shard that slows the ball); the harder the swing the faster it flies back. Miss and the other side scores
  Music,    // driven by the BTL Music app on a computer: bass hits, claps, hi-hats, soft notes and chord changes each get their own light
  MusicBars,// the BTL Music app again, as a row of level bars: the strip is split into sections with dark gaps, one bar per pitch range, bass to treble
  Matrix,   // plays by itself: green code rain. Bright pale-green heads fall along the strip leaving green trails that fade and flicker; the dials set speed and how many
  Finder,   // for setting up: one bright LED you move with the dial (1 LED a click; the other dial 10) and the page says its number; faint ticks every 10, brighter every 50
  Drop,     // colour drop: bars of random lengths fall onto a stack at LED 0; turn the dial to change the falling bar's colour; land it on the same colour and both pop, the rest drop down. The second dial drops it faster
  Stacker,  // a bar slides back and forth over the bar below; press any key (or flick a dial) to stop it. Only the part over the bar below stays; each level is shorter and faster. Ten levels wins
  Simon,    // the strip is four coloured sections; it glows a growing sequence and you repeat it on Keys 1-4 (Key 5 and up repeat the colours). Twenty in a row wins
  Rhythm,   // coloured notes slide down the strip to a glowing zone at LED 0; press the matching key (Keys 1-4, the Simon colours) as each one lands. Five misses ends it; 64 notes wins. With the BTL Music app playing, the notes land on the music's beat
  Breakout, // bricks at the far end, a paddle near LED 0 that sits where the dial puts it. Turn up into the ball as it comes down to hit it back (a still paddle lets it through); each hit on the bricks knocks one out. Three balls, five walls
  Invaders, // enemies creep down the strip from the far end toward your cannon at LED 0; any key (or a flick of a dial) fires a shot up the strip. Red ones take one hit, orange ones run, pink ones take two. Five waves wins; three that reach you ends it
  Missile,  // missile command: your base is in the middle, missiles come in from both ends. The toy dial aims the left side, the second dial the right (until it's turned, the toy dial aims both); stop turning and a shot flies out and bursts there. Keys 1 and 2 fire too. Five waves wins; three hits ends it
  Jump,     // barrels roll down the strip at you; any key (or a flick of a dial) jumps, and you glow brighter while you're up. Clear 40 to win (they get faster); three bumps ends it
  Tug,      // tug of war: blue from LED 0, red from the far end, a white knot where they meet. Spin your dial (either way) as fast as you can to push the knot to the other end. The toy dial is blue; red is the computer until someone spins the second dial. First to 3 rounds
  Lander,   // for a strip hung straight up: LED 0 is the ground and you fall; any key (or a flick of a dial) thrusts you up. Gates come one after another: the strip glows red except a gap, brighter as the gate nears; be in the gap when it passes. 30 gates wins; three crashes ends it
  Kaboom,   // a bomber runs along the strip dropping things out of the sky; each shows where it will land, glowing brighter and sharper as it falls. Turn the dial to slide your bucket under it before it lands (the second dial moves it one LED a click). 50 caught wins; three that hit the ground ends it
  Egg,      // for a strip hung straight up: an egg drips from the top and falls, faster and faster. The dial moves a cup; meet the egg gently, moving down with it (too fast together and it smashes), then carry it down to the bottom. 20 home wins; three smashed ends it
  Count
};
// Two modes are off the dial; their numbers stay so saved settings and keys for the other modes don't move.
// Wander is retired (it moved on its own): a saved Wander becomes Ball.
// Swing is an extra (too much like Spring): the dial never lands on it and it isn't in the order, but a key
// or the website's "More toys" can still start it.
inline bool offered(Mode m) { return m != Mode::Wander && m != Mode::Swing && (uint8_t)m < (uint8_t)Mode::Count; }
inline Mode usable(Mode m) { return offered(m) || m == Mode::Swing ? m : Mode::Ball; }
inline Mode next(Mode m) {
  do m = (Mode)(((uint8_t)m + 1) % (uint8_t)Mode::Count); while (!offered(m));
  return m;
}
// 1-based place in the dial's list (what the LED blinks)
inline int place(Mode m) { return (int)m + 1 - ((uint8_t)m > (uint8_t)Mode::Wander ? 1 : 0) - ((uint8_t)m > (uint8_t)Mode::Swing ? 1 : 0); }

struct RGB { uint8_t r, g, b; };

// Hue 0-255 around the color wheel, full saturation, value 0-255.
inline RGB hsv(uint8_t h, uint8_t v) {
  uint8_t region = h / 43;
  uint8_t rem = (uint8_t)((h - region * 43) * 6);
  uint8_t q = (uint8_t)((v * (255 - rem)) / 255);
  uint8_t t = (uint8_t)((v * rem) / 255);
  switch (region) {
    case 0:  return {v, t, 0};
    case 1:  return {q, v, 0};
    case 2:  return {0, v, t};
    case 3:  return {0, q, v};
    case 4:  return {t, 0, v};
    default: return {v, 0, q};
  }
}

struct Params {
  float kick = 35.0f;        // Ball: LEDs/second added per dial click
  float maxSpeed = 450.0f;   // Ball: LEDs/second cap
  float keepPerSec = 0.35f;  // Ball: fraction of speed left after 1 s (lower = more friction)
  float bounce = 0.85f;      // Ball: speed kept when hitting an end
  float step = 2.0f;         // Follow/Paint: LEDs per click
  float headWidth = 1.6f;    // size of the glowing dot, in LEDs
  float trailHalfLife = 0.07f; // seconds for the trail to fade to half (Ball/Follow)
};

struct Toy {
  Params p;
  Mode mode = Mode::Ball;
  int len = 1;
  float pos = 0, vel = 0, target = 0;
  float prevPos = 0;         // where the light was last frame (to draw a smooth streak)
  float hueDrift = 0;        // slowly rotates the colors
  float wanderTimer = 0.3f;  // Wander: seconds until the next random nudge
  uint32_t rng = 0x1234567u; // small random generator (seed with setSeed)

  // Fireworks
  // Pac-Man's ghosts. state: 0 = chasing, 1 = frightened (blue, runs away, can be eaten), 2 = out (waiting to come back in)
struct Ghost { float pos, timer; uint8_t state; bool used, top; };
struct Rocket { float pos, prev, vel, age; int8_t dir; uint8_t hue; bool live, top; };   // top: launched from the far end
  struct Spark  { float pos, vel, life, decay; uint8_t hue; bool live; };
  static const int MAX_ROCKETS = 4, MAX_SPARKS = 64;
  Rocket rockets[MAX_ROCKETS] = {};
  Spark sparks[MAX_SPARKS] = {};
  float gravity() const { return len * 0.9f; }              // LEDs/s^2, scales with strip length

  // Shared particles (rain drops, fireflies, rain-vs-fire) and the campfire's heat map
  struct Part { float pos, vel, life, decay, phase; uint8_t hue, kind; bool live; };
  static const int MAX_PARTS = 160, MAX_HEAT = 1200;
  Part parts[MAX_PARTS] = {};
  float heat[MAX_HEAT] = {};
  float fuel = 0, wind = 0, stretch = 0, front = 0, flashGlow = 0, sinceInput = 9;
  float spawnAcc[2] = {0, 0};
  int lastCell = 0;          // Draw & erase: the LED the cursor was last on (heat[] holds hue+1 for lit LEDs)
  bool retracing = false;    // Draw & erase: currently going back over the trail

  // The second dial (input2): a second player from the far end, or an extra setting, depending on the mode
  bool two = false;          // second dot/brush/cursor/swarm/launcher/fire is in play
  float swarmGap = 99;       // Swarm: how far apart the two clouds' middles are, smoothed (they jiggle)
  float swarmTogether = 0;   // Swarm: seconds the two clouds have sat on top of each other (2 s and they're one again)
  bool swarmJoined = false;  // Swarm: they've been one again, so the second dial splits them off where they are
  float pos2 = 0, target2 = 0, prevPos2 = 0;
  int lastCell2 = 0; bool retracing2 = false;
  float anchor = 0;          // Spring: where the band is tied (it glides toward anchorTo, so the band swings along behind it)
  float anchorTo = 0; float sinceStretch = 99;   // (and how long since the toy dial last stretched it: the second dial doesn't count)
  float trailMul = 1;        // Ball, Swing: tail length
  float gravMul = 1;         // Bounce: gravity
  float rate = 1;            // Rain, Rain vs Fire: how much
  float fadeSec = 0;         // Paint, Draw & erase: how long the trail lasts (0 = forever)
  float fadeAcc = 0;
  uint8_t cellLife[MAX_HEAT] = {};   // Draw & erase: how much of each lit LED's time is left
  // Pac-Man: he runs up the strip from LED 0 eating dots, the ghosts follow in a row behind him.
  // A power dot turns them blue and sends them running back to LED 0 with him chasing.
  static const int MAX_GHOSTS = 4, MAX_PMDOTS = 4;
  Ghost ghosts[MAX_GHOSTS] = {};                              // state: 0 chasing, 1 blue (running away), 2 off the strip
  int pmLevel = 1;
  float pmDead = 0, pmWin = 0, pmClock = 0, pmDeadAt = 0;   // death / level-cleared animations (seconds left)
  int pmDot[MAX_PMDOTS] = {-1, -1, -1, -1};                   // LED of each power dot still on the strip (-1 = eaten / unused)
  float pmTop = 0;                                            // the farthest he's got: the dots below it are eaten
  bool pmBlue = false, pmFinal = false;                       // ghosts are blue; the last power dot (at the far end) started it
  float fusHold = 0;         // Fusion: seconds your ball stays yours after the last turn of the dial
  float beamMul = 1;         // Beams: speed, set by the dial
  float matMul = 1, matTail = 12; int matWant = 0, matBase = 2, matAdd = 0;   // (matTail: how long the trails are, in LEDs)   // Matrix: speed (toy dial); how many drops to keep falling = what suits the strip (matBase) + the second dial's clicks (matAdd)
  int beamWant = 6;          // Beams: how many to keep on the strip, set by the second dial
  float pinCharge = 0;       // Pinball: 0-1, how long the balls have been squeezed solid; at 1 they explode
  float pinPlunge[2] = {0, 0}, pinPlungeT[2] = {0, 0}, pinLaunch[2] = {0, 0};   // Pinball plunger per paddle: wind-up (LEDs), seconds since it was last wound, seconds of launch left
  float pinLock = 0, pinGrow = 0, pinLo = 0, pinHi = 0;   // Pinball explosion: seconds of shaking left, 0-1 how far the white has spread, the block it spreads from
  uint32_t pinSeed = 1;      // Pinball: which LEDs sparkle in which colour as the explosion dissolves
  // Pong: pos / pos2 are the paddles (how far each has swung out from its end)
  // Music: fed by musicLevels() / musicHit() (from the BTL Music app, see music_link.h), not by the dials
  float musVol = 0, musBass = 0, musSwell = 0;   // smoothed levels as last told
  float musHue = 0, musHueTo = 0;                // the glow's colour now, and the chord colour it's heading for
  float musWipe = 1, musWipeFrom = 0; bool musWipeUp = true;   // a chord change sweeps the new colour along the strip (0-1 done)
  float musAge = 99;                             // seconds since the app was last heard from
  float musPunch = 1, musGlow = 1;               // the dials: how big the hits are drawn, how bright the glow between them
  float musClock = 0;
  float musBandIn[6] = {0, 0, 0, 0, 0, 0};       // Music bars: the six levels as last told, bass to treble
  float musBar[8] = {}, musPeak[8] = {}, musHold[8] = {};   // each bar's height 0-1, its peak marker, and how long that has hung
  int findAt = 0;                                // LED finder: which LED is lit
  // Music bars on walls: where the strip turns a corner (LED numbers, in drawing order), and whether every wall
  // shows all the bars (repeat) or the bars are shared out across the walls, none crossing a corner (split).
  static constexpr int MAX_WALL_CUTS = 12;
  int16_t barCut[MAX_WALL_CUTS] = {}; int barCuts = 0; bool barRepeat = false;
  void setBarWalls(const int* cuts, int n, bool repeat) {
    barRepeat = repeat; barCuts = 0;
    for (int i = 0; i < n && barCuts < MAX_WALL_CUTS; i++) {
      int c = cuts[i];
      if (c <= 0 || c >= len) continue;
      int j = barCuts; while (j > 0 && barCut[j - 1] > c) { barCut[j] = barCut[j - 1]; j--; }
      if (j > 0 && barCut[j - 1] == c) { for (int k = j; k < barCuts; k++) barCut[k] = barCut[k + 1]; continue; }   // (a repeat)
      barCut[j] = (int16_t)c; barCuts++;
    }
  }
  // The walls as [start, end) LED ranges: wall w runs from wallStart(w) to wallStart(w + 1)
  int walls() const { return barCuts + 1; }
  int wallStart(int w) const { return w <= 0 ? 0 : (w > barCuts ? len : barCut[w - 1]); }
  int musBars = 6;                               // how many bars (the second dial)
  bool musBeatOn = false;                        // the app is following a steady beat
  float musSince[4] = {9, 9, 9, 9};              // seconds since the last bass hit, clap, hi-hat, note was drawn (rate limits)
  float musBeatSec = 0.5f, musSinceBeat = 9;     // the beat's length, and how long ago the last one was
  float pongX = 0, pongV = 0;                // the ball: where it is, LEDs per second (it slows as it rolls, like a real ball)
  float pongSwing[2] = {0, 0};               // how hard each paddle was just swung (LEDs per second, fades quickly)
  uint8_t pongScore[2] = {0, 0};             // near end, far end
  int pongWho = 0;                           // who scored last
  float pongPause = 0, pongWin = 0, pongClock = 0;   // seconds left: between points / winner's celebration
  uint8_t pongAi[2] = {0, 0}; float pongAiAt[2] = {0, 0};   // the computer's plan at each end: 0 undecided, 1 will hit (this far from the end), 2 will miss
  // Self-play (see canSelfPlay): the game plays itself, and each dial takes its part over the moment it's turned
  static constexpr float HANDS_SEC = 15.0f;  // a dial left alone this long goes back to the computer
  bool selfPlay = false;
  float hands[2] = {99, 99};                 // seconds since each dial was last turned by a person
  float botT[2] = {0, 0}, botGoal[2] = {0, 0}; uint8_t botPlan[2] = {0, 0};
  // Ice: turn your dial back into your own wall twice (two pushes within 1.5 s) and your paddle fires an ice shard.
  // If it meets the ball, the ball slows right down and stays chilled (capped speed, pale blue) for a few seconds.
  float iceX[2] = {0, 0}, iceV[2] = {0, 0}; bool iceOn[2] = {false, false};   // each player's shard in flight
  float iceReady[2] = {0, 0};                // seconds until that player can fire again
  float wallFirst[2] = {-9, -9}, wallLast[2] = {-9, -9}; uint8_t wallPushes[2] = {0, 0};
  float pongChill = 0;                       // seconds the ball stays chilled
  // Colour drop: the stack (bottom first), the falling bar, and bars that are popping (fading out)
  static const int DROP_MAX = 64, DROP_COLOURS = 4;
  uint8_t dropLen[DROP_MAX] = {}, dropCol[DROP_MAX] = {}; int dropN = 0;
  float dropPos = 0, dropSpeed = 0; uint8_t dropFallLen = 0, dropFallCol = 0; bool dropFalling = false;
  float dropPop = 0; int dropPopFrom = 0, dropPopN = 0, dropPopLeds = 0;   // popping: seconds left, the stack index it starts at, how many bars, how many LEDs
  float dropOver = 0, dropFast = 0; int dropScore = 0;   // game over fade (seconds left); a short burst of speed from the second dial
  static const int PONG_WIN = 5;
  int pmDir = 1;                                              // +1 running up the strip, -1 chasing the blue ghosts back
  float pmBoost = 0;                                          // extra speed from the dial, as a fraction of his normal speed; fades in under a second
  static constexpr float PM_BOOST_MAX = 0.35f, PM_SLOW_MAX = -0.5f;
  static constexpr float PM_UP_CLICK = 0.12f, PM_DOWN_CLICK = 0.04f;   // a click speeds him up three times as much as a click back slows him
  float pmPause = 0;                                          // seconds everything stands still after he eats a ghost
  float pmPush = 0;                                           // second dial: LEDs the ghost pack still has to lunge forward
  // Stacker: the bar below is [stkLo, stkHi); the sliding bar starts at stkPos and is stkLen LEDs long
  static const int STK_WIN = 10;
  float stkLo = 0, stkHi = 0, stkPos = 0, stkLen = 0, stkV = 0, stkLen0 = 0;
  int stkLevel = 0;
  float stkCut = 0, stkCutLo = 0, stkCutHi = 0;    // the part that fell off: seconds left of its fade, and where it was
  float stkEnd = 0; bool stkWon = false;           // the ending (a miss, or the top): seconds left of it
  float stkWait = 0, stkGood = 0, stkDialQuiet = 9;   // a pause before the next bar; the glow of a perfect stop; seconds since a dial turned
  // Simon: the sequence, how far it's been shown or repeated, and what's happening now
  static const int SIM_WIN = 20;
  uint8_t simSeq[SIM_WIN] = {};                    // (filled: the browser build needs every field set, see toys.cpp)
  int simLen = 0, simAt = 0;
  uint8_t simState = 0;                            // 0 showing the sequence, 1 your turn, 2 got it all (a pause), 3 over (a miss or too slow), 4 the top
  float simClock = 0, simGlow[4] = {0, 0, 0, 0};    // seconds into the current step; how lit each section is
  int simMiss = -1;                                 // after a miss: the section you should have pressed
  // Rhythm: the notes on the strip, when each lands (game clock), how fast it moves, and what happened to it
  struct Note { float t, v, fx; uint8_t col, st; };   // st: 0 free, 1 coming, 2 hit (gone), 3 missed (fading on past)
  static const int RHY_SLOTS = 16, RHY_ROUND = 16, RHY_TOTAL = 64, RHY_LIVES = 5;
  static constexpr float RHY_WIN = 0.18f, RHY_MIN_GAP = 0.36f;   // (seconds: how early or late a press counts; the closest two notes ever are)
  Note rhyN[RHY_SLOTS] = {};
  float rhyClock = 0, rhyNext = 0, rhyBeatAt = -99, rhyGlow = 0, rhyEnd = 0;
  uint8_t rhyGlowCol = 0, rhyGlowKind = 0;   // the zone's glow: 0 a hit (bright, the note's colour), 1 a miss (dim orange), 2 a key with no note near (faint)
  int rhyMade = 0, rhyDone = 0, rhyHits = 0, rhyLives = RHY_LIVES, rhyLastCol = 0;
  bool rhyWon = false;
  // Breakout: the paddle is pos (its bottom LED, moved by either dial); the ball, the bricks still standing, and the game
  static const int BRK_MAX = 14, BRK_BALLS = 3, BRK_WALLS = 5;
  float brkX = 0, brkV = 0, brkPrevX = 0;          // the ball: where, LEDs per second (+ toward the bricks), last frame
  uint16_t brkMask = 0; int brkN = 0;              // which bricks stand (bit k = brick k, from the bottom), how many this wall has
  int brkWall = 0, brkBalls = BRK_BALLS, brkUpClicks = 0, brkPopI = 0;
  float brkSinceUp = 9, brkPop = 0, brkLost = 0, brkEnd = 0, brkClear = 0;   // seconds since the paddle was turned up; fades
  bool brkServe = true, brkThrough = false, brkWon = false;   // ball resting on the paddle; ball got past a still paddle
  // Invaders: the enemies, the shots in flight, the pops of the ones hit, and the game
  struct Foe { float x, v; uint8_t hp, kind; bool live; };   // kind: 0 plain (red), 1 runner (orange, fast), 2 armoured (pink, two hits)
  static const int INV_FOES = 24, INV_SHOTS = 4, INV_POPS = 6, INV_LIVES = 3, INV_WAVES = 5;
  Foe invF[INV_FOES] = {};
  float invShot[INV_SHOTS] = {}; bool invShotOn[INV_SHOTS] = {};
  float invPopX[INV_POPS] = {}, invPopT[INV_POPS] = {}; uint8_t invPopK[INV_POPS] = {};
  float invCool = 0, invSpawn = 0, invPause = 0, invEnd = 0, invHurt = 0, invDialQuiet = 9;
  int invWave = 0, invLeft = 0, invLives = INV_LIVES;
  bool invWon = false;
  // Missile command: the missiles coming in, your shots (flying out, then bursting), each side's aim, and the game.
  // (The pops of missiles hit use invPop*, like Invaders.)
  struct Shell { float x, v; bool live; };
  struct McShot { float x, to, t; uint8_t st; };    // st: 0 free, 1 flying out to `to`, 2 bursting (t seconds in)
  static const int MC_SHELLS = 16, MC_SHOTS = 4, MC_LIVES = 3, MC_WAVES = 5;
  Shell mcM[MC_SHELLS] = {};
  McShot mcS[MC_SHOTS] = {};
  float mcAim[2] = {0, 0}, mcAimTo[2] = {0, 0}, mcRest[2] = {9, 9}, mcCool[2] = {0, 0};
  bool mcArmed[2] = {false, false};                 // that side's aim moved since its last shot: it fires when the dial rests
  float mcSpawn = 0, mcPause = 0, mcEnd = 0, mcHurt = 0;
  int mcWave = 0, mcLeft = 0, mcLives = MC_LIVES;
  bool mcWon = false;
  // Jump: the barrels rolling in, you (in the air or not), and the game
  struct Barrel { float x, w, v; bool live, cleared; };
  static const int JMP_BARRELS = 10, JMP_LIVES = 3, JMP_WIN = 40;
  static constexpr float JMP_AIR = 0.6f;
  Barrel jmpB[JMP_BARRELS] = {};
  float jmpUp = -1, jmpCross = 3.2f, jmpSpawn = 0, jmpHurt = 0, jmpEnd = 0, jmpDialQuiet = 9;   // seconds since the jump (-1: on the ground); a barrel's trip in seconds
  int jmpLives = JMP_LIVES, jmpCleared = 0;
  bool jmpWon = false;
  // Tug of war: where the knot is, how hard each side is pulling (dial steps in about the last 0.4 s), the rounds
  static const int TUG_WIN = 3;
  float tugM = 0, tugPull[2] = {0, 0}, tugReady = 0, tugRoundEnd = 0, tugEnd = 0, tugClock = 0;
  int tugScore[2] = {0, 0}, tugWho = 0;            // rounds won (blue, red); who won the last round
  // Lander: you (height, speed), the gate on its way (seconds until it passes, its gap), the one just passed, the game
  static const int LAN_WIN = 30, LAN_LIVES = 3;
  float lanY = 0, lanV = 0, lanGate = 0, lanGc = 0, lanGw = 0, lanPass = 0, lanPassC = 0, lanPassW = 0;
  float lanHurt = 0, lanEnd = 0, lanFlame = 0, lanDialQuiet = 9;
  int lanScore = 0, lanLives = LAN_LIVES;
  bool lanWait = true, lanWon = false;              // waiting for the first thrust (you hover); won
  // Kaboom: the things falling (where they'll land, how far they've fallen), the bomber, and the game. The bucket is pos/target.
  struct Drop { float x, age, fall; uint8_t hue; bool live; };
  static const int KB_DROPS = 12, KB_LIVES = 3, KB_PER_LEVEL = 10, KB_LEVELS = 5;
  Drop kbD[KB_DROPS] = {};
  float kbBx = 0, kbBv = 0, kbNext = 0, kbCatch = 0, kbBoom = 0, kbBoomX = 0, kbEnd = 0;
  uint8_t kbCatchHue = 0;
  int kbCaught = 0, kbLives = KB_LIVES;
  bool kbWon = false;
  // Egg catch: the egg (height, speed: up is +), the cup is pos/target (its top), and the game
  static const int EG_LIVES = 3, EG_PER_LEVEL = 5, EG_LEVELS = 4;
  float egY = 0, egV = 0, egPv = 0, egTv = 0, egLastT = 0, egGap = 0, egDrip = 0, egRest = 0, egSmash = 0, egSmashY = 0, egHome = 0, egEnd = 0;
  int egScore = 0, egLives = EG_LIVES;
  bool egLive = false, egRide = false, egWon = false;
  uint8_t egCol = 0, egHomeCol = 0, egSmashCol = 0;      // which of EG_COLS (the egg falling now, the last one home, the last smashed)
  bool alt2 = false;         // Draw & erase: the second dial sets the trail length instead of driving the eraser
  bool hasAlt() const { return mode == Mode::Toggle || mode == Mode::Matrix || mode == Mode::Finder; }   // modes where a click of the second dial does something
  // (Draw & erase: the second dial sets the trail length; Matrix: the second dial sets the tail length; LED finder: red light instead of white)
  float center() const { return (len - 1) * 0.5f; }
  float rest() const { return mode == Mode::Spring ? anchor : center(); }
  float hiEnd() const { return (float)(len - 1); }
  float maxLaunch() const { return sqrtf(2.0f * gravity() * (len - 1)); }  // reaches the far end
  void setSeed(uint32_t s) { rng = s ? s : 1; }
  float rand01() {           // xorshift32 -> 0..1
    rng ^= rng << 13; rng ^= rng >> 17; rng ^= rng << 5;
    return (rng & 0xFFFFFF) / 16777216.0f;
  }

  void begin(int n) {
    len = n < 1 ? 1 : n;
    pos = target = prevPos = (len - 1) * 0.5f;
    vel = 0;
    hands[0] = hands[1] = 99;
  }
  void place(float p) { pos = target = prevPos = p; vel = 0; }   // jump without a streak
  void setMode(Mode m) {
    mode = m; target = prevPos = pos; vel = 0;
    hands[0] = hands[1] = 99; botT[0] = botT[1] = botGoal[0] = botGoal[1] = 0; botPlan[0] = botPlan[1] = 0;
    memset(rockets, 0, sizeof(rockets)); memset(sparks, 0, sizeof(sparks));
    memset(parts, 0, sizeof(parts)); memset(heat, 0, sizeof(heat));
    fuel = wind = stretch = flashGlow = 0; spawnAcc[0] = spawnAcc[1] = 0;
    front = target = pos;
    two = false; pos2 = target2 = prevPos2 = hiEnd(); lastCell2 = len - 1; retracing2 = false; swarmTogether = 0; swarmJoined = false; swarmGap = 99;
    anchor = anchorTo = center(); sinceStretch = 99; trailMul = gravMul = rate = beamMul = 1; beamWant = 6; fusHold = 0; pinCharge = 0; pinLock = pinGrow = 0; pinPlunge[0] = pinPlunge[1] = pinPlungeT[0] = pinPlungeT[1] = pinLaunch[0] = pinLaunch[1] = 0; fadeSec = fadeAcc = 0; alt2 = false; memset(cellLife, 0, sizeof(cellLife));
    if (m == Mode::Swing || m == Mode::Spring) { place(center()); front = target = pos; }
    if (m == Mode::Bounce) { place(0); }
    if (m == Mode::Campfire) fuel = 0.35f;                 // starts as a small fire
    if (m == Mode::Toggle) { lastCell = (int)(pos + 0.5f); retracing = false; }
    if (m == Mode::Beams) spawnAcc[0] = 0.3f;
    if (m == Mode::Matrix) { matTail = len / 6.0f; if (matTail < 3) matTail = 3; matMul = 1; matBase = len / 28; if (matBase < 2) matBase = 2; if (matBase > 12) matBase = 12; matAdd = 0; matWant = matBase; for (int i = 0; i < len && i < MAX_HEAT; i++) heat[i] = 0; spawnAcc[0] = 0; }
    if (m == Mode::Pinball) { pos = target = prevPos = 0; pos2 = target2 = prevPos2 = hiEnd(); two = true; pinballServe(); }
    if (m == Mode::Fusion) { int n0 = len < 40 ? 3 : 4; for (int i = 0; i < n0; i++) fusionAdd((i + 0.5f) * len / n0, (rand01() < 0.5f ? -1 : 1) * len * (0.12f + rand01() * 0.2f), i * 256.0f / n0 + rand01() * 20, 1); }
    if (m == Mode::MusicBars) { musVol = 0; musAge = 99; musPunch = 1; musClock = 0; musBars = 6; for (int i = 0; i < 8; i++) musBar[i] = musPeak[i] = musHold[i] = 0; for (float& v : musBandIn) v = 0; }
    if (m == Mode::Music) { musVol = musBass = musSwell = 0; musHue = musHueTo = 0; musWipe = 1; musAge = 99; musPunch = musGlow = 1; musClock = 0; musBeatOn = false; musBeatSec = 0.5f; musSinceBeat = 9; for (float& v : musSince) v = 9; }
    if (m == Mode::Pong) { pos = target = prevPos = 0; pos2 = target2 = prevPos2 = hiEnd(); pongScore[0] = pongScore[1] = 0; pongSwing[0] = pongSwing[1] = 0; pongWin = pongClock = 0; pongWho = 1; pongPause = 0.8f; pongAi[0] = pongAi[1] = 0; pongX = center(); pongV = 0;
      for (int s = 0; s < 2; s++) { iceOn[s] = false; iceReady[s] = 0; wallFirst[s] = wallLast[s] = -9; wallPushes[s] = 0; } pongChill = 0; }
    if (m == Mode::Stacker) stackerNew();
    if (m == Mode::Simon) simonNew();
    if (m == Mode::Breakout) breakoutNew();
    if (m == Mode::Invaders) invadersNew();
    if (m == Mode::Missile) missileNew();
    if (m == Mode::Jump) jumpNew();
    if (m == Mode::Tug) tugNew();
    if (m == Mode::Lander) landerNew();
    if (m == Mode::Kaboom) kaboomNew();
    if (m == Mode::Egg) eggNew();
    if (m == Mode::Rhythm) { musBeatOn = false; musAge = 99; musBeatSec = 0.5f; rhyBeatAt = -99; rhythmNew(); }
    if (m == Mode::Drop) { dropN = 0; dropFalling = false; dropPop = 0; dropOver = 0; dropFast = 0; dropScore = 0; dropNew(); }
    if (m == Mode::Pacman) { pmLevel = 1; pmDead = pmWin = pmClock = 0; pmBoost = 0; pmNewLevel(); }
    if (m == Mode::Swarm) {
      for (int i = 0; i < 24; i++) {
        Part& q = parts[i];
        q.live = true; q.pos = pos + (rand01() - 0.5f) * 10; q.vel = 0; q.phase = rand01() * 6.28f;
        q.hue = (uint8_t)(52 + rand01() * 18);
      }
    }
  }

  // The pad's keys, for the games played on them: k = 0 is Key 1. While a mode that wantsKeys() plays, a key
  // going down comes here (at once, not when it's let go) instead of doing the key's own action.
  bool wantsKeys() const { return mode == Mode::Stacker || mode == Mode::Simon || mode == Mode::Rhythm || mode == Mode::Invaders || mode == Mode::Missile || mode == Mode::Jump || mode == Mode::Lander; }
  void key(int k) {
    sinceInput = 0;
    hands[mode == Mode::Missile && two && k > 0 ? k % 2 : 0] = 0;           // a press takes over from self-play, like a turn
    if (mode == Mode::Stacker) stackerStop();
    if (mode == Mode::Simon) simonKey(k < 0 ? 0 : k % 4);
    if (mode == Mode::Rhythm) rhythmKey(k < 0 ? 0 : k % 4);
    if (mode == Mode::Invaders) invadersFire();
    if (mode == Mode::Missile) missileFire(two ? (k < 0 ? 0 : k % 2) : 0);   // Key 1 the left side, Key 2 the right
    if (mode == Mode::Jump) jumpUp();
    if (mode == Mode::Lander) landerThrust();
  }

  // ---------- Self-play ----------
  // With selfPlay on, these games play themselves (missing now and then, like a person would). Turning a dial takes
  // over at once (so does a key, in the games played on them); left alone for HANDS_SEC, the computer picks it up
  // again. In Pong, Pinball and Tug of war each dial has its own side, so one person can play against the computer.
  // In the others either dial is the player.
  bool canSelfPlay() const { return mode == Mode::Pong || (mode == Mode::Pinball && len >= 60) || (mode >= Mode::Drop && mode <= Mode::Egg); }   // (Pinball crammed into fewer LEDs flickers; Drop to Egg are all games)
  bool bot(int s) const { return selfPlay && hands[s] >= HANDS_SEC && canSelfPlay(); }
  void botPin(int s, float dt) {                // Pinball: one paddle (s = 1: the far one)
    if (!bot(s) || pinLock > 0 || pinGrow > 0 || pinLaunch[s] > 0) { botPlan[s] = 0; return; }
    float hi = hiEnd(), gap = hi;
    int n = 0;
    for (auto& q : parts) if (q.live) { n++; float d = s ? hi - q.pos : q.pos; if (d < gap) gap = d; }   // the nearest ball
    auto aim = [&](float d) {                    // d: how far out from its own end
      if (s) { target2 = hi - d; if (target2 < target + 2) target2 = target + 2; }
      else   { target = d; if (target > target2 - 2) target = target2 - 2; }
    };
    if (!n) { aim(0); botPlan[s] = 0; botT[s] = 0.5f; return; }
    if (n >= PIN_MAX_BALLS && bot(1 - s)) {      // the strip is full: both paddles close in and squeeze until it blows
      botPlan[s] = 0; aim((s ? hi - target2 : target) + len * 0.12f * dt); return;
    }
    botT[s] -= dt;
    if (botPlan[s] == 2) {                       // winding up the plunger
      pinPlunge[s] += pinPlungeMax() * dt;
      if (pinPlunge[s] >= botGoal[s]) { pinFire(s); botPlan[s] = 0; botT[s] = 1.0f + rand01() * 2; }
    } else if (botT[s] <= 0) {
      if (botPlan[s] == 1) { aim(0); botPlan[s] = 0; botT[s] = 0.5f + rand01() * 1.5f; }       // back home
      else if ((s ? hi - pos2 : pos) < 2 && gap < pinReachMax() && rand01() < 0.5f) { botPlan[s] = 2; botGoal[s] = pinPlungeMax() * (0.4f + 0.6f * rand01()); aim(0); }
      else {                                     // a shove at the nearest ball
        pinPlunge[s] = 0;                        // (a wind-up somebody left behind)
        float d = gap + len * (0.02f + 0.06f * rand01());
        aim(d > hi * 0.42f ? hi * 0.42f : d); botPlan[s] = 1; botT[s] = 0.35f;
      }
    }
  }
  uint8_t botRoll(float miss) { return rand01() < miss ? 2 : 1; }    // 1: get this one, 2: miss it
  void botMissile(float dt) {                   // aim where the nearest missile will be when the shot gets there and has grown
    if (mcEnd > 0) return;
    float c = mcMid(), b = mcBase(), fly = len / 1.2f, r = mcR(), near = 1e9f, to = 0;
    for (auto& m : mcM) {
      if (!m.live || (two && m.x > c)) continue;               // (the other side is a second player's)
      float side = m.x < c ? -1.0f : 1.0f, d = fabsf(m.x - c), v = fabsf(m.v);
      float x = (d - v * 0.35f + v * b / fly) / (1 + v / fly);
      if (x < b + 1) x = b + 1;
      bool covered = false;                                    // a shot is on its way to it already
      for (auto& q : mcS) covered = covered || (q.st && fabsf(q.to - c - side * x) < r * 2);
      if (!covered && d < near) { near = d; to = c + side * x; }
    }
    if (near > len) return;
    to += botGoal[0] * r;
    if (to < 0) to = 0;
    if (to > hiEnd()) to = hiEnd();
    float go = len * 0.9f * dt, d = to - mcAimTo[0];
    mcAimTo[0] += d > go ? go : (d < -go ? -go : d);
    if (botT[0] <= 0 && mcCool[0] <= 0 && fabsf(to - mcAim[0]) < r * 0.4f) {
      missileFire(0);
      botT[0] = 0.4f + rand01() * 1.2f; botGoal[0] = rand01() < 0.3f ? 3.0f : rand01() - 0.5f;   // now and then the next one goes wide
    }
  }
  void botGame(float dt) {                      // one player, either dial or the keys
    switch (mode) {
      case Mode::Stacker: {                     // let it slide a while, then stop it close to right over the bar below
        if (stkEnd > 0 || stkWait > 0) { botPlan[0] = 0; return; }
        float room = stkField() - stkLen;
        if (!botPlan[0]) {
          botPlan[0] = 1; botT[0] = 0.6f + rand01() * 1.5f;
          float g = (stkLo + stkHi - stkLen) * 0.5f + (rand01() * 2 - 1) * stkSpeed() * (rand01() < 0.1f ? 0.2f : 0.035f);
          botGoal[0] = g > room ? room : g; if (botGoal[0] < 0) botGoal[0] = 0;
        }
        float d = botGoal[0] - stkPos, go = stkV * dt;
        if (botT[0] <= 0 && (room <= 0 || (d * go >= 0 && fabsf(d) <= fabsf(go)))) { if (room > 0) stkPos = botGoal[0]; stackerStop(); }
        return;
      }
      case Mode::Simon:
        if (simState == 1 && simClock > 0.6f) simonKey((simSeq[simAt] + (rand01() < 0.02f)) & 3);
        return;
      case Mode::Rhythm: {
        Note* q = nullptr;
        for (auto& k : rhyN) if (k.st == 1 && (!q || k.t < q->t)) q = &k;
        if (!q) return;
        if (botGoal[0] != q->t) { botGoal[0] = q->t; botPlan[0] = botRoll(0.06f); }
        if (botPlan[0] == 1 && q->t - rhyClock <= dt * 0.5f) rhythmKey(q->col);
        return;
      }
      case Mode::Drop: {                        // turn the falling bar to the colour on top of the stack, some of the time
        if (!dropFalling || dropPop > 0 || dropOver > 0) { botPlan[0] = 0; return; }
        if (!botPlan[0]) { botPlan[0] = dropN ? botRoll(dropTop() > len * 0.5f ? 0.2f : 0.45f) : 2; botT[0] = 0.4f + rand01() * 0.5f; }
        if (botT[0] > 0 || botPlan[0] > 2) return;
        int d = botPlan[0] == 1 && dropN ? (dropCol[dropN - 1] - dropFallCol) & 3 : 0;
        if (d) { dropFallCol = (uint8_t)((dropFallCol + (d == 3 ? 3 : 1)) & 3); botT[0] = 0.4f; }
        else { botPlan[0] = 3; if (rand01() < 0.5f) dropFast = 0.6f; }
        return;
      }
      case Mode::Invaders: {                    // one shot for each hit still needed; now and then it dozes off
        if (botT[0] > 0 || invCool > 0 || invEnd > 0) return;
        int need = 0; float near = 1e9f;
        for (auto& f : invF) if (f.live) { need += f.hp; if (f.x < near) near = f.x; }
        for (bool on : invShotOn) need -= on;
        if (need <= 0 || near > invTop() * (1 - botGoal[0])) return;
        invadersFire();
        botGoal[0] = rand01() * 0.7f; botT[0] = rand01() < 0.025f ? 4.0f + rand01() * 3 : 0.35f + rand01() * 0.5f;
        return;
      }
      case Mode::Jump: {
        float at = jmpAt(), gap = 1e9f, v = 1, w = 0; int i = 0;
        for (int k = 0; k < JMP_BARRELS; k++) {                 // the next barrel
          Barrel& b = jmpB[k];
          if (b.live && !b.cleared && b.x + b.w > at && b.x - at - 1 < gap) { gap = b.x - at - 1; v = b.v; w = b.w; i = k + 1; }
        }
        if (botGoal[0] != i) { botGoal[0] = (float)i; botPlan[0] = botRoll(0.06f); }
        if (i && botPlan[0] == 1 && !jmpAir() && gap <= (JMP_AIR * v - w - 1) * 0.5f) jumpUp();   // highest as the middle of it goes by
        return;
      }
      case Mode::Lander: {                      // hop on the spot just under the middle of the gap
        if (lanEnd > 0) return;
        if (lanWait) { if (botPlan[0] != 9) { botPlan[0] = 9; botT[0] = 1; } else if (botT[0] <= 0) { landerThrust(); botGoal[0] = 0; } return; }
        if (lanGate > botGoal[0]) botPlan[0] = botRoll(0.06f);  // a new gate
        botGoal[0] = lanGate;
        float y = lanGc - len * 0.04f, least = len * 0.03f;
        if (botPlan[0] == 2) y += len * (lanGc > center() ? -0.2f : 0.2f);
        if (least < 1) least = 1;
        if (y < least) y = least;
        if (lanY < y && botT[0] <= 0) { landerThrust(); botT[0] = 0.2f; }
        return;
      }
      case Mode::Kaboom: {                      // get under the thing that lands next
        Drop* q = nullptr;
        for (auto& d : kbD) if (d.live && (!q || d.fall - d.age < q->fall - q->age)) q = &d;
        if (!q) return;
        if (botGoal[0] != q->x) { botGoal[0] = q->x; botPlan[0] = botRoll(0.05f); botT[0] = 0.1f + rand01() * 0.2f; }
        if (botT[0] > 0) return;
        float d = q->x - target, go = len * 0.7f * dt;
        if (botPlan[0] == 2) d += (q->x > center() ? -1.3f : 1.3f) * kbW();
        kaboomMove(d > go ? go : (d < -go ? -go : d));
        return;
      }
      default: return;
    }
  }
  void stepBot(float dt) {
    if (mode == Mode::Pong) { if (bot(1)) two = false; return; }     // (the near paddle is played in stepPong)
    if (mode == Mode::Pinball) { botPin(0, dt); botPin(1, dt); return; }
    if (mode == Mode::Tug || mode == Mode::Missile) {                // each dial has its own side, once a second player turns up
      if (bot(1)) two = false;
      if (!bot(0)) { botT[0] = 0; return; }
      botT[0] -= dt;
      if (mode == Mode::Missile) { botMissile(dt); return; }
      if (botT[0] <= 0) { botT[0] = 1 + rand01() * 1.5f; botGoal[0] = (rand01() * 2 - 1) * 35; }   // it digs in and tires by turns
      float r = (two ? 26 + 8 * tugScore[1] : tugCpu() * 0.85f) + botGoal[0];
      if (r > 0 && tugReady <= 0 && tugRoundEnd <= 0 && tugEnd <= 0) tugPull[0] += r * dt;
      return;
    }
    if (!bot(0) || !bot(1)) { botPlan[0] = 0; botT[0] = 0; return; }
    if (mode != Mode::Egg && mode != Mode::Breakout) { botT[0] -= dt; botGame(dt); return; }
    if (mode == Mode::Egg) {                     // wait at the top, drop with the egg, carry it home
      float v = len * 0.7f;
      if (egLive && egRide) v = -len * 0.35f;
      else if (egLive) {
        if (!botPlan[0]) botPlan[0] = rand01() < 0.1f ? 2 : 1;          // 2: too slow, this one smashes
        v = botPlan[0] == 1 && egY - pos < -egV * 0.4f ? egV * 0.6f : 0;
      } else botPlan[0] = 0;
      eggMove(v * dt);
      return;
    }
    // Breakout: wind down while the ball is up there, swing up into it as it comes back
    if (brkEnd > 0 || brkClear > 0) { botT[0] = 0; return; }
    if (brkServe) { if ((botT[0] += dt) > 0.9f) breakoutTurn(3); return; }
    botT[0] = 0;
    if (brkV > 0) { if (botPlan[0]) { botPlan[0] = 0; botGoal[0] = brkZone() * 0.4f * rand01(); } }
    else if (!botPlan[0]) botPlan[0] = rand01() < 0.04f + 0.02f * brkWall ? 9 : (uint8_t)(1 + rand01() * 6);   // 9: a miss; else how hard to swing
    if (brkSinceUp > 0.35f && target > botGoal[0]) { target -= brkZone() * 1.5f * dt; if (target < botGoal[0]) target = botGoal[0]; }
    if (brkV < 0 && botPlan[0] > 0 && botPlan[0] < 8 && !brkThrough) {
      float up = brkZone() - target, reach = botPlan[0] * stride();
      if (brkX - pos - brkPad() <= (up < reach ? up : reach) - brkV * 0.05f) { breakoutTurn(botPlan[0]); botPlan[0] = 8; }
    }
  }

  // clicks: already sign-corrected and accelerated by the caller
  void input(int clicks) {
    hands[0] = 0;
    if (mode == Mode::Stacker) { stackerDial(); return; }
    sinceInput = 0;
    if (mode == Mode::Rhythm) return;           // played on the keys only
    if (mode == Mode::Breakout) { breakoutTurn(clicks); return; }
    if (mode == Mode::Invaders) { invadersDial(); return; }   // a flick fires, for a pad with no keys
    if (mode == Mode::Missile) { missileTurn(0, clicks); return; }
    if (mode == Mode::Jump) { jumpDial(); return; }
    if (mode == Mode::Tug) { tugSpin(0, clicks); return; }
    if (mode == Mode::Lander) { landerDial(); return; }
    if (mode == Mode::Kaboom) { kaboomMove(clicks * stride()); return; }
    if (mode == Mode::Egg) { eggMove(clicks * stride(1.0f)); return; }   // (a short strip: one LED a click, the egg is small too)
    int ac = clicks < 0 ? -clicks : clicks;
    switch (mode) {
      case Mode::Matrix: {                      // how fast the code falls, the drops already falling included
        float was = matMul;
        matMul *= powf(1.15f, (float)clicks);
        if (matMul < 0.15f) matMul = 0.15f;
        if (matMul > 4.0f) matMul = 4.0f;
        for (auto& q : parts) if (q.live) q.vel *= matMul / was;
        return;
      }
      case Mode::Beams: {                       // the dial sets how fast the beams travel, the ones already out included
        float was = beamMul;
        beamMul *= powf(1.15f, (float)clicks);
        if (beamMul < 0.04f) beamMul = 0.04f;      // slowest: a beam takes minutes to cross
        if (beamMul > 4.0f) beamMul = 4.0f;
        for (auto& q : parts) if (q.live) q.vel *= beamMul / was;
        return;
      }
      case Mode::Fusion: fusionSteer(clicks); return;   // you take over one ball: flick it at the others
      case Mode::Finder:                        // one LED a click
        findAt += clicks; if (findAt < 0) findAt = 0; if (findAt > len - 1) findAt = len - 1;
        return;
      case Mode::MusicBars:                     // how tall the bars reach for the same sound
      case Mode::Music:                         // how big the hits are drawn
        musPunch *= powf(1.12f, (float)clicks);
        if (musPunch < 0.3f) musPunch = 0.3f;
        if (musPunch > 2.5f) musPunch = 2.5f;
        return;
      case Mode::Drop:                          // the falling bar's colour, one step a click
        if (dropFalling) dropFallCol = (uint8_t)(((int)dropFallCol + (clicks > 0 ? 1 : DROP_COLOURS - 1) + DROP_COLOURS * 4) % DROP_COLOURS);
        return;
      case Mode::Pong:                          // swing the near paddle: a flick out sends it out from its end; back into the wall twice fires ice
        if (clicks < 0 && pos < 0.8f) { pongWall(0); return; }
        target += ac * stride() * 1.5f;
        if (target > pongZone()) target = pongZone();
        return;
      case Mode::Pinball:                       // the near paddle
        if (pinLaunch[0] > 0 || pinLock > 0 || pinGrow > 0) return;   // mid-launch or mid-explosion: it's on its own
        if (clicks > 0 && pinPlunge[0] > 0) { pinFire(0); return; }   // wound up, and now turned back out of the corner: it fires
        target += clicks * stride();
        if (target > target2 - 2) target = target2 - 2;
        if (target < 0) {                       // forced back into its corner: that winds up the plunger
          if (pos < 2.0f) { pinPlunge[0] += -target; if (pinPlunge[0] > pinPlungeMax()) pinPlunge[0] = pinPlungeMax(); pinPlungeT[0] = 0; }
          target = 0;
        }
        return;
      case Mode::Pacman:                        // he runs by himself; turning the dial one way speeds him up a little, the other way slows him down
        pmBoost += clicks * (clicks > 0 ? PM_UP_CLICK : PM_DOWN_CLICK);
        if (pmBoost > PM_BOOST_MAX) pmBoost = PM_BOOST_MAX;
        if (pmBoost < PM_SLOW_MAX) pmBoost = PM_SLOW_MAX;
        return;
      case Mode::Swing:  vel += clicks * p.kick * 0.6f; return;
      case Mode::Spring: {
        sinceStretch = 0;
        stretch += clicks * stride();
        float c = rest();
        if (c + stretch < 0) stretch = -c;
        if (c + stretch > len - 1) stretch = (len - 1) - c;
        return;
      }
      case Mode::Bounce: {                    // one way throws it up, the other slams it down so it bounces higher
        float mx = sqrtf(2.4f * len * (len - 1));   // the speed that just reaches the top
        vel += clicks * len * 0.08f;
        if (vel > mx) vel = mx;
        if (vel < -mx * 1.4f) vel = -mx * 1.4f;     // a hard slam can bounce it all the way up
        return;
      }
      case Mode::Campfire: fuel += ac * 0.05f; if (fuel > 1) fuel = 1; return;
      case Mode::Rain: wind += clicks * len * 0.02f; if (wind > len * 0.8f) wind = len * 0.8f; if (wind < -len * 0.8f) wind = -len * 0.8f; return;
      case Mode::Toggle:
        target += clicks * stride(1.0f);
        if (target < 0) target = 0;
        if (target > len - 1) target = (float)(len - 1);
        return;
      case Mode::Swarm:
      case Mode::RainVsFire:
        target += clicks * stride();
        if (target < 0) target = 0;
        if (target > len - 1) target = (float)(len - 1);
        return;
      default: break;
    }
    if (mode == Mode::Fireworks) {
      // a rocket launched in the last 0.6 s gets steered; otherwise launch a new one
      Rocket* r = nullptr;
      for (auto& k : rockets) if (k.live && !k.top && k.age < 0.6f && (!r || k.age < r->age)) r = &k;
      if (r) {
        r->vel += clicks * r->dir * len * 0.05f;
        if (r->vel > maxLaunch()) r->vel = maxLaunch();
        return;
      }
      for (auto& k : rockets) if (!k.live) {
        int c = clicks < 0 ? -clicks : clicks;
        k.live = true; k.top = false; k.pos = k.prev = 0; k.age = 0; k.dir = clicks < 0 ? -1 : 1;
        k.vel = len * (0.55f + 0.09f * c);
        if (k.vel > maxLaunch()) k.vel = maxLaunch();
        k.hue = (uint8_t)(rand01() * 255);
        return;
      }
      return;
    }
    if (mode == Mode::Ball || mode == Mode::Wander) {
      vel += clicks * p.kick;
      if (vel > p.maxSpeed) vel = p.maxSpeed;
      if (vel < -p.maxSpeed) vel = -p.maxSpeed;
    } else {
      // laser: 1 LED per click when turned slowly; a faster spin covers more ground per click
      target += clicks * (mode == Mode::Laser ? (ac >= 4 ? 2.5f : ac >= 2 ? 1.5f : 1.0f) : stride());
      if (target < 0) target = 0;
      if (target > len - 1) target = (float)(len - 1);
    }
  }

  // The second dial. clicks: sign-corrected and accelerated, like input().
  // A third control, where a mode has one (the BTL Music app's sliders; on the pad, the second dial after a click):
  // Matrix's tail length, and the LED finder's colour (up = red, down = white)
  void input3(int clicks) {
    sinceInput = 0;
    if (mode == Mode::Matrix) {
      matTail *= powf(1.2f, (float)clicks);
      float top = len * 0.6f; if (top < 4) top = 4;
      if (matTail < 2) matTail = 2;
      if (matTail > top) matTail = top;
    } else if (mode == Mode::Finder && clicks) alt2 = clicks > 0;
  }
  void input2(int clicks) {
    hands[1] = 0;
    if (mode == Mode::Stacker) { stackerDial(); return; }
    sinceInput = 0;
    if (mode == Mode::Rhythm) return;
    if (mode == Mode::Breakout) { breakoutTurn(clicks); return; }   // either dial moves the paddle
    if (mode == Mode::Invaders) { invadersDial(); return; }
    if (mode == Mode::Missile) { missileTurn(1, clicks); return; }
    if (mode == Mode::Jump) { jumpDial(); return; }
    if (mode == Mode::Tug) { two = true; tugSpin(1, clicks); return; }   // a second player takes red from the computer
    if (mode == Mode::Lander) { landerDial(); return; }
    if (mode == Mode::Kaboom) { kaboomMove((float)clicks); return; }   // fine moves: one LED a click
    if (mode == Mode::Egg) { eggMove((float)clicks); return; }
    int ac = clicks < 0 ? -clicks : clicks;
    float hi = hiEnd();
    auto scale = [&](float& v, float perClick, float lo, float top) {
      v *= powf(perClick, (float)clicks); if (v < lo) v = lo; if (v > top) v = top;
    };
    Mode job = (mode == Mode::Toggle && alt2) ? Mode::Paint : mode;   // Draw & erase switched to trail length
    switch (job) {
      case Mode::Paint: {                       // how long the trail lasts: turn down for a shorter tail, up for a longer one
        if (fadeSec == 0) { if (clicks < 0) fadeSec = 30.0f * powf(0.8f, (float)(-clicks - 1)); }   // from "forever"
        else fadeSec *= powf(1.25f, (float)clicks);
        if (fadeSec > 40.0f) fadeSec = 0;                     // past 40 s = forever again
        else if (fadeSec != 0 && fadeSec < 0.4f) fadeSec = 0.4f;
        return;
      }
      case Mode::Laser:                         // fine moves: 1 LED per click, for creeping up slowly before a pounce
        target += clicks;
        if (target < 0) target = 0;
        if (target > hi) target = hi;
        return;
      case Mode::Matrix:                        // how many drops are falling at once: one click, one drop (clicked: tail length)
        if (alt2) { input3(clicks); return; }
        matAdd += clicks;
        if (matAdd < -11) matAdd = -11;
        if (matAdd > 22) matAdd = 22;
        matWant = matBase + matAdd;
        if (matWant < 1) matWant = 1;
        if (matWant > 24) matWant = 24;
        return;
      case Mode::Beams:                         // how many beams are on the strip at once: one click, one beam
        beamWant += clicks;
        if (beamWant < 1) beamWant = 1;
        if (beamWant > 20) beamWant = 20;
        return;
      case Mode::Fusion:                        // how fast the other balls drift
        rate *= powf(1.15f, (float)clicks);
        if (rate < 0.2f) rate = 0.2f;
        if (rate > 3.0f) rate = 3.0f;
        return;
      case Mode::Finder:                        // ten LEDs a click (a click of the dial: red light / white)
        findAt += clicks * 10; if (findAt < 0) findAt = 0; if (findAt > len - 1) findAt = len - 1;
        return;
      case Mode::MusicBars:                     // how many bars: one click, one bar
        musBars += clicks;
        if (musBars < 2) musBars = 2;
        if (musBars > 8) musBars = 8;
        return;
      case Mode::Music:                         // how bright the glow between the hits is (all the way down = hits only)
        musGlow += clicks * 0.1f;
        if (musGlow < 0) musGlow = 0;
        if (musGlow > 2.0f) musGlow = 2.0f;
        return;
      case Mode::Drop:                          // turn either way: it drops faster for a moment
        dropFast = 0.6f;
        return;
      case Mode::Pong:                          // a second player takes over the far paddle from the computer
        two = true;
        if (clicks < 0 && pos2 > hi - 0.8f) { pongWall(1); return; }
        target2 -= ac * stride() * 1.5f;
        if (target2 < hi - pongZone()) target2 = hi - pongZone();
        return;
      case Mode::Pinball:                       // the far paddle: turning "up" pushes it in toward the middle
        if (pinLaunch[1] > 0 || pinLock > 0 || pinGrow > 0) return;
        if (clicks > 0 && pinPlunge[1] > 0) { pinFire(1); return; }
        target2 -= clicks * stride();
        if (target2 < target + 2) target2 = target + 2;
        if (target2 > hi) {
          if (pos2 > hi - 2.0f) { pinPlunge[1] += target2 - hi; if (pinPlunge[1] > pinPlungeMax()) pinPlunge[1] = pinPlungeMax(); pinPlungeT[1] = 0; }
          target2 = hi;
        }
        return;
      case Mode::Pacman:                        // a second player hurries the ghosts along
        if (clicks > 0 && !pmBlue) pmPush += clicks * stride() * 0.5f;
        return;
      case Mode::Follow: case Mode::Swarm: case Mode::Toggle: {   // Draw & erase: an eraser head
        if (!two) {                              // the second player appears at the far end
          two = true; pos2 = target2 = prevPos2 = hi; lastCell2 = len - 1; retracing2 = false;
          if (mode == Mode::Swarm && swarmJoined) { pos2 = target2 = prevPos2 = target; swarmTogether = 0; swarmGap = 99; }   // split off from the one cloud
          if (mode == Mode::Swarm)
            for (int i = 1; i < MAX_PARTS; i += 2) if (parts[i].live) parts[i].hue = (uint8_t)(150 + rand01() * 25);
        }
        // it starts at the far end, so turning "up" moves it away from there, toward the first player
        target2 -= clicks * stride(mode == Mode::Toggle ? 1.0f : p.step);
        if (target2 < 0) target2 = 0;
        if (target2 > hi) target2 = hi;
        return;
      }
      case Mode::Fireworks: {                   // a second launcher at the far end, firing back down
        two = true;
        Rocket* r = nullptr;
        for (auto& k : rockets) if (k.live && k.top && k.age < 0.6f && (!r || k.age < r->age)) r = &k;
        if (r) {                                 // steer the newest one
          r->vel -= clicks * r->dir * len * 0.05f;
          if (r->vel < -maxLaunch()) r->vel = -maxLaunch();
          return;
        }
        for (auto& k : rockets) if (!k.live) {
          k.live = true; k.top = true; k.pos = k.prev = hi; k.age = 0; k.dir = clicks < 0 ? -1 : 1;
          k.vel = -len * (0.55f + 0.09f * ac);
          if (k.vel < -maxLaunch()) k.vel = -maxLaunch();
          k.hue = (uint8_t)(rand01() * 255);
          return;
        }
        return;
      }
      case Mode::Campfire: {                    // douse it: less fuel, and a puff of steam off the flames
        if (fuel <= 0) return;
        fuel -= ac * 0.12f; if (fuel < 0) fuel = 0;    // water beats wood: twice what a stoke adds
        float H = fuel * len * 0.85f;
        for (int i = 0; i < 2 + ac && i < 8; i++)
          addSpark(H * rand01(), len * (0.04f + 0.12f * rand01()), 1.6f + rand01(), (uint8_t)(130 + rand01() * 20));
        return;
      }
      case Mode::Spring:                        // same direction as the second player in Follow
        anchorTo -= clicks * stride();
        if (anchorTo < 0) anchorTo = 0;
        if (anchorTo > hi) anchorTo = hi;
        return;
      case Mode::Ball: case Mode::Swing: scale(trailMul, 1.25f, 0.3f, 14.0f); return;   // longer or shorter tail
      case Mode::Bounce: scale(gravMul, 0.88f, 0.12f, 3.0f); return;                   // up = lighter (moon), down = heavier
      case Mode::Rain: case Mode::RainVsFire: scale(rate, 1.2f, 0.15f, 5.0f); return;  // more or less of it
      default: return;
    }
  }

  // LEDs per dial click for the modes that follow the dial: 2 on short strips, more on long ones
  // (4 on 300 LEDs) so a few clicks always visibly move it
  float stride(float least) const { float s = len / 75.0f; return s > least ? s : least; }
  float stride() const { return stride(p.step); }

  void burst(const Rocket& r) {
    int n = 18 + (int)(rand01() * 14);
    for (auto& s : sparks) {
      if (s.live) continue;
      if (n-- <= 0) break;
      float dir = rand01() < 0.5f ? -1.0f : 1.0f;
      s.live = true; s.pos = r.pos; s.life = 1.0f;
      s.vel = dir * len * (0.05f + rand01() * 0.4f);
      s.decay = 0.55f + rand01() * 0.7f;
      s.hue = (uint8_t)(r.hue + (int)(rand01() * 40) - 20);
    }
  }
  void stepFireworks(float dt) {
    float hi = (float)(len - 1), g = gravity();
    for (auto& r : rockets) {
      if (!r.live) continue;
      r.age += dt;
      r.prev = r.pos;
      r.pos += r.vel * dt;
      if (!r.top) {
        r.vel -= g * dt;
        if (r.pos >= hi) { r.pos = hi; r.live = false; burst(r); }
        else if (r.vel <= 0) { r.live = false; burst(r); }          // top of the arc
      } else {                                                       // mirror image, from the far end
        r.vel += g * dt;
        if (r.pos <= 0) { r.pos = 0; r.live = false; burst(r); }
        else if (r.vel >= 0) { r.live = false; burst(r); }
      }
    }
    stepSparks(dt, 0.3f, 0.25f);
  }
  // gravityFactor: share of gravity pulling sparks toward LED 0; dragKeep: speed kept per second
  void stepSparks(float dt, float gravityFactor, float dragKeep) {
    float hi = (float)(len - 1), g = gravity() * gravityFactor, drag = powf(dragKeep, dt);
    for (auto& s : sparks) {
      if (!s.live) continue;
      s.vel = s.vel * drag - g * dt;
      s.pos += s.vel * dt;
      s.life -= s.decay * dt;
      if (s.life <= 0 || s.pos < 0 || s.pos > hi) s.live = false;
    }
  }
  void addSpark(float at, float vel, float decay, uint8_t hue) {
    for (auto& s : sparks) if (!s.live) { s.live = true; s.pos = at; s.vel = vel; s.life = 1; s.decay = decay; s.hue = hue; return; }
  }
  Part* freePart() { for (auto& q : parts) if (!q.live) return &q; return nullptr; }
  void clampPos() {
    float hi = (float)(len - 1);
    if (pos < 0) { pos = 0; if (vel < 0) vel = -vel * 0.5f; }
    if (pos > hi) { pos = hi; if (vel > 0) vel = -vel * 0.5f; }
  }

  // Step a cursor cell by cell. Moving onto dark LEDs draws; moving back onto the trail erases it from the tip.
  void toggleWalk(float& at, float tgt, int& cellNow, bool& retr, float dt, int hueShift) {
    float k = dt * 18.0f; if (k > 1) k = 1;
    at += (tgt - at) * k;
    if (fabsf(tgt - at) < 0.02f) at = tgt;
    int cell = (int)(at + 0.5f);
    int n = len < MAX_HEAT ? len : MAX_HEAT;
    while (cellNow != cell) {
      int from = cellNow, to = cellNow + (cell > cellNow ? 1 : -1);
      cellNow = to;
      if (to < 0 || to >= n || from < 0 || from >= n) continue;
      if (heat[to] > 0) { heat[from] = 0; retr = true; }               // back onto the trail: erase where we were
      else if (retr) { heat[from] = 0; retr = false; }                 // reached the start of the trail: last one off
      else { heat[to] = 1.0f + (float)(((int)(hueDrift * 4.0f) + hueShift) & 0xFF); cellLife[to] = 255; }  // fresh ground: draw
    }
  }
  // ---------- Beams ----------
  // A beam is a Part: pos = its front edge, vel = LEDs per second (negative = coming from the far end),
  // hue = its colour, phase = its length in LEDs. Colours are added where beams overlap, so they mix like
  // light: red + green = yellow, blue + yellow = white.
  static constexpr float BEAM_SLOW = 0.6f;       // how much of its speed a beam loses while crossing another
  float beamSlowOdds = 0.4f;                     // the chance a beam slows for a crossing; the rest go straight through
  void fireBeam(bool fromTop, float speed, int hue = -1) {
    float top = len * 1.3f; if (speed > top) speed = top;
    int live = 0; for (auto& q : parts) live += q.live;
    if (live >= 20) return;
    for (auto& q : parts) if (!q.live) {
      q.live = true; q.pos = fromTop ? hiEnd() : 0; q.vel = fromTop ? -speed : speed;
      q.hue = (uint8_t)(hue >= 0 ? hue : (int)(rand01() * 255));
      q.phase = len * (0.04f + rand01() * 0.10f); if (q.phase < 4) q.phase = 4;   // short darts to long bars
      q.kind = 0; q.life = 1; q.decay = 0;
      return;
    }
  }
  void stepBeams(float dt) {
    float hi = hiEnd();
    for (auto& q : parts) {
      if (!q.live) continue;
      // crossing a beam coming the other way, some beams ease down to under half speed, then pick back up once
      // clear; the rest go straight through. Each beam decides once per crossing (kind: 0 = clear, 1 = slowing
      // for this one, 2 = going straight through). decay holds how much it's slowed (0 = full speed)
      float lo = q.vel > 0 ? q.pos - q.phase : q.pos, up = lo + q.phase; bool meet = false;
      for (auto& o : parts) {
        if (!o.live || &o == &q || (o.vel > 0) == (q.vel > 0)) continue;
        float olo = o.vel > 0 ? o.pos - o.phase : o.pos;
        if (olo < up && olo + o.phase > lo) { meet = true; break; }
      }
      if (!meet) q.kind = 0;
      else if (q.kind == 0) q.kind = rand01() < beamSlowOdds ? 1 : 2;
      float k = dt * 5; if (k > 1) k = 1;
      q.decay += ((q.kind == 1 ? BEAM_SLOW : 0) - q.decay) * k;
      q.pos += q.vel * (1 - q.decay) * dt;
      if (q.vel > 0 ? q.pos - q.phase > hi : q.pos + q.phase < 0) q.live = false;   // its tail has left the strip
    }
    // by itself: keeps beamWant beams on the strip, from either end at random and at all sorts of speeds,
    // so they keep running into each other. Turned down, the extra ones just run off the end.
    int live = 0; for (auto& q : parts) live += q.live;
    spawnAcc[0] -= dt;
    if (spawnAcc[0] <= 0 && live < beamWant) {
      spawnAcc[0] = 0.15f + rand01() * 0.5f;       // a moment apart, so they don't all start together
      fireBeam(rand01() < 0.5f, len * (0.05f + rand01() * 0.17f) * beamMul);
    }
  }

  // ---------- Matrix ----------
  // Green code rain, as on the film's screens, on one line of LEDs. Each drop is a Part: a bright head that
  // falls from the far end of the strip towards LED 0 at its own speed. heat[] is the green left behind at
  // each LED: set to full as a head passes, then fading, with the odd LED flaring up again for a moment the
  // way the characters on the screen change. Part fields: pos, vel (negative), phase = how long its trail lasts.
  void stepMatrix(float dt) {
    int n = len < MAX_HEAT ? len : MAX_HEAT;
    // The trails fade so they're about matTail LEDs long at the drops' average speed (a drop covers the strip
    // in 2 to 5 seconds): gone to 5% after that far, which takes 4.3 half-lives.
    float avgSpeed = len * 0.39f * matMul; if (avgSpeed < 1) avgSpeed = 1;
    float half = matTail / avgSpeed / 4.3f; if (half < 0.01f) half = 0.01f;
    float keep = powf(0.5f, dt / half);
    for (int i = 0; i < n; i++) {
      if (heat[i] <= 0) continue;
      heat[i] *= keep;
      if (heat[i] < 0.015f) heat[i] = 0;
      else if (heat[i] < 0.6f && rand01() < dt * 0.7f) heat[i] *= 1.0f + 1.2f * rand01();   // a character changes: it flares (in proportion, so a trail still dies away)
    }
    int live = 0;
    for (auto& q : parts) {
      if (!q.live) continue;
      float was = q.pos;
      q.pos += q.vel * dt;
      int a = (int)ceilf(q.pos), b = (int)floorf(was);                                   // every LED the head passed this frame
      for (int i = a; i <= b; i++) if (i >= 0 && i < n) heat[i] = q.phase;
      if (q.pos < -1) q.live = false; else live++;
    }
    spawnAcc[0] -= dt;
    if (spawnAcc[0] <= 0 && live < matWant) {
      spawnAcc[0] = (0.1f + rand01() * 0.9f) / (matMul > 0.5f ? matMul : 0.5f);          // irregular, like rain
      if (Part* q = freePart()) {
        q->live = true; q->kind = 0; q->pos = hiEnd() + 1; q->life = 1; q->decay = 0; q->hue = 0;
        q->vel = -len * (0.18f + rand01() * 0.42f) * matMul;                             // top to bottom in about 2 to 5 seconds
        q->phase = 0.55f + rand01() * 0.45f;                                             // some trails brighter than others
      }
    }
  }

  // ---------- Fusion ----------
  // A ball is a Part: life = its size (1 = small), phase = its colour (0-256 round the colour wheel),
  // decay = how brightly it's flashing from a bump, kind = frames left during which it passes through others,
  // hue is a set of flags: 1 = the ball the player is steering (it has a white core); FUS_UNSTABLE = grown too
  // big and about to shatter, with the hits it can still take in bits 1-2.
  // The rule: when two balls meet they bounce like pinballs and each takes on some of the other's colour
  // (sparks in the colour they're heading for fly off the bump, so you can see it happen).
  // Once two balls are close enough in colour when they meet, they merge into one bigger ball instead,
  // with a ring of sparks. A ball that reaches size 5 is unstable and bursts back into small balls of fresh colours.
  // Turn the toy dial and the nearest ball becomes yours: flick it into the others. Yours merges twice as
  // easily (FUSION_MINE vs FUSION_NEAR apart in colour), so ramming something once or twice absorbs it.
  static constexpr float FUSION_NEAR = 34.0f, FUSION_MINE = 68.0f;
  static const int FUSION_MAX = 12;
  float fusionRadius(float size) const { float b = len * 0.018f; if (b < 2.0f) b = 2.0f; return b * sqrtf(size); }
  int fusionCount() const { int n = 0; for (auto& q : parts) n += q.live; return n; }
  Part* fusionAdd(float at, float v, float hue, float size) {
    for (auto& q : parts) if (!q.live) {
      q.live = true; q.pos = at; q.vel = v; q.life = size; q.decay = 0; q.kind = 0;
      q.phase = fmodf(hue + 512.0f, 256.0f); q.hue = 0;
      return &q;
    }
    return nullptr;
  }
  void fusionFire(bool fromTop, float speed) {
    if (fusionCount() >= FUSION_MAX) {                 // full: give the nearest ball to that end a shove instead
      Part* best = nullptr;
      for (auto& q : parts) if (q.live && (!best || (fromTop ? q.pos > best->pos : q.pos < best->pos))) best = &q;
      if (best) { best->vel += fromTop ? -speed : speed; best->decay = 1; }
      return;
    }
    fusionAdd(fromTop ? hiEnd() - 1 : 1, fromTop ? -speed : speed, rand01() * 256, 1);
  }
  static const uint8_t FUS_UNSTABLE = 0x80;
  static bool fusMine(const Part& q) { return (q.hue & 1) != 0; }
  static bool fusUnstable(const Part& q) { return (q.hue & FUS_UNSTABLE) != 0; }
  static int fusHitsLeft(const Part& q) { return (q.hue >> 1) & 3; }
  Part* fusionMine() { for (auto& q : parts) if (q.live && fusMine(q)) return &q; return nullptr; }
  void fusionSteer(int clicks) {
    Part* me = fusionMine();
    if (!me) {                                         // none yet: the ball nearest the near end becomes yours
      for (auto& q : parts) if (q.live && (!me || q.pos < me->pos)) me = &q;
      if (!me) return;
      me->hue |= 1; me->decay = 1;
    }
    fusHold = 6.0f;
    float top = len * 1.2f;
    me->vel += clicks * len * 0.05f;
    if (me->vel > top) me->vel = top;
    if (me->vel < -top) me->vel = -top;
  }
  void stepFusion(float dt) {
    float hi = hiEnd(), vmin = len * 0.07f * rate, vmax = len * 0.5f * rate;
    if (fusHold > 0) { fusHold -= dt; if (fusHold <= 0) { fusHold = 0; for (auto& q : parts) q.hue &= (uint8_t)~1; } }   // left alone: your ball goes back to drifting
    for (auto& q : parts) {
      if (!q.live) continue;
      if (q.kind) q.kind--;
      q.decay *= powf(0.03f, dt);
      float sp = fabsf(q.vel);
      if (fusMine(q)) q.vel *= powf(0.25f, dt);        // yours: goes where you flick it and rolls to a stop
      else {                                           // the rest: kept moving, but not crazily fast
        if (sp < vmin) q.vel = (q.vel < 0 ? -1 : 1) * (sp + (vmin - sp) * dt * 2 + 0.01f);
        if (sp > vmax) q.vel -= (q.vel - (q.vel < 0 ? -vmax : vmax)) * (dt * 3 > 1 ? 1 : dt * 3);   // a ball you've smacked eases back to cruising speed
      }
      q.pos += q.vel * dt;
      float r = fusionRadius(q.life);
      if (q.pos < r && q.vel < 0) { q.pos = r; q.vel = -q.vel; }           // off the ends
      if (q.pos > hi - r && q.vel > 0) { q.pos = hi - r; q.vel = -q.vel; }
      if (q.pos < 0) q.pos = 0;
      if (q.pos > hi) q.pos = hi;
    }
    for (int i = 0; i < MAX_PARTS; i++) {
      Part& a = parts[i];
      if (!a.live || a.kind) continue;
      for (int j = i + 1; j < MAX_PARTS; j++) {
        Part& b = parts[j];
        if (!b.live || b.kind || !a.live) continue;
        float gap = b.pos - a.pos, reach = fusionRadius(a.life) + fusionRadius(b.life);
        if (fabsf(gap) >= reach) continue;
        float closing = (a.vel - b.vel) * (gap >= 0 ? 1 : -1);             // > 0 when they're moving toward each other
        if (closing <= 0) continue;
        float d = fmodf(b.phase - a.phase + 384.0f, 256.0f) - 128.0f;      // colour difference, -128..128 round the wheel
        float m = a.life + b.life;
        bool mine = fusMine(a) || fusMine(b);
        bool shaky = fusUnstable(a) || fusUnstable(b);                      // an unstable ball absorbs nothing more: it only bounces
        float meet = a.pos + gap * fusionRadius(a.life) / reach;            // where they touch
        if (!shaky && fabsf(d) < (mine ? FUSION_MINE : FUSION_NEAR)) {      // close in colour: merge
          a.pos = (a.pos * a.life + b.pos * b.life) / m;
          a.vel = (a.vel * a.life + b.vel * b.life) / m;
          a.phase = fmodf(a.phase + d * b.life / m + 256.0f, 256.0f);
          a.life = m; a.decay = 1.5f; b.live = false;
          if (mine) a.hue |= 1;
          for (int k2 = 0; k2 < 10; k2++) addSpark(a.pos, (k2 < 5 ? -1 : 1) * len * (0.15f + 0.07f * (k2 % 5)), 0.6f, (uint8_t)a.phase);   // a ring in the new colour
          // Too big to hold together. It doesn't always shatter at once: it becomes unstable, good for 0, 1 or 2
          // more hits (about a third shatter on this very one). Until it goes it bounces like a pinball.
          if (a.life >= 5.0f) {
            int left = (int)(rand01() * 3.0f); if (left > 2) left = 2;
            if (left == 0) fusionBurst(a);
            else a.hue = (uint8_t)((a.hue & 1) | FUS_UNSTABLE | (left << 1));
          }
        } else {                                                            // different: bounce, and trade some colour
          float va = ((a.life - b.life) * a.vel + 2 * b.life * b.vel) / m;
          float vb = ((b.life - a.life) * b.vel + 2 * a.life * a.vel) / m;
          a.vel = va; b.vel = vb;
          a.phase = fmodf(a.phase + d * 0.3f + 256.0f, 256.0f);
          b.phase = fmodf(b.phase - d * 0.3f + 256.0f, 256.0f);
          a.decay = b.decay = 0.5f;
          for (int k2 = 0; k2 < 4; k2++) addSpark(meet, (rand01() - 0.5f) * len * 0.5f, 0.45f, (uint8_t)fmodf(a.phase + d * 0.5f + 256.0f, 256.0f));   // sparks in the colour they're both heading for
          float over = (reach - fabsf(gap)) * 0.5f * (gap >= 0 ? 1 : -1);  // nudge apart so they don't stick
          a.pos -= over; b.pos += over;
          Part* both[2] = {&a, &b};
          for (Part* u : both) {                                            // each hit on an unstable ball uses one up
            if (!u->live || !fusUnstable(*u)) continue;
            int left = fusHitsLeft(*u) - 1;
            if (left <= 0) fusionBurst(*u);
            else { u->hue = (uint8_t)((u->hue & 1) | FUS_UNSTABLE | (left << 1)); u->decay = 1.2f; }
          }
        }
      }
    }
    // never let it run dry
    spawnAcc[0] -= dt;
    if (fusionCount() < (len < 40 ? 2 : 3) && spawnAcc[0] <= 0) { spawnAcc[0] = 1.5f; fusionFire(rand01() < 0.5f, len * (0.15f + rand01() * 0.2f)); }
  }
  void fusionBurst(Part& big) {                        // too big: back into small balls, colours spread round the wheel
    int n = (int)(big.life + 0.5f);
    float at = big.pos, v0 = big.vel, base = rand01() * 256;
    big.live = false; big.hue = 0;
    for (int k = 0; k < 12; k++) addSpark(at, (rand01() - 0.5f) * len * 1.2f, 0.5f + rand01() * 0.4f, (uint8_t)(rand01() * 255));
    for (int k = 0; k < n; k++) {
      float out = (k - (n - 1) * 0.5f) / (n * 0.5f);   // -1..1 across the fragments
      Part* q = fusionAdd(at + out * 2, v0 * 0.3f + out * len * 0.35f, base + k * 256.0f / n, 1);
      if (q) { q->kind = 25; q->decay = 2; }           // they fly through each other for half a second
    }
  }

  // ---------- Music ----------
  // The BTL Music app listens to what a computer is playing and tells the pad what's in it. Each kind of
  // event is a Part with its own look (kind):
  //   1 pulse   two soft pulses run outward from the middle of the strip, in the chord's colour. While the app
  //             is following a steady beat, every BEAT sends them (reaching the ends in one beat, bigger on the
  //             bar's "one"), so the main motion is always in time; with no steady beat, each bass hit does.
  //   5 thump   a bass hit while the beat is running: a quick white-hot swell in the middle
  //   2 clap    a few soft blooms open at random places, in a pastel of the chord's opposite colour
  //   3 hat     one to three single LEDs glint faintly
  //   4 note    one soft bloom opens somewhere and fades slowly, in a colour next to the chord's
  // A chord change sweeps the glow's new colour along the strip. Between hits the whole strip glows dimly in
  // the chord colour, brighter with the volume and when the music swells.
  // Part fields here: pos, vel, life (1 -> 0), decay (life lost per second), phase (half-width in LEDs), hue, kind.
  void musicLevels(float volume, float bass, float swell, uint8_t hue) {
    musVol = volume; musBass = bass; musSwell = swell; musHueTo = hue; musAge = 0;
  }
  bool wantsMusic() const { return mode == Mode::Music || mode == Mode::MusicBars || mode == Mode::Rhythm; }   // (Rhythm: only the beat)
  // ---------- Music bars ----------
  // The same app, drawn as a row of level meters. The strip is cut into musBars equal sections with dark LEDs
  // between them; each section is one bar that fills from its low end with how loud its pitch range is, bass in
  // the first section, treble in the last, red through to violet. A brighter LED hangs at each bar's recent peak
  // and sinks slowly. Bars rise quickly and fall gently; nothing flashes.
  void musicBands(const float* six) { for (int i = 0; i < 6; i++) musBandIn[i] = six[i] < 0 ? 0 : (six[i] > 1 ? 1 : six[i]); }
  int barCount() const {                        // (each bar needs at least 3 LEDs: 2 to light, 1 dark between)
    int room = len;
    if (barRepeat) for (int w = 0; w < walls(); w++) { int l = wallStart(w + 1) - wallStart(w); if (l < room) room = l; }
    int nb = musBars; if (nb > room / 3) nb = room / 3; return nb < 1 ? 1 : nb;
  }
  void stepBars(float dt) {
    musClock += dt; musAge += dt;
    bool gone = musAge > 1.5f;
    if (gone) musVol *= powf(0.2f, dt);
    int nb = barCount();
    float up = dt * 20; if (up > 1) up = 1;
    for (int k = 0; k < 8; k++) {
      float want = 0;
      if (k < nb && !gone) {                       // this bar's level: its place between the six the app sends
        float at = nb > 1 ? k * 5.0f / (nb - 1) : 0.0f; int i0 = (int)at; if (i0 > 4) i0 = 4;
        want = (musBandIn[i0] + (musBandIn[i0 + 1] - musBandIn[i0]) * (at - i0)) * musPunch;
        if (want > 1) want = 1;
      }
      if (want > musBar[k]) musBar[k] += (want - musBar[k]) * up;
      else { musBar[k] -= dt * 1.4f; if (musBar[k] < want) musBar[k] = want; }
      if (musBar[k] >= musPeak[k]) { musPeak[k] = musBar[k]; musHold[k] = 0; }
      else { musHold[k] += dt; if (musHold[k] > 0.35f) { musPeak[k] -= dt * 0.45f; if (musPeak[k] < musBar[k]) musPeak[k] = musBar[k]; } }
    }
  }
  Part* musAdd(uint8_t kind, float at, float v, float decay, float halfWidth, uint8_t hue) {
    Part* q = freePart();
    if (!q) return nullptr;
    q->live = true; q->kind = kind; q->pos = at; q->vel = v; q->life = 1; q->decay = decay; q->phase = halfWidth; q->hue = hue;
    return q;
  }
  // every packet: is a steady beat being followed, and how fast
  void musicTempo(bool on, uint8_t bpm) {
    musBeatOn = on && bpm > 0;
    if (musBeatOn) musBeatSec = 60.0f / bpm;
  }
  // a beat lands now; pos = its place in the bar (0 = the "one")
  void musicBeat(uint8_t pos) {
    if (mode == Mode::Rhythm) { rhyBeatAt = rhyClock; return; }
    if (mode != Mode::Music) return;
    musSinceBeat = 0;
    float c = center();
    float v = (len * 0.5f) / (musBeatSec > 0.2f ? musBeatSec : 0.2f);     // out to the ends in one beat
    bool one = pos == 0;
    float w = len * (one ? 0.05f : 0.03f) * musPunch; if (w < 1.5f) w = 1.5f;
    float start = one ? 1.0f : 0.6f;                                      // how bright it sets off
    float decay = start * 0.9f / (musBeatSec > 0.2f ? musBeatSec : 0.2f); // either way, nearly faded just as it arrives
    for (int side = 0; side < 2; side++) {
      Part* q = musAdd(1, c, side ? -v : v, decay, w, (uint8_t)musHue);   // (a pulse fades in over its first few LEDs of travel: see renderMusic)
      if (q) q->life = start;
    }
  }
  // Calm by design. Fast, bright, high-contrast flashing can trigger seizures in people with photosensitive
  // epilepsy, and is unpleasant for everyone else. So, at every dial setting:
  //   - nothing snaps on: every event fades in over MUS_ATTACK seconds and fades out more slowly
  //   - no white: events are in colour (claps a pastel of the chord's opposite colour), at a capped brightness
  //   - each kind of event is drawn at most about three times a second (MUS_GAP), however fast the music is
  //   - the background glow never goes to black, so the contrast stays low
  static constexpr float MUS_ATTACK = 0.12f, MUS_GAP = 0.34f;
  float musBright() const {                       // peak brightness of an event, 0-1: the toy dial raises it a little
    float b = 0.40f + 0.20f * (musPunch - 1.0f);
    return b < 0.25f ? 0.25f : (b > 0.70f ? 0.70f : b);
  }
  // strengths 0-1; 0 = that kind isn't in this event
  void musicHit(float kick, float clap, float hat, float note, float change) {
    if (mode != Mode::Music) return;
    float hi = hiEnd(), c = center();
    uint8_t hueNow = (uint8_t)musHue;
    if (kick > 0 && musSince[0] >= MUS_GAP) {
      musSince[0] = 0;
      if (musBeatOn) {                         // the beat already drives the pulses: a bass hit is a soft swell in the middle
        float w = len * 0.045f * musPunch; if (w < 2) w = 2;
        Part* q = musAdd(5, c, 0, 3.0f, w, hueNow);
        if (q) q->life = 0.5f + 0.5f * kick;
      } else {
        float v = len * (0.9f + 0.9f * kick), w = len * 0.035f * musPunch; if (w < 1.5f) w = 1.5f;
        Part* a = musAdd(1, c, v, 1.5f, w, hueNow); Part* b = musAdd(1, c, -v, 1.5f, w, hueNow);
        if (a) a->life = 0.45f + 0.55f * kick;
        if (b) b->life = 0.45f + 0.55f * kick;
      }
    }
    if (clap > 0 && musSince[1] >= MUS_GAP) {  // a few soft blooms in a pastel of the opposite colour
      musSince[1] = 0;
      int n = 2 + (int)(clap * 1.5f * musPunch); if (n > 5) n = 5;
      float w = len * 0.02f * musPunch; if (w < 2) w = 2;
      for (int i = 0; i < n; i++) { Part* q = musAdd(2, rand01() * hi, 0, 2.2f, w, (uint8_t)(hueNow + 128)); if (q) q->life = 0.5f + 0.5f * clap; }
    }
    if (hat > 0 && musSince[2] >= 0.25f) {     // one to three faint single LEDs
      musSince[2] = 0;
      int n = 1 + (int)(hat * 1.5f * musPunch); if (n > 3) n = 3;
      for (int i = 0; i < n; i++) { Part* q = musAdd(3, rand01() * hi, 0, 4.0f, 0, 0); if (q) q->life = 0.4f + 0.6f * hat; }
    }
    if (note > 0 && musSince[3] >= MUS_GAP) {
      musSince[3] = 0;
      float w = len * 0.03f * musPunch; if (w < 2) w = 2;
      Part* q = musAdd(4, len * 0.08f + rand01() * len * 0.84f, 0, 1.3f, w, (uint8_t)(hueNow + 40 + (int)(rand01() * 30)));
      if (q) q->life = 0.5f + 0.5f * note;
    }
    if (change > 0) { musWipeFrom = musHue; musWipe = 0; musWipeUp = !musWipeUp; }
  }
  void stepMusic(float dt) {
    musClock += dt; musAge += dt; musSinceBeat += dt;
    if (musAge > 1.5f) musBeatOn = false;
    if (musAge > 1.5f) { musVol *= powf(0.2f, dt); musBass *= powf(0.2f, dt); musSwell *= powf(0.2f, dt); }   // the app went quiet: fade out
    // the glow's colour eases toward the chord's, the short way round the wheel; a change sweeps instead (see render)
    float d = fmodf(musHueTo - musHue + 384.0f, 256.0f) - 128.0f;
    float k = dt / 1.2f; if (k > 1) k = 1;
    musHue = fmodf(musHue + d * k + 256.0f, 256.0f);
    if (musWipe < 1) { musWipe += dt / 1.1f; if (musWipe > 1) musWipe = 1; }
    float hi = hiEnd();
    for (float& v : musSince) v += dt;
    for (auto& q : parts) {
      if (!q.live) continue;
      q.life -= q.decay * dt;
      if (q.kind == 1) q.pos += q.vel * dt;       // a pulse travels...
      else q.vel += dt;                           // ...everything else stays put, and "vel" counts its age (for the fade-in)
      if (q.life <= 0 || q.pos < -q.phase - 2 || q.pos > hi + q.phase + 2) q.live = false;
    }
  }

  // ---------- Pong ----------
  // One strip, a paddle at each end. A paddle rests at its end LED and that's an open goal: you have to
  // swing it out (flick the dial) to meet the ball. The ball leaves with the swing's speed added, then
  // slows as it rolls, so every rally has a different pace. First to PONG_WIN.
  float pongZone() const {                                                       // how far a paddle can reach
    float z = len * 0.22f, most = hiEnd() * 0.45f;
    if (z < 4) z = 4;
    return z > most ? most : z;
  }
  float pongSlow() const { float v = len * 0.14f; return v < 3 ? 3 : v; }        // the ball never rolls slower than this
  void pongServe() {                              // from the middle, gently, toward whoever lost the point
    pongX = center(); pongV = (pongWho == 0 ? 1.0f : -1.0f) * len * 0.30f; pongAi[0] = pongAi[1] = 0;
  }
  // A turn back into your own wall while your paddle rests there. Two separate pushes (a short pause between)
  // within 1.5 s fire an ice shard, if that player's last one has had time to recharge.
  void pongWall(int s) {
    float now = pongClock;
    if (now - wallLast[s] > 0.2f) {                       // a new push, not more clicks of the same one
      if (now - wallFirst[s] > 1.5f) { wallFirst[s] = now; wallPushes[s] = 1; } else wallPushes[s]++;
    }
    wallLast[s] = now;
    if (wallPushes[s] >= 2 && iceReady[s] <= 0 && !iceOn[s]) {
      iceOn[s] = true; iceX[s] = s ? hiEnd() - 1 : 1; iceV[s] = (s ? -1.0f : 1.0f) * len * 1.1f;
      iceReady[s] = 4.0f; wallPushes[s] = 0; wallFirst[s] = -9;
    }
  }
  void stepPong(float dt) {
    float hi = hiEnd(), zone = pongZone();
    pongClock += dt;
    flashGlow *= powf(0.05f, dt);
    if (pongWin > 0) {                            // someone won: celebrate, then a fresh game
      pongWin -= dt;
      if (pongWin <= 0) { pongWin = 0; pongScore[0] = pongScore[1] = 0; pongPause = 0.8f; pongX = center(); pongV = 0; }
      return;
    }
    // paddles: swung out by the dial, and they fall back to their end by themselves
    float back = zone / 0.45f * dt;
    target -= back; if (target < 0) target = 0;
    target2 += back; if (target2 > hi) target2 = hi;
    float k = dt * 25.0f; if (k > 1) k = 1;
    float oldA = pos, oldB = pos2;
    pos += (target - pos) * k; pos2 += (target2 - pos2) * k;
    float fade = powf(0.01f, dt);
    float vA = (pos - oldA) / dt, vB = (oldB - pos2) / dt;     // outward speed of each
    pongSwing[0] *= fade; if (vA > pongSwing[0]) pongSwing[0] = vA;
    pongSwing[1] *= fade; if (vB > pongSwing[1]) pongSwing[1] = vB;
    if (pongPause > 0) {                          // between points
      pongPause -= dt;
      if (pongPause <= 0) { pongPause = 0; pongServe(); }
      return;
    }
    float top = len * 1.8f, slow = pongSlow();
    // the computer: on the far end until a second player turns up, and with self-play on the near end too
    for (int s = 0; s < 2; s++) {
      if (s ? two : !bot(0)) { pongAi[s] = 0; continue; }
      float v = s ? pongV : -pongV, d = s ? hi - pongX : pongX;   // coming this way how fast, and how far off
      if (v > 0 && d < zone) {
        if (pongAi[s] == 0) {                     // decide once per approach; fast balls are harder to get
          float miss = 0.10f + 0.30f * (v / top);
          if (!two && bot(0)) miss *= 0.5f;       // both ends are the computer: longer rallies to watch
          pongAi[s] = rand01() < miss ? 2 : 1;
          pongAiAt[s] = zone * (0.15f + rand01() * 0.6f);
        }
        if (pongAi[s] == 1 && d <= pongAiAt[s]) {
          if (s) target2 = pos2 = pongX + 1; else target = pos = pongX - 1;
          pongSwing[s] = len * (0.25f + rand01() * 0.7f); pongAi[s] = 0;
        }
      } else if (v < 0) pongAi[s] = 0;
    }
    if (pongChill > 0) { pongChill -= dt; top = len * 0.5f; }   // a chilled ball can't be hit hard
    // the ball rolls, losing speed, but never quite stops
    pongV *= powf(0.80f, dt);
    if (pongV > top) pongV = top;
    if (pongV < -top) pongV = -top;
    if (fabsf(pongV) < slow) pongV = pongV < 0 ? -slow : slow;
    float ballWas = pongX;
    pongX += pongV * dt;
    // ice shards fly toward the other end; one that meets the ball (they pass each other this frame) slows it right down
    for (int s = 0; s < 2; s++) {
      if (iceReady[s] > 0) iceReady[s] -= dt;
      if (!iceOn[s]) continue;
      float before = iceX[s] - ballWas;
      iceX[s] += iceV[s] * dt;
      float after = iceX[s] - pongX;
      if ((before > 0) != (after > 0) || fabsf(after) < 1.0f) {
        iceOn[s] = false; pongChill = 3.0f; flashGlow = 0.4f;
        float sp = fabsf(pongV) * 0.35f; if (sp < slow) sp = slow;
        pongV = pongV < 0 ? -sp : sp;
      } else if (iceX[s] < 0 || iceX[s] > hi) iceOn[s] = false;
    }
    // a paddle that's out from its end is a wall: the ball comes back with the swing added
    if (pos > 0.8f && pongV < 0 && pongX <= pos + 1) { pongX = pos + 1; pongV = -pongV * 0.6f + pongSwing[0] * 0.9f; flashGlow = 0.6f; }
    if (pos2 < hi - 0.8f && pongV > 0 && pongX >= pos2 - 1) { pongX = pos2 - 1; pongV = -(pongV * 0.6f + pongSwing[1] * 0.9f); flashGlow = 0.6f; }
    // past a resting paddle: a point
    int w = -1;
    if (pongX < 0) w = 1; else if (pongX > hi) w = 0;
    if (w >= 0) {
      pongScore[w]++; pongWho = w; pongV = 0; pongX = center(); pongAi[0] = pongAi[1] = 0;
      if (pongScore[w] >= PONG_WIN) pongWin = 3.5f; else pongPause = 1.6f;
    }
  }

  // ---------- Stacker ----------
  // The strip is the play field, with ten level marks above it at the far end. The bar below sits still; a bar
  // of the same length slides back and forth over the whole field. Stop it: the part over the bar below stays
  // and becomes the new bar below, the rest falls off. Each level the bar is a little shorter (even after a
  // perfect stop) and faster. Miss the bar below completely and it's over; ten levels is the top.
  int stkStep() const { int s = len / 30; return s < 2 ? 2 : s; }                  // LEDs per level mark
  float stkField() const { float f = (float)(len - STK_WIN * stkStep() - 1); return f < 3 ? 3 : f; }
  float stkSpeed() const { return stkField() * 0.5f * powf(1.13f, (float)stkLevel); }
  void stackerNew() {
    stkLevel = 0; stkEnd = 0; stkWon = false; stkCut = 0; stkGood = 0; stkDialQuiet = 9;
    float f = stkField();
    stkLen0 = f * 0.3f; if (stkLen0 < 3) stkLen0 = 3; if (stkLen0 > f) stkLen0 = f;
    stkLo = (f - stkLen0) * 0.5f; stkHi = stkLo + stkLen0;                          // the floor: in the middle
    stackerBar(stkLen0);
  }
  void stackerBar(float l) {                    // the next bar slides in from one end, the ends taking turns
    float f = stkField();
    stkLen = l < 1 ? 1 : l;
    bool fromTop = stkLevel % 2 == 1;
    stkPos = fromTop ? f - stkLen : 0;
    stkV = (fromTop ? -1 : 1) * stkSpeed();
    stkWait = 0.35f;
  }
  void stackerDial() {                          // a flick of a dial is one stop, however many clicks it turns
    if (stkDialQuiet > 0.35f) stackerStop();
    stkDialQuiet = 0;
  }
  void stackerStop() {
    sinceInput = 0;
    if (stkEnd > 0 || stkWait > 0) return;
    float a = stkPos, b = stkPos + stkLen;
    float over = (a < stkLo ? stkLo - a : 0) + (b > stkHi ? b - stkHi : 0);
    if (over < 0.5f && stkLen <= stkHi - stkLo + 0.01f) {         // within half an LED: a perfect stop, nothing falls
      if (a < stkLo) { b += stkLo - a; a = stkLo; }
      if (b > stkHi) { a -= b - stkHi; b = stkHi; }
      stkGood = 0.6f;
    }
    float lo = a > stkLo ? a : stkLo, hi = b < stkHi ? b : stkHi;
    if (hi - lo < 0.6f) { stkCutLo = a; stkCutHi = b; stkCut = 0.6f; stkEnd = 2.0f; stkWon = false; return; }   // missed it: over
    if (a < lo - 0.05f) { stkCutLo = a; stkCutHi = lo; stkCut = 0.6f; }   // what hung over falls off and fades
    else if (b > hi + 0.05f) { stkCutLo = hi; stkCutHi = b; stkCut = 0.6f; }
    stkLo = lo; stkHi = hi; stkLevel++;
    if (stkLevel >= STK_WIN) { stkEnd = 4.0f; stkWon = true; return; }
    float most = stkLen0 * (1.0f - 0.055f * stkLevel);                               // shorter each level, even when perfect
    stackerBar(hi - lo < most ? hi - lo : most);
  }
  void stepStacker(float dt) {
    stkDialQuiet += dt;
    if (stkCut > 0) stkCut -= dt;
    if (stkGood > 0) stkGood -= dt;
    if (stkEnd > 0) { stkEnd -= dt; if (stkEnd <= 0) stackerNew(); return; }
    if (stkWait > 0) { stkWait -= dt; return; }
    float f = stkField(), room = f - stkLen;
    if (room <= 0) { stkPos = 0; return; }
    stkPos += stkV * dt;
    for (int k = 0; k < 4 && (stkPos < 0 || stkPos > room); k++) {               // bounce off the ends of the field
      if (stkPos < 0) { stkPos = -stkPos; stkV = fabsf(stkV); }
      if (stkPos > room) { stkPos = 2 * room - stkPos; stkV = -fabsf(stkV); }
    }
    if (stkPos < 0) stkPos = 0;
    if (stkPos > room) stkPos = room;
  }

  // ---------- Simon ----------
  // Four sections, each its own colour. The strip glows the sequence one section at a time (never faster than
  // 3 a second), then it's your turn: press the keys in the same order. Get them all and the sequence grows by
  // one. A wrong key, or 5 seconds without one, ends it: the section you should have pressed glows softly.
  float simOn() const { float v = 0.5f - 0.015f * simLen; return v < 0.25f ? 0.25f : v; }       // how long each glow lasts
  float simGap() const { float v = 0.2f - 0.005f * simLen; return v < 0.12f ? 0.12f : v; }      // dark between glows
  void simonNew() {
    simLen = 0; simMiss = -1; for (float& g : simGlow) g = 0;
    simonGrow();
    simClock = -0.8f;                              // a moment before the first glow
  }
  void simonGrow() {
    if (simLen < SIM_WIN) simSeq[simLen++] = (uint8_t)((int)(rand01() * 4) & 3);
    simState = 0; simAt = 0; simClock = -0.5f;
  }
  void simonKey(int c) {
    sinceInput = 0;
    if (simState != 1) return;                     // only on your turn
    simGlow[c] = 1;
    simClock = 0;
    if (simSeq[simAt] != c) { simMiss = simSeq[simAt]; simState = 3; simClock = 0; return; }
    if (++simAt >= simLen) {
      if (simLen >= SIM_WIN) { simState = 4; simClock = 0; return; }
      simState = 2; simClock = 0;
    }
  }
  void stepSimon(float dt) {
    for (float& g : simGlow) { g -= dt * 3.0f; if (g < 0) g = 0; }
    simClock += dt;
    switch (simState) {
      case 0: {                                    // showing: each step is a glow, then a dark gap
        float on = simOn(), step = on + simGap();
        if (simClock < 0) return;
        int k = (int)(simClock / step);
        if (k >= simLen) { simState = 1; simAt = 0; simClock = 0; return; }
        for (int c = 0; c < 4; c++) simGlow[c] = 0;   // sharp: the same colour twice is two glows, with dark between
        if (simClock - k * step < on) simGlow[simSeq[k]] = 1;
        return;
      }
      case 1: if (simClock > 5.0f) { simMiss = simSeq[simAt]; simState = 3; simClock = 0; } return;   // too slow
      case 2: if (simClock > 0.9f) simonGrow(); return;
      case 3: if (simClock > 2.5f) simonNew(); return;
      case 4: if (simClock > 4.0f) simonNew(); return;
    }
  }

  // ---------- Rhythm ----------
  // Notes in the four Simon colours slide from the far end down to a zone at LED 0. Press the key of a note's
  // colour as it reaches the zone (within RHY_WIN seconds either way): it's gone and the zone glows its colour.
  // A wrong key, or a note that slides past, costs one of five lives (dots at the far end). 64 notes in four
  // rounds of 16: two colours, then three, then four, closer together and faster each round. Notes are never
  // closer than RHY_MIN_GAP, so the zone glows under 3 times a second. With the BTL Music app following a
  // steady beat, notes are timed to land on its beats; without it, the game keeps its own beat.
  int rhyLifeRoom() const { return len >= 30 ? 2 * RHY_LIVES + 2 : 0; }            // the far end, for the lives
  float rhyZone() const { float z = len / 25.0f; return z < 2 ? 2 : z; }              // the zone: LEDs [0, rhyZone())
  float rhyHit() const { return rhyZone() * 0.5f; }                                    // where a note lands
  float rhyTop() const { float t = (float)(len - 1 - rhyLifeRoom()); return t < rhyHit() + 1 ? rhyHit() + 1 : t; }
  float rhyTravel(int round) const { return 2.4f - 0.2f * round; }                    // seconds from the far end to the zone
  int rhyRound(int note) const { int r = note / RHY_ROUND; return r > 3 ? 3 : r; }
  bool rhySynced() const { return musBeatOn && musAge < 1.5f && rhyClock - rhyBeatAt < 2.5f * musBeatSec; }
  void rhythmNew() {
    for (auto& q : rhyN) q = Note{0, 0, 0, 0, 0};
    rhyClock = 0; rhyGlow = 0; rhyEnd = 0; rhyWon = false;
    rhyMade = rhyDone = rhyHits = 0; rhyLives = RHY_LIVES; rhyLastCol = 0;
    rhyNext = rhyTravel(0) + 1.0f;                                                     // a moment before the first note lands
  }
  // When the note after the one landing at `prev` lands
  float rhythmAfter(float prev, int note) {
    int r = rhyRound(note);
    float beat = rhySynced() ? musBeatSec : 60.0f / (96 + 8 * r);
    if (beat < 0.25f) beat = 0.25f;
    float u = rand01(), beats;
    if (r == 0) beats = u < 0.2f ? 1 : 2;
    else if (r == 1) beats = u < 0.5f ? 1 : 2;
    else if (r == 2) beats = u < 0.25f ? 2 : 1;
    else beats = u < 0.3f ? 0.5f : 1;
    if (note % RHY_ROUND == 0) beats += 3;                                              // a breath between rounds
    float t = prev + beats * beat;
    if (rhySynced()) {                                                                  // on the music's beat (or half beat)
      float grid = beat * 0.5f >= RHY_MIN_GAP ? beat * 0.5f : beat;
      t = rhyBeatAt + floorf((t - rhyBeatAt) / grid + 0.5f) * grid;
      while (t < prev + RHY_MIN_GAP) t += grid;
    }
    if (t < prev + RHY_MIN_GAP) t = prev + RHY_MIN_GAP;
    return t;
  }
  void rhythmGlow(uint8_t col, uint8_t kind) { if (kind == 2 && rhyGlow > 0 && rhyGlowKind != 2) return; rhyGlow = 0.35f; rhyGlowCol = col; rhyGlowKind = kind; }
  void rhythmJudged(bool hit, Note& q) {
    rhyDone++;
    if (hit) { q.st = 2; q.fx = 0; rhyHits++; rhythmGlow(q.col, 0); }
    else { q.st = 3; q.fx = 0.4f; rhyLives--; rhythmGlow(q.col, 1); }
    if (rhyLives <= 0) { rhyEnd = 2.5f; rhyWon = false; }
    else if (rhyDone >= RHY_TOTAL) { rhyEnd = 4.0f; rhyWon = true; }
  }
  void rhythmKey(int c) {
    sinceInput = 0;
    if (rhyEnd > 0) return;
    Note* first = nullptr;
    for (auto& q : rhyN) if (q.st == 1 && (!first || q.t < first->t)) first = &q;
    if (first && fabsf(first->t - rhyClock) <= RHY_WIN) rhythmJudged(first->col == c, *first);
    else rhythmGlow((uint8_t)c, 2);                                                     // nothing there: a faint glow, no penalty
  }
  void stepRhythm(float dt) {
    musAge += dt; if (musAge > 1.5f) musBeatOn = false;
    if (rhyGlow > 0) rhyGlow -= dt;
    if (rhyEnd > 0) { rhyEnd -= dt; if (rhyEnd <= 0) rhythmNew(); return; }
    rhyClock += dt;
    for (auto& q : rhyN) { if (q.st == 2) q.st = 0; if (q.st == 3) { q.fx -= dt; if (q.fx <= 0) q.st = 0; } }   // (a hit note's slot is free again)
    while (rhyMade < RHY_TOTAL && rhyNext - rhyClock <= rhyTravel(rhyRound(rhyMade))) {   // send the next note on its way
      Note* q = nullptr; for (auto& k : rhyN) if (k.st == 0) { q = &k; break; }
      if (!q) break;
      int r = rhyRound(rhyMade), cols = r == 0 ? 2 : (r == 1 ? 3 : 4);
      int c = (int)(rand01() * cols); if (c >= cols) c = cols - 1;
      if (r == 0 && rhyMade > 0 && c == rhyLastCol && rand01() < 0.4f) c = (c + 1) % cols;   // the first round mixes the two up
      rhyLastCol = c;
      *q = Note{rhyNext, (rhyTop() - rhyHit()) / rhyTravel(r), 0, (uint8_t)c, 1};
      rhyMade++;
      if (rhyMade < RHY_TOTAL) rhyNext = rhythmAfter(rhyNext, rhyMade);
    }
    for (auto& q : rhyN) if (q.st == 1 && rhyClock - q.t > RHY_WIN) { rhythmJudged(false, q); if (rhyEnd > 0) return; }   // slid past
  }

  // ---------- Breakout ----------
  // The paddle lives in the bottom part of the strip, where the dial puts it, and stays there. The ball goes back
  // up only if the paddle is moving up into it as they meet (turned up in the last 0.3 s): wind down, swing up.
  // The harder the swing, the faster the ball goes. A still paddle lets the ball through, and a ball that reaches
  // LED 0 is lost. Up at the far end the ball knocks out the lowest brick and comes back. Clear a wall and the
  // next has more bricks and a faster ball; five walls wins, three lost balls ends it.
  float brkZone() const { float z = len * 0.3f; if (z < 3) z = 3; return z > len - 1 ? (len > 1 ? len - 1.0f : 0.0f) : z; }   // how high the paddle can go (its bottom)
  float brkPad() const { float l = len / 40.0f; return l < 2 ? 2 : (l > 6 ? 6 : l); }   // its length
  float brkArea() const { return len * 0.3f; }                                     // the bricks: the top 30%
  float brkBase() const { return len - brkArea(); }
  float brkW() const { return brkN > 0 ? brkArea() / brkN : 1; }                  // LEDs per brick (one of them a dark gap)
  float brkSpeed() const { return len / 1.7f * powf(1.12f, (float)brkWall); }
  void breakoutNew() { brkWall = 0; brkBalls = BRK_BALLS; brkEnd = 0; brkWon = false; brkLost = brkPop = brkClear = 0; breakoutWall(); place(0); breakoutServe(); }
  void breakoutWall() {
    brkN = 5 + 2 * brkWall; if (brkN > BRK_MAX) brkN = BRK_MAX;
    int fit = (int)(brkArea() / 2); if (fit < 1) fit = 1; if (brkN > fit) brkN = fit;   // each brick needs 2 LEDs
    brkMask = (uint16_t)((1u << brkN) - 1);
  }
  void breakoutServe() { brkServe = true; brkThrough = false; brkV = 0; brkX = brkPrevX = pos + brkPad(); }
  void breakoutTurn(int clicks) {
    if (brkEnd > 0) return;
    target += clicks * stride();
    if (target < 0) target = 0;
    if (target > brkZone()) target = brkZone();
    if (clicks > 0) { brkUpClicks = brkSinceUp < 0.3f ? brkUpClicks + clicks : clicks; brkSinceUp = 0; }
    if (clicks > 0 && brkServe && brkClear <= 0) { brkServe = false; brkV = brkSpeed(); }   // a flick up serves
  }
  int brkLowest() const { for (int k = 0; k < brkN; k++) if (brkMask & (1u << k)) return k; return -1; }
  void stepBreakout(float dt) {
    brkSinceUp += dt;
    if (brkPop > 0) brkPop -= dt;
    if (brkLost > 0) brkLost -= dt;
    if (brkEnd > 0) { brkEnd -= dt; if (brkEnd <= 0) breakoutNew(); return; }
    float k = dt * 22.0f; if (k > 1) k = 1;                                           // the paddle follows the dial, snappy
    float oldTop = pos + brkPad();
    pos += (target - pos) * k; if (fabsf(target - pos) < 0.02f) pos = target;
    float top = pos + brkPad();
    if (brkClear > 0) { brkClear -= dt; if (brkClear <= 0) breakoutServe(); else { brkX = brkPrevX = top; return; } }
    if (brkServe) { brkX = brkPrevX = top; return; }
    brkPrevX = brkX;
    brkX += brkV * dt;
    if (brkV > 0) {                                                                    // going up: the lowest brick, or the far end
      int b = brkLowest();
      float wall = b < 0 ? (float)(len - 1) : brkBase() + b * brkW();
      if (brkX >= wall) {
        brkX = 2 * wall - brkX; brkV = -brkV;
        if (b >= 0) {
          brkMask &= (uint16_t)~(1u << b); brkPopI = b; brkPop = 0.35f;
          if (!brkMask) {                                                              // the wall is down
            if (++brkWall >= BRK_WALLS) { brkEnd = 4.0f; brkWon = true; return; }
            breakoutWall(); brkClear = 1.2f; brkX = brkPrevX = top; brkV = 0; return;
          }
        }
      }
    } else if (!brkThrough && brkPrevX >= oldTop - 0.01f && brkX <= top) {           // coming down and meeting the paddle
      if (brkSinceUp < 0.3f) {                                                         // it's swinging up: a hit
        int c = brkUpClicks > 6 ? 6 : brkUpClicks;
        brkV = brkSpeed() * (0.85f + 0.1f * c);
        brkX = top + (top - brkX);
      } else brkThrough = true;                                                        // still: the ball goes through
    }
    if (brkX <= 0) {                                                                   // lost
      brkLost = 0.6f;
      if (--brkBalls <= 0) { brkEnd = 2.0f; brkWon = false; return; }
      breakoutServe();
    }
  }

  // ---------- Invaders ----------
  // Your cannon is LEDs 0-1. Enemies come in one at a time from the far end (under the lives) and creep down.
  // A key fires a shot up the strip (at most 3 a second); it stops at the first enemy it meets. Red ones take
  // one hit, orange ones move twice as fast, pink ones take two (they turn red after the first). One that reaches
  // the cannon costs a life. Each wave has more of them, faster; five waves wins.
  int invLifeRoom() const { return len >= 30 ? 2 * INV_LIVES + 2 : 0; }
  float invTop() const { float t = (float)(len - 1 - invLifeRoom()); return t < 4 ? 4 : t; }
  float invGun() const { return 2.0f; }                                              // the cannon: LEDs [0, 2)
  float invSpeed() const { return (invTop() - invGun()) / (10.0f - 1.2f * invWave); }   // a plain one crosses in 10 s, less each wave
  void invadersNew() {
    for (auto& f : invF) f = Foe{0, 0, 0, 0, false};
    for (int i = 0; i < INV_SHOTS; i++) { invShot[i] = 0; invShotOn[i] = false; }
    for (int i = 0; i < INV_POPS; i++) invPopT[i] = 0;
    invWave = 0; invLives = INV_LIVES; invEnd = 0; invWon = false; invHurt = 0; invCool = 0;
    invadersWave();
  }
  void invadersWave() { invLeft = 6 + 3 * invWave; invSpawn = 1.2f; invPause = 0; }
  void invadersDial() { if (invDialQuiet > 0.25f) invadersFire(); invDialQuiet = 0; }
  void invadersFire() {
    sinceInput = 0;
    if (invEnd > 0 || invCool > 0) return;
    for (int i = 0; i < INV_SHOTS; i++) if (!invShotOn[i]) { invShotOn[i] = true; invShot[i] = invGun(); invCool = 0.3f; return; }
  }
  void invadersPop(float x, uint8_t k) {
    int best = 0; for (int i = 1; i < INV_POPS; i++) if (invPopT[i] < invPopT[best]) best = i;
    invPopX[best] = x; invPopT[best] = 0.35f; invPopK[best] = k;
  }
  void stepInvaders(float dt) {
    invDialQuiet += dt;
    if (invCool > 0) invCool -= dt;
    if (invHurt > 0) invHurt -= dt;
    for (int i = 0; i < INV_POPS; i++) if (invPopT[i] > 0) invPopT[i] -= dt;
    if (invEnd > 0) { invEnd -= dt; if (invEnd <= 0) invadersNew(); return; }
    if (invPause > 0) { invPause -= dt; if (invPause <= 0) invadersWave(); return; }   // between waves
    if (invLeft > 0 && (invSpawn -= dt) <= 0) {                                         // the next one comes in
      for (auto& f : invF) if (!f.live) {
        float u = rand01();
        uint8_t k = 0;
        if (invWave >= 1 && u < 0.1f + 0.08f * invWave) k = 1;
        else if (invWave >= 2 && u > 0.92f - 0.08f * invWave) k = 2;
        f = Foe{invTop(), -invSpeed() * (k == 1 ? 2.0f : (k == 2 ? 0.8f : 1.0f)), (uint8_t)(k == 2 ? 2 : 1), k, true};
        invLeft--;
        break;
      }
      float gap = 1.7f - 0.22f * invWave; if (gap < 0.5f) gap = 0.5f;
      invSpawn = gap * (0.7f + 0.6f * rand01());
    }
    float shotV = len / 1.0f;                                                         // a shot crosses the strip in a second
    for (int i = 0; i < INV_SHOTS; i++) {
      if (!invShotOn[i]) continue;
      float from = invShot[i];
      invShot[i] += shotV * dt;
      Foe* hit = nullptr;                                                               // the first one it passed or reached
      for (auto& f : invF) if (f.live && f.x <= invShot[i] && f.x >= from - 1.0f && (!hit || f.x < hit->x)) hit = &f;
      if (hit) {
        invShotOn[i] = false;
        if (--hit->hp == 0) { hit->live = false; invadersPop(hit->x, hit->kind); }
        else { hit->kind = 0; invadersPop(hit->x, 3); }                                  // armour gone: it's a red one now
      } else if (invShot[i] > invTop() + 1) invShotOn[i] = false;
    }
    bool any = false;
    for (auto& f : invF) {
      if (!f.live) continue;
      f.x += f.v * dt;
      if (f.x <= invGun()) {                                                             // it got to the cannon
        f.live = false; invHurt = 0.6f; invadersPop(invGun(), 4);
        if (--invLives <= 0) { invEnd = 2.5f; invWon = false; return; }
      } else any = true;
    }
    if (!any && invLeft == 0) {                                                          // the wave is beaten
      if (++invWave >= INV_WAVES) { invEnd = 4.0f; invWon = true; return; }
      invPause = 1.5f;
    }
  }

  // ---------- Missile command ----------
  // The base is in the middle: 2 x lives + 1 LEDs, so it shrinks with each hit. Missiles come in from both ends,
  // one at a time, and fly at it. Each side has an aim: turn its dial to move it, stop, and a shot flies out from
  // the base to the aim and bursts there (or press Key 1 / Key 2). A burst grows, holds and fades in under a
  // second; any missile inside it is gone. Each side fires at most every 0.6 s. Until the second dial is turned,
  // the toy dial's aim covers the whole strip. Five waves, each bigger and faster.
  float mcMid() const { return (len - 1) * 0.5f; }
  float mcBase() const { return mcLives + 0.5f; }                                    // half the base's width
  float mcR() const { float r = len / 25.0f; return r < 1.5f ? 1.5f : (r > 10 ? 10 : r); }   // a burst's biggest radius
  void missileNew() {
    for (auto& m : mcM) m = Shell{0, 0, false};
    for (auto& q : mcS) q = McShot{0, 0, 0, 0};
    for (int i = 0; i < INV_POPS; i++) invPopT[i] = 0;
    mcWave = 0; mcLives = MC_LIVES; mcEnd = 0; mcWon = false; mcHurt = 0;   // (a second player who joined stays in)
    float c = mcMid();
    for (int s2 = 0; s2 < 2; s2++) { mcAim[s2] = mcAimTo[s2] = s2 ? c + (len - 1 - c) * 0.5f : c * 0.5f; mcRest[s2] = 9; mcCool[s2] = 0; mcArmed[s2] = false; }
    missileWave();
  }
  void missileWave() { mcLeft = 6 + 3 * mcWave; mcSpawn = 1.5f; mcPause = 0; }
  void missileTurn(int side, int clicks) {
    if (side == 1 && !two) { two = true; mcArmed[1] = false; if (mcAimTo[0] > mcMid()) mcAimTo[0] = mcMid() - mcBase() - 1; }   // the right side gets its own dial
    if (mcEnd > 0) return;
    float c = mcMid(), lo, hi;
    if (!two) { lo = 0; hi = (float)(len - 1); }
    else if (side == 0) { lo = 0; hi = c - mcBase() - 1; }
    else { lo = c + mcBase() + 1; hi = (float)(len - 1); }
    if (hi < lo) hi = lo;
    mcAimTo[side] += (side ? -clicks : clicks) * stride();                              // up = in toward the base, from either end
    if (mcAimTo[side] < lo) mcAimTo[side] = lo;
    if (mcAimTo[side] > hi) mcAimTo[side] = hi;
    mcRest[side] = 0; mcArmed[side] = true;
  }
  void missileFire(int side) {
    if (mcEnd > 0 || mcCool[side] > 0) return;
    for (auto& q : mcS) if (q.st == 0) {
      float c = mcMid(), to = mcAim[side];
      q = McShot{to < c ? c - mcBase() : c + mcBase(), to, 0, 1};
      mcCool[side] = 0.6f; mcArmed[side] = false;
      return;
    }
  }
  float mcRadius(const McShot& q) const {                                              // grows 0.25 s, holds 0.25 s, shrinks 0.4 s
    if (q.st != 2) return 0;
    float R = mcR();
    if (q.t < 0.25f) return R * q.t / 0.25f;
    if (q.t < 0.5f) return R;
    return q.t < 0.9f ? R * (0.9f - q.t) / 0.4f : 0;
  }
  void stepMissile(float dt) {
    for (int s2 = 0; s2 < 2; s2++) {
      if (mcCool[s2] > 0) mcCool[s2] -= dt;
      mcRest[s2] += dt;
      float k = dt * 20.0f; if (k > 1) k = 1;
      mcAim[s2] += (mcAimTo[s2] - mcAim[s2]) * k;
    }
    if (mcHurt > 0) mcHurt -= dt;
    for (int i = 0; i < INV_POPS; i++) if (invPopT[i] > 0) invPopT[i] -= dt;
    if (mcEnd > 0) { mcEnd -= dt; if (mcEnd <= 0) missileNew(); return; }
    for (int s2 = 0; s2 < (two ? 2 : 1); s2++)                                           // a dial that's come to rest fires
      if (mcArmed[s2] && mcRest[s2] > 0.3f && mcCool[s2] <= 0) missileFire(s2);
    float c = mcMid();
    for (auto& q : mcS) {
      if (q.st == 1) {
        float sp = len / 1.2f * dt, d = q.to - q.x;
        if (fabsf(d) <= sp) { q.x = q.to; q.st = 2; q.t = 0; } else q.x += d > 0 ? sp : -sp;
      } else if (q.st == 2) { q.t += dt; if (q.t >= 0.9f) q.st = 0; }
    }
    for (auto& m : mcM) {
      if (!m.live) continue;
      m.x += m.v * dt;
      for (auto& q : mcS) if (q.st == 2 && fabsf(m.x - q.x) <= mcRadius(q) + 0.5f) { m.live = false; invadersPop(m.x, 0); break; }
      if (m.live && fabsf(m.x - c) <= mcBase()) {                                          // it hit the base
        m.live = false; mcHurt = 0.6f; invadersPop(m.x, 4);
        if (--mcLives <= 0) { mcEnd = 2.5f; mcWon = false; return; }
      }
    }
    if (mcPause > 0) { mcPause -= dt; if (mcPause <= 0) missileWave(); return; }
    if (mcLeft > 0 && (mcSpawn -= dt) <= 0) {
      for (auto& m : mcM) if (!m.live) {
        bool fromTop = rand01() < 0.5f;
        float sp = c / (9.0f - 1.0f * mcWave) * (mcWave >= 3 && rand01() < 0.25f ? 1.4f : 1.0f);   // half the strip in 9 s, less each wave; some fast
        m = Shell{fromTop ? (float)(len - 1) : 0.0f, fromTop ? -sp : sp, true};
        mcLeft--;
        break;
      }
      float gap = 2.0f - 0.25f * mcWave; if (gap < 0.8f) gap = 0.8f;
      mcSpawn = gap * (0.7f + 0.6f * rand01());
    }
    bool any = false; for (auto& m : mcM) any = any || m.live;
    if (!any && mcLeft == 0) {
      if (++mcWave >= MC_WAVES) { mcEnd = 4.0f; mcWon = true; return; }
      mcPause = 1.5f;
    }
  }

  // ---------- Jump ----------
  // You're a warm white dot near LED 0. Barrels roll in from the far end (under the lives). Jump and you're up for
  // JMP_AIR seconds, glowing brighter the higher you are; a barrel that reaches you while you're on the ground
  // bumps you (a life) and breaks. Barrels are short enough to clear with time to spare, and far enough apart to
  // land and jump again. Each one cleared makes the next a little faster; 40 wins.
  int jmpLifeRoom() const { return len >= 30 ? 2 * JMP_LIVES + 2 : 0; }
  float jmpTop() const { float t = (float)(len - 1 - jmpLifeRoom()); return t < 3 ? 3 : t; }
  float jmpAt() const { float a = len * 0.12f; return a < 1 ? 1 : a; }               // where you are
  bool jmpAir() const { return jmpUp >= 0 && jmpUp < JMP_AIR; }
  void jumpNew() {
    for (auto& b : jmpB) b = Barrel{0, 0, 0, false, false};
    jmpUp = -1; jmpCross = 3.2f; jmpSpawn = 1.0f; jmpHurt = 0; jmpEnd = 0; jmpLives = JMP_LIVES; jmpCleared = 0; jmpWon = false;
  }
  void jumpDial() { if (jmpDialQuiet > 0.25f) jumpUp(); jmpDialQuiet = 0; }
  void jumpUp() { sinceInput = 0; if (jmpEnd <= 0 && !jmpAir()) jmpUp = 0; }
  void stepJump(float dt) {
    jmpDialQuiet += dt;
    if (jmpHurt > 0) jmpHurt -= dt;
    if (jmpUp >= 0) { jmpUp += dt; if (jmpUp >= JMP_AIR) jmpUp = -1; }
    if (jmpEnd > 0) { jmpEnd -= dt; if (jmpEnd <= 0) jumpNew(); return; }
    float at = jmpAt(), top = jmpTop();
    if ((jmpSpawn -= dt) <= 0) {                                                       // the next barrel
      for (auto& b : jmpB) if (!b.live) {
        float v = (top - at) / jmpCross;
        float most = v * 0.3f - 1; if (most > len / 40.0f) most = len / 40.0f; if (most < 0.5f) most = 0.5f;   // short enough to clear: past you in 0.3 s
        b = Barrel{top, 0.5f + rand01() * (most - 0.5f), v, true, false};
        if (b.w > 1) b.w = floorf(b.w + 0.5f);
        break;
      }
      float most = 2.4f - 0.03f * jmpCleared; if (most < 1.3f) most = 1.3f;
      jmpSpawn = JMP_AIR + 0.35f + rand01() * (most - JMP_AIR - 0.35f);                // room to land and jump again
    }
    for (auto& b : jmpB) {
      if (!b.live) continue;
      b.x -= b.v * dt;
      if (b.x + b.w < 0) { b.live = false; continue; }
      bool on = b.x < at + 1 && b.x + b.w > at;
      if (on && !jmpAir() && !b.cleared) {                                             // bumped
        b.live = false; jmpHurt = 0.8f;
        if (--jmpLives <= 0) { jmpEnd = 2.5f; jmpWon = false; return; }
        continue;
      }
      if (!b.cleared && b.x + b.w <= at) {                                             // it's gone under you
        b.cleared = true;
        jmpCross *= 0.98f;
        if (++jmpCleared >= JMP_WIN) { jmpEnd = 4.0f; jmpWon = true; return; }
      }
    }
  }

  // ---------- Tug of war ----------
  // Spin a dial, either way: every step pulls. Each side's pull is its steps in about the last 0.4 s; the knot moves
  // toward the side pulling less, faster the bigger the difference. Push it to the other side's end (the last 8%)
  // and that round is yours. A round starts after a short breath with the knot in the middle. Until the second
  // dial is turned, the computer pulls red: steady with a little wobble, stronger each round blue wins.
  static constexpr float TUG_KEEP = 0.4f;
  float tugGoal() const { float g = len * 0.08f; return g < 1 ? 1 : g; }
  float tugRate(int s2) const { return tugPull[s2] / TUG_KEEP; }                     // steps per second
  float tugCpu() const { return 22.0f + 10.0f * tugScore[0]; }
  void tugNew() { tugScore[0] = tugScore[1] = 0; tugEnd = 0; tugRound(); }
  void tugRound() { tugM = center(); tugPull[0] = tugPull[1] = 0; tugReady = 1.5f; tugRoundEnd = 0; }
  void tugSpin(int s2, int clicks) {
    if (tugReady > 0 || tugRoundEnd > 0 || tugEnd > 0) return;                        // only while a round is on
    tugPull[s2] += (float)(clicks < 0 ? -clicks : clicks);
  }
  void stepTug(float dt) {
    tugClock += dt;
    float keep = expf(-dt / TUG_KEEP);
    tugPull[0] *= keep; tugPull[1] *= keep;
    if (tugEnd > 0) { tugEnd -= dt; if (tugEnd <= 0) tugNew(); return; }
    if (tugRoundEnd > 0) { tugRoundEnd -= dt; if (tugRoundEnd <= 0) tugRound(); return; }
    if (tugReady > 0) { tugReady -= dt; return; }
    if (!two) tugPull[1] += tugCpu() * (0.85f + 0.3f * sinf(tugClock * 1.3f)) * dt;   // the computer's pull, spread smoothly
    float v = (tugRate(0) - tugRate(1)) * len / 320.0f, most = len / 3.0f;
    if (v > most) v = most;
    if (v < -most) v = -most;
    tugM += v * dt;
    float g = tugGoal();
    int who = tugM >= len - 1 - g ? 0 : (tugM <= g ? 1 : -1);
    if (who >= 0) {
      tugWho = who;
      if (++tugScore[who] >= TUG_WIN) tugEnd = 4.0f; else tugRoundEnd = 1.8f;
    }
  }

  // ---------- Lander ----------
  // You fall; a thrust sets you rising (8% of the strip, at the top of the rise). The ground (LED 0) is
  // a crash; the top just stops you. A gate passes every couple of seconds: in the last 1.5 s before it does, the
  // strip outside its gap glows red, brighter as it comes. Be inside the gap as it passes. Each gate's gap is near
  // the last one's, and gaps get narrower and gates closer as you go. 30 gates wins; three crashes ends it.
  float lanG() const { return len * 1.2f; }                                           // gravity, LEDs/s^2
  float lanKick() const { return sqrtf(2.0f * lanG() * len * 0.08f); }               // a thrust: rises 8% of the strip
  float lanPeriod() const { float p = 2.4f - 0.03f * lanScore; return p < 1.5f ? 1.5f : p; }
  float lanLead() const { float p = lanPeriod(); return p < 1.5f ? p : 1.5f; }
  void landerNew() { lanScore = 0; lanLives = LAN_LIVES; lanEnd = 0; lanWon = false; lanPass = 0; lanGc = center(); landerGate(); landerReset(); }
  void landerReset() { lanY = center(); lanV = 0; lanWait = true; lanGate = lanPeriod(); lanFlame = 0; }
  void landerGate() {
    float hw = len * (0.12f - 0.0015f * lanScore); if (hw < len * 0.075f) hw = len * 0.075f; if (hw < 1.5f) hw = 1.5f;
    float lo = hw + 1, hi = len - 2 - hw;
    float c = lanGc + (rand01() * 2 - 1) * len * 0.3f;                                 // not too far from the last gap
    if (hi < lo) c = center(); else { if (c < lo) c = lo; if (c > hi) c = hi; }
    lanGc = c; lanGw = hw; lanGate = lanPeriod();
  }
  void landerDial() { if (lanDialQuiet > 0.12f) landerThrust(); lanDialQuiet = 0; }
  void landerThrust() {
    sinceInput = 0;
    if (lanEnd > 0) return;
    lanWait = false; lanV = lanKick(); lanFlame = 0.25f;
  }
  void landerCrash() {
    lanHurt = 1.0f;
    if (--lanLives <= 0) { lanEnd = 2.5f; lanWon = false; return; }
    landerReset();
  }
  void stepLander(float dt) {
    lanDialQuiet += dt;
    if (lanHurt > 0) lanHurt -= dt;
    if (lanFlame > 0) lanFlame -= dt;
    if (lanPass > 0) lanPass -= dt;
    if (lanEnd > 0) { lanEnd -= dt; if (lanEnd <= 0) landerNew(); return; }
    if (lanWait) { lanY = center() + sinf(hueDrift * 0.5f) * 0.3f; return; }           // hovering until the first thrust
    lanV -= lanG() * dt;
    lanY += lanV * dt;
    if (lanY >= len - 1) { lanY = (float)(len - 1); if (lanV > 0) lanV = 0; }
    if (lanY <= 0) { landerCrash(); return; }
    if ((lanGate -= dt) <= 0) {                                                        // the gate passes
      bool in = fabsf(lanY - lanGc) <= lanGw;
      lanPassC = lanGc; lanPassW = lanGw; lanPass = 0.35f;
      if (!in) { landerCrash(); return; }
      if (++lanScore >= LAN_WIN) { lanEnd = 4.0f; lanWon = true; return; }
      landerGate();
    }
  }

  // ---------- Kaboom ----------
  // The strip is the ground seen from above. A bomber (a faint dot) runs back and forth along it, turning at random,
  // and drops a thing every so often where it is. A falling thing is drawn where it will land: faint and blurred
  // while it's high, brighter and sharper as it comes down. When it lands, your bucket (the dial) must be under it.
  // Every 10 caught, the bomber is faster, drops more often, things fall quicker and the bucket is a little
  // narrower. 50 caught wins; three on the ground ends it.
  int kbLifeRoom() const { return len >= 30 ? 2 * KB_LIVES + 2 : 0; }
  float kbHi() const { float h = (float)(len - 1 - kbLifeRoom()); return h < 1 ? 1 : h; }   // things land in [0, kbHi]
  int kbLevel() const { int l = kbCaught / KB_PER_LEVEL; return l >= KB_LEVELS ? KB_LEVELS - 1 : l; }
  float kbW() const { float w = len / 18.0f * (1.0f - 0.08f * kbLevel()); return w < 3 ? 3 : w; }   // the bucket's width
  float kbFall() const { return 1.7f - 0.17f * kbLevel(); }                           // seconds a thing takes to fall
  void kaboomNew() {
    for (auto& d : kbD) d = Drop{0, 0, 0, 0, false};
    kbCaught = 0; kbLives = KB_LIVES; kbEnd = 0; kbWon = false; kbCatch = kbBoom = 0;
    kbBx = kbHi() * 0.5f; kbBv = len * 0.22f; kbNext = 1.0f;
    place(len > 1 ? kbHi() * 0.5f : 0.0f);
  }
  void kaboomMove(float d) {
    if (kbEnd > 0) return;
    float h = kbW() * 0.5f;
    target += d;
    if (target < h - 0.5f) target = h - 0.5f;
    if (target > kbHi() - h + 0.5f) target = kbHi() - h + 0.5f;
    if (target > len - 1) target = (float)(len - 1);                                    // (a strip too short for the bucket)
    if (target < 0) target = 0;
  }
  void stepKaboom(float dt) {
    if (kbCatch > 0) kbCatch -= dt;
    if (kbBoom > 0) kbBoom -= dt;
    float k = dt * 25.0f; if (k > 1) k = 1;
    pos += (target - pos) * k; if (fabsf(target - pos) < 0.02f) pos = target;
    if (kbEnd > 0) { kbEnd -= dt; if (kbEnd <= 0) kaboomNew(); return; }
    float hi = kbHi(), lv = (float)kbLevel();
    float sp = len * 0.22f * (1.0f + 0.18f * lv);                                       // the bomber
    if (rand01() < dt * 0.7f) kbBv = -kbBv;                                             // turns at random
    kbBv = kbBv < 0 ? -sp : sp;
    kbBx += kbBv * dt;
    if (kbBx < 0) { kbBx = -kbBx; kbBv = sp; }
    if (kbBx > hi) { kbBx = 2 * hi - kbBx; kbBv = -sp; }
    if (kbBx < 0) kbBx = 0;
    if (kbBx > hi) kbBx = hi;
    if ((kbNext -= dt) <= 0) {
      for (auto& d : kbD) if (!d.live) { d = Drop{kbBx, 0, kbFall(), (uint8_t)(rand01() * 255), true}; break; }
      float gap = 1.3f - 0.15f * lv; if (gap < 0.55f) gap = 0.55f;
      kbNext = gap * (0.8f + 0.4f * rand01());
    }
    for (auto& d : kbD) {
      if (!d.live) continue;
      d.age += dt;
      if (d.age < d.fall) continue;
      d.live = false;                                                                    // it lands
      if (fabsf(d.x - pos) <= kbW() * 0.5f + 0.5f) {
        kbCatch = 0.3f; kbCatchHue = d.hue;
        if (++kbCaught >= KB_PER_LEVEL * KB_LEVELS) { kbEnd = 4.0f; kbWon = true; return; }
      } else {
        kbBoom = 0.5f; kbBoomX = d.x;
        if (--kbLives <= 0) { kbEnd = 2.5f; kbWon = false; return; }
      }
    }
  }

  // ---------- Egg catch ----------
  // For a strip hung straight up, LED 0 at the bottom. An egg (each one a colour) forms at the top, drips off and falls, faster and faster.
  // The dial moves a cup up and down (it can't reach the very top). Where they meet, what counts is how fast they come
  // together: the cup moving down with the egg catches it softly; a cup standing still under a fast egg, or moving up
  // into it, smashes it. Meet it high, where it's still slow. A caught egg stays in the cup; bring it down to the bottom
  // and it's home.
  // Every 5 home, eggs fall faster. 20 home wins; three smashed ends it.
  int egLow() const { return len >= 30 ? 2 * EG_LIVES : 0; }                          // the lives, under the floor
  float egW() const { float w = len / 30.0f; return w < 2 ? 2 : w; }                   // the cup's height
  float egE() const { float e = len / 100.0f; return e < 1 ? 1 : e; }                  // the egg's
  float egTopMax() const { float r = (len - 1) * 0.3f; if (r < 4) r = 4; float m = len - 1 - r; return m < 0 ? 0 : m; }   // room at the top to meet the egg
  float egTopMin() const { float m = egLow() + egW(); float x = egTopMax(); return m < x ? m : x; }
  int egLevel() const { int l = egScore / EG_PER_LEVEL; return l >= EG_LEVELS ? EG_LEVELS - 1 : l; }
  float egG() const { return len * 0.2f * (1.0f + 0.15f * egLevel()); }                // gravity, LEDs a second a second
  float egSafe() const { float v = len * 0.3f; return v < 3 ? 3 : v; }                                          // the hardest meeting an egg survives
  float egDripTime() const { return 1.2f; }
  float egCup() const { return egPv < egTv ? egPv : egTv; }                             // the cup's speed: as it moves, or as the dial turns
  float egHit() const { float h = egCup() - egV; return h < 0 ? 0 : h; }               // how fast they'd meet now
  // Eggs come in colours (never red, which is the "too fast" warning, nor the cup's blue); the last one is cream.
  static const int EG_NCOLS = 7;
  static RGB egColour(int k) {
    static const uint8_t hues[EG_NCOLS - 1] = {40, 64, 90, 115, 205, 222};   // yellow, lime, green, teal, violet, magenta
    if (k < 0 || k >= EG_NCOLS - 1) return RGB{255, 225, 170};
    RGB c = hsv(hues[k], 255);
    return RGB{(uint8_t)(c.r * 0.85f + 38), (uint8_t)(c.g * 0.85f + 38), (uint8_t)(c.b * 0.85f + 38)};   // a little white: egg-like, not neon
  }
  void eggNext(float wait) {
    egLive = egRide = false; egGap = wait; egDrip = 0; egRest = 0;
    uint8_t k = (uint8_t)(rand01() * (EG_NCOLS - 1)); if (k >= EG_NCOLS - 1) k = EG_NCOLS - 2;
    egCol = k >= egCol ? k + 1 : k;                                                   // a different colour from the last one
  }
  void eggNew() {
    egScore = 0; egLives = EG_LIVES; egEnd = 0; egWon = false; egSmash = egHome = 0; egPv = egTv = 0;
    place(egTopMax()); egLastT = target;
    eggNext(1.0f);
  }
  void eggMove(float d) {
    if (egEnd > 0) return;
    target += d;
    if (target < egTopMin()) target = egTopMin();
    if (target > egTopMax()) target = egTopMax();
  }
  void stepEgg(float dt) {
    if (egSmash > 0) egSmash -= dt;
    if (egHome > 0) egHome -= dt;
    float was = pos, k = dt * 25.0f; if (k > 1) k = 1;
    pos += (target - pos) * k; if (fabsf(target - pos) < 0.02f) pos = target;
    float pv = dt > 0 ? (pos - was) / dt : 0, a = dt / 0.05f; if (a > 1) a = 1;
    egPv += (pv - egPv) * a;                                                           // the cup's speed, smoothed a little
    float tv = dt > 0 ? (target - egLastT) / dt : 0, b = dt / 0.25f; if (b > 1) b = 1;
    egTv += (tv - egTv) * b; egLastT = target;                                         // how fast the dial is turning (clicks come in steps)
    if (egEnd > 0) { egEnd -= dt; if (egEnd <= 0) eggNew(); return; }
    if (!egLive) {
      if (egGap > 0) { egGap -= dt; return; }
      if ((egDrip += dt) >= egDripTime()) { egLive = true; egY = (float)(len - 1); egV = 0; }
      return;
    }
    if (egRide) {
      egY = pos; egV = pv;                                                             // it stays in the cup
      if (pos <= egTopMin() + 0.5f) {
        if ((egRest += dt) >= 0.3f) {                                                  // home
          egHome = 0.8f; egHomeCol = egCol;
          if (++egScore >= EG_PER_LEVEL * EG_LEVELS) { egEnd = 4.0f; egWon = true; egLive = false; return; }
          eggNext(0.6f);
        }
      } else egRest = 0;
      return;
    }
    egV -= egG() * dt;
    float ny = egY + egV * dt;
    if (ny > pos) { egY = ny; return; }
    if (egHit() > egSafe()) {                                                          // too fast together: smashed
      egSmash = 0.8f; egSmashY = pos; egSmashCol = egCol;
      if (--egLives <= 0) { egEnd = 2.5f; egWon = false; egLive = false; return; }
      eggNext(1.0f);
      return;
    }
    egRide = true; egY = pos; egV = pv; egRest = 0;                                    // caught
  }

  // ---------- Colour drop ----------
  int dropUnit() const { int u = len / 50; return u < 1 ? 1 : (u > 6 ? 6 : u); }          // LEDs per block: bars are 1-4 blocks
  int dropTop() const { int n = 0; for (int i = 0; i < dropN; i++) n += dropLen[i]; return n; }
  void dropNew() {
    dropFallLen = (uint8_t)((1 + (int)(rand01() * 4)) * dropUnit());
    if (dropFallLen > 4 * dropUnit()) dropFallLen = (uint8_t)(4 * dropUnit());
    dropFallCol = (uint8_t)(rand01() * DROP_COLOURS) % DROP_COLOURS;
    dropPos = (float)(len - dropFallLen); dropSpeed = len * 0.08f; dropFalling = true;
  }
  void stepDrop(float dt) {
    if (dropOver > 0) { dropOver -= dt; if (dropOver <= 0) { dropN = 0; dropScore = 0; dropNew(); } return; }
    if (dropPop > 0) {                                   // popping bars fade, then they're gone
      dropPop -= dt;
      if (dropPop <= 0) {
        dropPop = 0;
        dropN -= dropPopN; dropScore++;                  // (the popped bars are always the top of the stack)
        if (!dropMatch()) dropNew();                     // what's left on top may match too: it pops next
      }
      return;
    }
    if (!dropFalling) { dropNew(); return; }
    if (dropFast > 0) dropFast -= dt;
    dropSpeed += len * 0.25f * dt;                       // it speeds up as it falls, gently
    float sp = dropSpeed * (dropFast > 0 ? 4.0f : 1.0f);
    dropPos -= sp * dt;
    int top = dropTop();
    if (dropPos <= top) {                                // landed
      dropFalling = false;
      if (dropN >= DROP_MAX || top + dropFallLen > len * 0.92f) { dropOver = 1.5f; return; }   // no room: game over
      dropLen[dropN] = dropFallLen; dropCol[dropN] = dropFallCol; dropN++;
      flashGlow = 0.3f;
      if (!dropMatch()) dropNew();
    }
  }
  // The top bars of the stack: a run of 2 or more in the same colour pops
  bool dropMatch() {
    if (dropN < 2) return false;
    int k = dropN - 1, c = dropCol[k], n = 1;
    while (k - n >= 0 && dropCol[k - n] == c) n++;
    if (n < 2) return false;
    dropPopFrom = dropN - n; dropPopN = n; dropPopLeds = 0;
    for (int i = dropPopFrom; i < dropN; i++) dropPopLeds += dropLen[i];
    dropPop = 0.45f;
    return true;
  }

  // ---------- Pinball ----------
  // pos / pos2 are the two paddles (near and far end). A ball is a Part: phase = its colour,
  // life = seconds it stays "hot" (passes through other balls, mixing colours), kind = which paddle made it hot (1 near, 2 far).
  // The plunger: force a paddle back into its own corner (keep turning it into the end of the strip) to wind
  // it up. It stays wound until you turn the dial back the other way, and then it fires out. The ball that launch hits goes hot. If a hot ball gets all the way to the
  // other paddle while still hot, a new ball pops out there. Pack every ball into one block and it explodes.
  static const int PIN_MAX_BALLS = 10;
  static constexpr float PIN_WALL_SEC = 3.0f;      // a ball left touching a paddle this long buds off a new ball
  float pinPlungeMax() const { return len * 0.25f; }                              // a full wind-up
  float pinPlungeMin() const { float m = len * 0.04f; return m < 2 ? 2 : m; }     // less than this is just bumping the end
  // How far a launching paddle travels from its end at most: a plunger, not a paddle crossing the room. 15% of the
  // strip but never more than 50 LEDs (about two and a half feet on a 60-per-metre strip).
  float pinReachMax() const { float m = len * 0.15f; if (m > 50) m = 50; return m < 4 ? 4 : m; }
  float pinR() const { float r = len * 0.012f; return r < 1.5f ? 1.5f : r; }      // ball radius
  float pinPad() const { float w = len * 0.008f; return w < 1 ? 1 : w; }          // paddle half-width
  // A wound plunger stays wound for as long as the paddle is left in its corner. Turning the dial back out
  // fires it: the paddle shoots out, further the more it was wound, but never beyond pinReachMax() from its end. Too small a wind (just a bump against the
  // end) lets go without a launch.
  void pinFire(int i) {
    float hi = hiEnd();
    if (pinPlunge[i] >= pinPlungeMin()) {
      float reach = pinReachMax() * pinPlunge[i] / pinPlungeMax();   // a full wind = the full (short) reach
      if (i) { target2 = hi - reach; if (target2 < target + 2) target2 = target + 2; }
      else   { target = reach; if (target > target2 - 2) target = target2 - 2; }
      pinLaunch[i] = 0.45f;
    }
    pinPlunge[i] = 0;
  }
  void pinballServe() {
    int n0 = len < 40 ? 3 : 5;
    float lo = pos + pinPad() + pinR(), room = (pos2 - pinPad() - pinR()) - lo;
    for (int i = 0; i < n0; i++) {
      Part* q = fusionAdd(lo + room * (i + 0.5f) / n0, (rand01() - 0.5f) * len * 0.15f, i * 256.0f / n0 + rand01() * 25, 0);
      (void)q;
    }
  }
  void stepPinball(float dt) {
    float hi = hiEnd(), r = pinR(), pw = pinPad();
    flashGlow *= powf(0.12f, dt);
    // the explosion, once it's locked in: the block shakes, then white spreads from it to both ends, then dissolves
    if (pinLock > 0) {
      pinLock -= dt;
      if (pinLock <= 0) {
        pinLock = 0; pinCharge = 0;
        for (auto& q : parts) {
          if (!q.live) continue;
          for (int k2 = 0; k2 < 6; k2++)
            addSpark(q.pos, (rand01() - 0.5f) * len * 1.6f, 0.9f + rand01() * 0.5f, (uint8_t)(q.phase + (rand01() - 0.5f) * 40));
          q.live = false;
        }
        pinSeed = (uint32_t)(rand01() * 65535.0f) * 2654435761u + 1;
        pinGrow = 0.001f;
        pos = target = 0; pos2 = target2 = hi;               // paddles blown back to the ends
      }
      return;
    }
    if (pinGrow > 0) {
      pinGrow += dt / 0.35f;
      if (pinGrow >= 1) { pinGrow = 0; flashGlow = 1.4f; spawnAcc[0] = 2.0f; }   // the whole bar is white: now it dissolves
      return;
    }
    // the plungers: wound up and fired by input() (see pinFire); a launch lasts a moment, then the paddle goes home
    for (int i = 0; i < 2; i++) {
      if (pinLaunch[i] > 0) {
        pinLaunch[i] -= dt;
        if (pinLaunch[i] <= 0) { pinLaunch[i] = 0; if (i) target2 = hi; else target = 0; }   // and back to its corner
      }
    }
    // paddles follow the dials (a launching one moves much faster)
    float kA = dt * (pinLaunch[0] > 0 ? 28.0f : 10.0f), kB = dt * (pinLaunch[1] > 0 ? 28.0f : 10.0f);
    if (kA > 1) kA = 1;
    if (kB > 1) kB = 1;
    float oldA = pos, oldB = pos2;
    pos += (target - pos) * kA; pos2 += (target2 - pos2) * kB;
    float vA = (pos - oldA) / dt, vB = (pos2 - oldB) / dt;
    float left = pos + pw + r, right = pos2 - pw - r;       // where a ball's centre can be
    int count = 0;
    for (auto& q : parts) if (q.live) count++;
    for (auto& q : parts) {
      if (!q.live) continue;
      if (q.life > 0) { q.life -= dt; if (q.life <= 0) { q.life = 0; q.kind = 0; } }
      q.vel *= powf(0.80f, dt);                              // rolls to a stop if you leave it alone
      if (fabsf(q.vel) < 0.6f) q.vel = 0;
      float top = len * (q.life > 0 ? 0.9f : 0.6f);         // (strip lengths a second: 2.2 and 1.5 before 1.53.1, too frantic to follow)
      if (len < 100 && bot(0) && bot(1)) top = len * 0.45f;  // playing itself on a short strip: fast balls in so few LEDs would flicker
      if (q.vel > top) q.vel = top; if (q.vel < -top) q.vel = -top;
      q.pos += q.vel * dt;
      // left touching a paddle (decay counts the seconds): after PIN_WALL_SEC a new ball buds off it
      if (q.pos <= left + 0.6f || q.pos >= right - 0.6f) {
        if (count >= PIN_MAX_BALLS) q.decay = 0;             // the strip is full: no budding, so no pulsing either
        else q.decay += dt;
        if (q.decay >= PIN_WALL_SEC) {
          q.decay = 0;
          float out = q.pos <= left + 0.6f ? 1.0f : -1.0f;
          float at = q.pos + out * 2 * r; if (at < left) at = left; if (at > right) at = right;
          if (right > left && fusionAdd(at, out * len * 0.3f, rand01() * 256.0f, 0)) {
            count++;
            for (int k2 = 0; k2 < 5; k2++) addSpark(q.pos, out * rand01() * len * 0.5f, 0.4f + rand01() * 0.3f, (uint8_t)q.phase);
          }
        }
      } else if (q.decay > 0) {                              // knocked off the paddle: the wait runs back down slowly
        q.decay -= dt * 0.5f; if (q.decay < 0) q.decay = 0;  // rather than starting over, so a jostled ball still buds
      }
      // a paddle is a moving wall, and a slightly bouncy one: the ball leaves with the paddle's push added
      for (int side = 0; side < 2; side++) {
        bool hit = side ? q.pos > right : q.pos < left;
        if (!hit) continue;
        q.pos = side ? right : left;
        float vP = side ? vB : vA;
        bool closing = side ? q.vel > vP : q.vel < vP;
        if (!closing) continue;
        if (q.life > 0 && q.kind == (side ? 1 : 2)) {        // a hot ball made it right across: a new ball pops out here
          q.life = 0; q.kind = 0;
          if (count < PIN_MAX_BALLS) {
            float out = side ? -1.0f : 1.0f;
            float at = q.pos + out * 2 * r; if (at < left) at = left; if (at > right) at = right;
            if (right > left && fusionAdd(at, out * len * 0.35f, rand01() * 256.0f, 0)) count++;
            for (int k2 = 0; k2 < 5; k2++) addSpark(q.pos, out * rand01() * len * 0.5f, 0.4f + rand01() * 0.3f, (uint8_t)q.phase);
          }
        }
        q.vel = vP + (vP - q.vel) * 0.75f;
        if (pinLaunch[side] > 0 && fabsf(vP) > len * 0.5f) { q.life = 2.5f; q.kind = (uint8_t)(side + 1); }   // hit by a plunger launch: hot
      }
      if (q.pos < 0) q.pos = 0;                              // a strip too short to hold paddles and balls: at least stay on it
      if (q.pos > hi) q.pos = hi;
    }
    // balls bounce off each other, unless one of them is hot
    for (int i = 0; i < MAX_PARTS; i++) {
      Part& a = parts[i];
      if (!a.live) continue;
      for (int j = i + 1; j < MAX_PARTS; j++) {
        Part& b = parts[j];
        if (!b.live || a.life > 0 || b.life > 0) continue;
        float gap = b.pos - a.pos;
        if (fabsf(gap) >= 2 * r) continue;
        float s = gap >= 0 ? 1.0f : -1.0f;
        if ((a.vel - b.vel) * s > 0) { float t = a.vel; a.vel = b.vel; b.vel = t; }   // equal balls swap speeds
        float over = (2 * r - fabsf(gap)) * 0.5f * s;
        a.pos -= over; b.pos += over;
      }
    }
    for (auto& q : parts) if (q.live) { if (q.pos < 0) q.pos = 0; if (q.pos > hi) q.pos = hi; }   // (strips too short for all this)
    // Squeezed solid: the paddles have pushed every ball into one block, anywhere on the strip. Hold it
    // there a moment (the block glows whiter) and it explodes. That's the only white in this mode.
    bool packed = count > 0 && right - left < (count - 1) * 2 * r * 0.9f;
    if (packed) pinCharge += dt / 0.45f; else pinCharge -= dt * 3;
    if (pinCharge < 0) pinCharge = 0;
    if (pinCharge >= 1) {                                    // locked in: nothing can stop it now
      pinCharge = 1; pinLock = 0.7f; pinLo = pos; pinHi = pos2;
      target = pos; target2 = pos2;
      pinPlunge[0] = pinPlunge[1] = pinLaunch[0] = pinLaunch[1] = 0;
      for (auto& q : parts) if (q.live) { q.vel = 0; q.life = 0; q.kind = 0; q.decay = 0; }
    }
    if (count == 0) { spawnAcc[0] -= dt; if (spawnAcc[0] <= 0 && pos < len * 0.1f && pos2 > hi - len * 0.1f) pinballServe(); }
  }

  // ---------- Pac-Man ----------
  // It plays by itself, like the WLED effect it's modelled on: Pac-Man runs up the strip eating the dots, four
  // ghosts follow close behind in a tight row at his speed. A power dot turns them blue and everything reverses:
  // they run back to LED 0 with him behind them, all flashing white together once the first of them nears it.
  // Left alone he never catches them and they never catch him. The dial changes his speed while you keep
  // turning: one way up to 15% faster (enough to catch a ghost or two on the way back), the other way up to 60%
  // slower. Slow him down while they're chasing and they catch him: the game starts over.
  // When he eats a ghost everything stands still for a second; the ghost is then just a pair of eyes that
  // hurries back to LED 0, straight past the others. Back at LED 0 all four return in their colours; after the
  // last power dot (the far end) the dots come back too. The second dial lets someone hurry the ghosts.
  // Ghost states: 0 chasing, 1 blue, 2 off the strip, 3 eaten (eyes on their way back).
  float pmSpeed() const {                         // LEDs per second: the strip in about fourteen seconds, a touch faster each round
    float v = len * 0.07f * (1.0f + 0.05f * (pmLevel > 6 ? 5 : pmLevel - 1));
    return v > 2.0f ? v : 2.0f;
  }
  float pmGap() const { float g = len * 0.03f; return g < 3 ? 3 : g; }        // from him back to the first ghost
  float pmSpacing() const { float g = len * 0.02f; return g < 2 ? 2 : g; }    // from ghost to ghost: a tight row
  void pmLineUp() {                               // the four ghosts queue up below LED 0 and follow him in
    for (int i = 0; i < MAX_GHOSTS; i++) {
      Ghost& g = ghosts[i];
      g.used = true; g.top = false; g.state = 0; g.timer = 0; g.pos = -pmGap() - pmSpacing() * i;
    }
    pmBlue = pmFinal = false; pmPush = 0; pmDir = 1; pmPause = 0;
  }
  void pmNewLevel() {                             // every dot back, Pac-Man at LED 0
    for (int& d : pmDot) d = -1;
    if (len >= 2) pmDot[0] = len - 1;             // one power dot is always the very last LED
    int inner = len / 80; if (inner > MAX_PMDOTS - 1) inner = MAX_PMDOTS - 1;
    for (int i = 0; i < inner; i++) pmDot[i + 1] = (int)((len - 1) * (float)(i + 1) / (inner + 1));
    pmTop = 0; pmBoost = 0;
    place(0);
    pmLineUp();
  }
  void stepPacman(float dt) {
    pmClock += dt;
    if (pmWin > 0) {                              // back at the start after the last power dot: flash, then all the dots return
      pmWin -= dt;
      if (pmWin <= 0) { pmWin = 0; pmLevel++; pmNewLevel(); }
      return;
    }
    if (pmDead > 0) {                             // caught (only the second dial can do that): he fades, then it starts over
      pmDead -= dt;
      if (pmDead <= 0) { pmDead = 0; pmNewLevel(); }
      return;
    }
    flashGlow *= powf(0.02f, dt);
    if (pmPause > 0) { pmPause -= dt; if (pmPause < 0) pmPause = 0; return; }   // he's just eaten one: everything holds still
    float hi = hiEnd(), speed = pmSpeed();
    pmBoost *= powf(0.3f, dt);                    // the dial's push (or pull) fades over a couple of seconds unless you keep turning
    if (fabsf(pmBoost) < 0.005f) pmBoost = 0;
    float old = pos;
    pos += pmDir * speed * (1.0f + pmBoost) * dt;
    if (pos > hi) pos = hi;
    if (pos < 0) pos = 0;
    target = pos; vel = (pos - old) / dt;
    if (pos > pmTop) pmTop = pos;
    // a power dot he reached (or the far end itself on a strip too short to have one): the ghosts turn blue, all turn round
    int a = (int)(old + 0.5f), b = (int)(pos + 0.5f);
    if (a > b) { int t = a; a = b; b = t; }
    bool turn = false, last = false;
    for (int q = 0; q < MAX_PMDOTS; q++) {
      if (pmDot[q] < a || pmDot[q] > b) continue;
      pmDot[q] = -1; turn = true; if (q == 0) last = true;
    }
    if (pmDir > 0 && pos >= hi) { turn = true; last = true; }
    if (turn && pmDir > 0) {
      pmBlue = true; pmDir = -1; pmPush = 0; if (last) pmFinal = true;
      for (auto& g : ghosts) if (g.used && g.state == 0) g.state = 1;
    }
    // ghosts: all at his normal speed, so the row keeps its shape
    float lunge = 0;
    if (pmPush > 0) { lunge = speed * 2.0f * dt; if (lunge > pmPush) lunge = pmPush; pmPush -= lunge; }
    for (auto& g : ghosts) {
      if (!g.used || g.state == 2) continue;
      float gWas = g.pos;
      if (g.state == 1) {                         // blue: back toward LED 0 and off the end
        g.pos -= speed * dt;
        if (pos <= g.pos + 1.0f || old <= gWas + 1.0f) {                                            // he caught it:
          g.state = 3; flashGlow = 1; pmPause = 1.0f;                                               // everyone stops for a second, and it's just eyes now
          continue;
        }
        if (g.pos < -1.0f) g.state = 2;                                                             // it got away
      } else if (g.state == 3) {                  // eyes: back to LED 0 in a hurry, straight past the others
        g.pos -= speed * 2.5f * dt;
        if (g.pos < -1.0f) g.state = 2;
      } else {                                    // following him up the strip
        g.pos += speed * dt + lunge;
        if (g.pos >= pos - 1.0f && g.pos >= 0) { pmDead = 1.4f; pmDeadAt = pos; vel = 0; return; }
      }
    }
    if (pmDir < 0 && pos <= 0) {                  // he's back at the start
      if (pmFinal) { pmBlue = false; pmWin = 1.6f; }
      else pmLineUp();                            // the ghosts come back in their colours, all four, and follow him up again
    }
  }

  void stepToggle(float dt) {
    float old = pos;
    toggleWalk(pos, target, lastCell, retracing, dt, 0);
    vel = (pos - old) / dt;
    if (fadeSec > 0) {                           // the trail fades away by itself, oldest first
      fadeAcc += dt * 255.0f / fadeSec;
      int d = (int)fadeAcc; fadeAcc -= d;
      int n = len < MAX_HEAT ? len : MAX_HEAT;
      if (d > 0) for (int i = 0; i < n; i++) if (heat[i] > 0) {
        if (cellLife[i] <= d) { heat[i] = 0; cellLife[i] = 0; } else cellLife[i] -= d;
      }
    }
    if (two) {                                   // the eraser head: every LED it passes goes dark
      float k = dt * 18.0f; if (k > 1) k = 1;
      pos2 += (target2 - pos2) * k;
      if (fabsf(target2 - pos2) < 0.02f) pos2 = target2;
      int cell = (int)(pos2 + 0.5f), n = len < MAX_HEAT ? len : MAX_HEAT;
      for (;;) {
        if (lastCell2 >= 0 && lastCell2 < n) heat[lastCell2] = 0;
        if (lastCell2 == cell) break;
        lastCell2 += cell > lastCell2 ? 1 : -1;
      }
    }
  }

  void stepSwing(float dt) {
    const float k = 8.16f;                       // ~2.2 s per swing
    vel += -k * (pos - center()) * dt;
    vel *= powf(0.75f, dt);
    pos += vel * dt;
    clampPos();
  }
  void stepSpring(float dt) {
    // Moving where it's tied (the second dial): the knot glides to its new place and the band keeps its bounce,
    // pulled along behind it, swinging past when the knot stops. Only the toy dial stretches it by hand.
    sinceStretch += dt;
    float g = dt * 9; if (g > 1) g = 1;
    anchor += (anchorTo - anchor) * g;
    float rest = this->rest();
    if (sinceStretch < 0.25f) {                  // being stretched: follow the dial
      float tgt = rest + stretch, old = pos;
      float k = dt * 20; if (k > 1) k = 1;
      pos += (tgt - pos) * k;
      vel = (pos - old) / dt;
    } else {
      stretch = 0;                               // let go: snap back and wobble
      vel += -158.0f * (pos - rest) * dt;
      vel *= powf(0.15f, dt);
      pos += vel * dt;
      if (fabsf(vel) < 0.3f && fabsf(pos - rest) < 0.05f) { vel = 0; pos = rest; }
    }
    clampPos();
  }
  void stepBounce(float dt) {
    float hi = (float)(len - 1);
    vel -= len * 1.2f * gravMul * dt;
    pos += vel * dt;
    if (pos < 0) {
      pos = 0; prevPos = 0;
      vel = -vel * 0.72f;
      if (vel < len * 0.03f * gravMul) vel = 0;  // settled on the floor
    }
    if (pos > hi) { pos = hi; prevPos = hi; vel = -vel * 0.5f; }
  }
  void stepCampfire(float dt) {
    fuel -= dt * 0.04f; if (fuel < 0) fuel = 0;
    float H = fuel * len * 0.85f;
    int n = len < MAX_HEAT ? len : MAX_HEAT;
    float k = dt * 10; if (k > 1) k = 1;
    for (int i = 0; i < n; i++) {
      float prof = H > 0.5f ? 1.0f - i / H : 0;
      if (prof < 0) prof = 0;
      prof = powf(prof, 0.7f);
      float tgt = prof * (0.55f + 0.9f * rand01());
      heat[i] += (tgt - heat[i]) * k;
    }
    if (fuel > 0.1f && rand01() < dt * fuel * 8)  // crackle: embers fly up from the flame tip
      addSpark(H * (0.6f + 0.4f * rand01()), len * (0.05f + 0.15f * rand01()), 1.1f + rand01() * 0.6f, (uint8_t)(10 + rand01() * 20));
    stepSparks(dt, 0.0f, 0.4f);
  }
  void stepRain(float dt) {
    float hi = (float)(len - 1);
    wind *= powf(0.5f, dt);                      // wind dies down when you stop turning
    spawnAcc[0] += len * 0.12f * rate * dt;
    while (spawnAcc[0] >= 1) {
      spawnAcc[0] -= 1;
      Part* q = freePart(); if (!q) break;
      q->live = true; q->pos = rand01() * hi; q->vel = wind + (rand01() - 0.5f) * len * 0.02f;
      q->life = 1; q->decay = 0.7f + rand01() * 0.7f; q->hue = (uint8_t)(135 + rand01() * 30);
    }
    float k = dt * 3; if (k > 1) k = 1;
    for (auto& q : parts) {
      if (!q.live) continue;
      q.vel += (wind - q.vel) * k;
      q.pos += q.vel * dt;
      q.life -= q.decay * dt;
      if (q.life <= 0 || q.pos < 0 || q.pos > hi) q.live = false;
    }
  }
  void stepSwarm(float dt) {
    float hi = (float)(len - 1), keep = powf(0.3f, dt);
    for (int idx = 0; idx < MAX_PARTS; idx++) {
      Part& q = parts[idx];
      if (!q.live) continue;
      float goal = (two && (idx & 1)) ? target2 : target;
      float acc = (goal - q.pos) * 4.0f + (rand01() - 0.5f) * len * 2.2f;
      q.vel = (q.vel + acc * dt) * keep;
      q.pos += q.vel * dt;
      if (q.pos < 0) { q.pos = 0; q.vel = -q.vel; }
      if (q.pos > hi) { q.pos = hi; q.vel = -q.vel; }
      q.phase += dt * (2.0f + (q.hue & 3));
      if (!two && q.hue > 70) { int d = (int)(dt * 90) + 1, h = q.hue - d; q.hue = (uint8_t)(h < 52 + (idx * 7) % 18 ? 52 + (idx * 7) % 18 : h); }   // blue fades back to yellow
    }
    pos = target;
    if (two) {                                   // the two clouds on top of each other for 2 s: they're one again
      float a = 0, b = 0; int na = 0, nb = 0;
      for (int idx = 0; idx < MAX_PARTS; idx++) if (parts[idx].live) { if (idx & 1) { b += parts[idx].pos; nb++; } else { a += parts[idx].pos; na++; } }
      float near = len * 0.06f, k = dt / 0.5f; if (near < 3) near = 3; if (k > 1) k = 1;
      if (na && nb) { float g = a / na - b / nb; swarmGap = swarmGap > 90 ? g : swarmGap + (g - swarmGap) * k; }
      if (na && nb && fabsf(swarmGap) < near) swarmTogether += dt; else swarmTogether = 0;
      if (swarmTogether >= 2.0f) { two = false; swarmJoined = true; swarmTogether = 0; target2 = target; }
    }
  }
  void clash(uint8_t kind) {
    float c = center();
    float edge = c > 0 ? fabsf(front - c) / c : 0;   // 0 = clash in the middle, 1 = at an end
    if (edge > 1) edge = 1;
    int n = 1 + (int)(edge * edge * 14 + rand01() * edge * 4);
    for (int i = 0; i < n; i++) {
      float dir = rand01() < 0.5f ? -1.0f : 1.0f;
      float r = rand01();
      uint8_t hue = r < 0.4f ? (kind == 0 ? 150 : 8) : (r < 0.7f ? 200 : (kind == 0 ? 8 : 150));
      addSpark(front, dir * len * (0.02f + 0.25f * edge) * (0.3f + 0.7f * rand01()), 1.5f - edge * 0.7f, hue);
    }
    flashGlow += 0.25f + edge * 0.5f; if (flashGlow > 1.5f) flashGlow = 1.5f;
  }
  void stepRainVsFire(float dt) {
    float hi = (float)(len - 1);
    float k = dt * 6; if (k > 1) k = 1;
    front += (target - front) * k;
    pos = front;
    for (int side = 0; side < 2; side++) {
      spawnAcc[side] += 14.0f * rate * dt;
      while (spawnAcc[side] >= 1) {
        spawnAcc[side] -= 1;
        Part* q = freePart(); if (!q) break;
        float sp = len * 0.32f * (0.85f + 0.3f * rand01());
        q->live = true; q->kind = (uint8_t)side; q->life = 1;
        q->pos = side == 0 ? 0 : hi;
        q->vel = side == 0 ? sp : -sp;
        q->hue = side == 0 ? (uint8_t)(145 + rand01() * 20) : (uint8_t)(rand01() * 18);
      }
    }
    for (auto& q : parts) {
      if (!q.live) continue;
      q.pos += q.vel * dt;
      if ((q.kind == 0 && q.pos >= front) || (q.kind == 1 && q.pos <= front)) { q.live = false; clash(q.kind); }
    }
    flashGlow *= powf(0.02f, dt);
    stepSparks(dt, 0.0f, 0.1f);
  }

  void step(float dt) {
    if (dt <= 0) return;
    if (dt > 0.1f) dt = 0.1f;            // a stall shouldn't teleport the ball
    float hi = (float)(len - 1);
    prevPos = pos;
    hueDrift += dt * 12.0f;
    if (hueDrift >= 256) hueDrift -= 256;
    sinceInput += dt;
    hands[0] += dt; hands[1] += dt;
    if (selfPlay) stepBot(dt);
    switch (mode) {
      case Mode::Fireworks:  stepFireworks(dt); return;
      case Mode::Swing:      stepSwing(dt); return;
      case Mode::Spring:     stepSpring(dt); return;
      case Mode::Bounce:     stepBounce(dt); return;
      case Mode::Campfire:   stepCampfire(dt); return;
      case Mode::Rain:       stepRain(dt); return;
      case Mode::Swarm:      stepSwarm(dt); return;
      case Mode::RainVsFire: stepRainVsFire(dt); return;
      case Mode::Toggle:     stepToggle(dt); return;
      case Mode::Pacman:     stepPacman(dt); return;
      case Mode::Beams:      stepBeams(dt); return;
      case Mode::Matrix:     stepMatrix(dt); return;
      case Mode::Music:      stepMusic(dt); return;
      case Mode::MusicBars:  stepBars(dt); return;
      case Mode::Pong:       stepPong(dt * 0.5f); stepPong(dt * 0.5f); return;
      case Mode::Drop:       stepDrop(dt); return;
      case Mode::Stacker:    stepStacker(dt); return;
      case Mode::Simon:      stepSimon(dt); return;
      case Mode::Rhythm:     stepRhythm(dt); return;
      case Mode::Breakout:   stepBreakout(dt); return;
      case Mode::Invaders:   stepInvaders(dt); return;
      case Mode::Missile:    stepMissile(dt); return;
      case Mode::Jump:       stepJump(dt); return;
      case Mode::Tug:        stepTug(dt); return;
      case Mode::Lander:     stepLander(dt); return;
      case Mode::Kaboom:     stepKaboom(dt); return;
      case Mode::Egg:        stepEgg(dt); return;
      case Mode::Pinball:    stepPinball(dt * 0.5f); stepPinball(dt * 0.5f); stepSparks(dt, 0, 0.3f); return;
      case Mode::Fusion:     stepFusion(dt * 0.5f); stepFusion(dt * 0.5f); stepSparks(dt, 0, 0.2f); return;   // two half-steps, so fast balls can't pass through each other
      default: break;
    }

    if (mode == Mode::Wander) {             // random nudges, like something alive
      wanderTimer -= dt;
      if (wanderTimer <= 0) {
        float dir = rand01() < 0.5f ? -1.0f : 1.0f;
        vel += dir * p.kick * (1.5f + rand01() * 4.0f);
        if (vel > p.maxSpeed) vel = p.maxSpeed;
        if (vel < -p.maxSpeed) vel = -p.maxSpeed;
        wanderTimer = 0.6f + rand01() * 2.4f;
      }
    }
    if (mode == Mode::Ball || mode == Mode::Wander) {
      pos += vel * dt;
      vel *= powf(p.keepPerSec, dt);
      // bounce (loop handles very fast balls on short strips)
      for (int i = 0; i < 4 && (pos < 0 || pos > hi); i++) {
        if (pos < 0)  { pos = -pos;          vel = -vel * p.bounce; prevPos = 0; }
        if (pos > hi) { pos = 2 * hi - pos;  vel = -vel * p.bounce; prevPos = hi; }
      }
      if (pos < 0) pos = 0;
      if (pos > hi) pos = hi;
      if (fabsf(vel) < 0.4f) vel = 0;
      target = pos;
    } else {
      float k = dt * (mode == Mode::Laser ? 50.0f : 18.0f); if (k > 1) k = 1;   // smooth but snappy (the laser much more so)
      float old = pos;
      pos += (target - pos) * k;
      if (fabsf(target - pos) < 0.02f) pos = target;
      vel = (pos - old) / dt;
      if (two) {                                // the second player, same feel
        prevPos2 = pos2;
        pos2 += (target2 - pos2) * k;
        if (fabsf(target2 - pos2) < 0.02f) pos2 = target2;
      }
    }
  }

  bool anySpark() const { for (auto& s : sparks) if (s.live) return true; return false; }
  bool moving() const {
    if (selfPlay && canSelfPlay()) return true;   // it plays on until you stop it
    switch (mode) {
      case Mode::Wander: case Mode::Rain: case Mode::Swarm: case Mode::RainVsFire: case Mode::Beams: case Mode::Fusion: case Mode::Music: case Mode::MusicBars: case Mode::Pacman: case Mode::Matrix: case Mode::Finder:
        return true;                            // ambient: keeps going until you stop it
      case Mode::Swing:    return fabsf(vel) > 0.4f || fabsf(pos - center()) > 0.3f;
      case Mode::Spring:   return sinceInput < 0.25f || fabsf(vel) > 0.3f || fabsf(pos - rest()) > 0.05f || fabsf(anchorTo - anchor) > 0.05f;
      case Mode::Bounce:   return pos > 0.5f || vel != 0;
      case Mode::Campfire: return fuel > 0.02f || anySpark();
      case Mode::Pinball: {
        if (flashGlow > 0.05f || anySpark() || fabsf(target - pos) > 0.05f || fabsf(target2 - pos2) > 0.05f) return true;
        if (pinLaunch[0] > 0 || pinLaunch[1] > 0 || pinLock > 0 || pinGrow > 0) return true;   // (a plunger left wound doesn't keep the toy awake)
        { int c2 = 0; bool wall = false; for (auto& q : parts) if (q.live) { c2++; wall = wall || q.decay > 0; } if (wall && c2 < PIN_MAX_BALLS) return true; }   // a ball on a paddle is about to bud
        int c = 0; for (auto& q : parts) if (q.live) { c++; if (q.vel != 0) return true; }
        return c == 0;                                       // waiting for the next serve
      }
      case Mode::Pong:     return sinceInput < 20.0f || pongWin > 0;                 // the game waits a while for you, then the toy ends
      case Mode::Drop:     return sinceInput < 30.0f || dropOver > 0;
      case Mode::Stacker:  return sinceInput < 30.0f || stkEnd > 0;
      case Mode::Simon:    return sinceInput < 30.0f || simState == 0 || simState >= 2;
      case Mode::Rhythm:   return sinceInput < 30.0f || rhyEnd > 0;
      case Mode::Breakout: return sinceInput < 30.0f || brkEnd > 0;
      case Mode::Invaders: return sinceInput < 30.0f || invEnd > 0;
      case Mode::Missile:  return sinceInput < 30.0f || mcEnd > 0;
      case Mode::Jump:     return sinceInput < 30.0f || jmpEnd > 0;
      case Mode::Tug:      return sinceInput < 30.0f || tugEnd > 0;
      case Mode::Lander:   return sinceInput < 30.0f || lanEnd > 0;
      case Mode::Kaboom:   return sinceInput < 30.0f || kbEnd > 0;
      case Mode::Egg:      return sinceInput < 30.0f || egEnd > 0;
      default: break;
    }
    if (mode == Mode::Fireworks) {
      for (auto& r : rockets) if (r.live) return true;
      for (auto& s : sparks) if (s.live) return true;
      return false;
    }
    if ((mode == Mode::Follow || mode == Mode::Toggle) && two && fabsf(target2 - pos2) > 0.02f) return true;
    return fabsf(vel) > 0.4f || fabsf(target - pos) > 0.02f;
  }
};

inline void addPixel(uint8_t* px, int n, int i, RGB c) {
  if (i < 0 || i >= n) return;
  uint8_t* q = px + i * 3;
  if (c.r > q[0]) q[0] = c.r;
  if (c.g > q[1]) q[1] = c.g;
  if (c.b > q[2]) q[2] = c.b;
}
inline void fade(uint8_t* px, int n, float dt, float halfLife) {
  uint16_t k = (uint16_t)(powf(0.5f, dt / halfLife) * 256.0f);
  if (k > 256) k = 256;
  for (int i = 0; i < n * 3; i++) px[i] = (uint8_t)((px[i] * k) >> 8);
}
inline void drawSparks(const Toy& t, uint8_t* px);
inline void renderFireworks(const Toy& t, uint8_t* px, float dt) {
  int n = t.len;
  fade(px, n, dt, 0.09f);
  // dim glowing launch pad so you can see the toy is on
  for (int i = 0; i < 3 && i < n; i++) addPixel(px, n, i, {(uint8_t)(40 - i * 12), (uint8_t)(14 - i * 4), 0});
  if (t.two) for (int i = 0; i < 3 && i < n; i++) addPixel(px, n, n - 1 - i, {(uint8_t)(40 - i * 12), (uint8_t)(14 - i * 4), 0});
  for (auto& r : t.rockets) {
    if (!r.live) continue;
    int i = (int)(r.pos + 0.5f), j = (int)(r.prev + 0.5f);
    int s = r.top ? -1 : 1;                                  // which way it flies
    for (int k = j; k * s < i * s; k += s) {                 // fill the path covered this frame
      float f = (i != j) ? (float)(k - j) / (i - j) : 1.0f;
      addPixel(px, n, k, {(uint8_t)(90 + 120 * f), (uint8_t)(40 + 80 * f), (uint8_t)(10 + 40 * f)});
    }
    addPixel(px, n, i, {255, 210, 140});                     // bright head
    addPixel(px, n, i - s, {140, 70, 20});
    addPixel(px, n, i - 2 * s, {60, 20, 0});
  }
  drawSparks(t, px);
}

inline void drawSparks(const Toy& t, uint8_t* px) {
  for (int k = 0; k < Toy::MAX_SPARKS; k++) {
    const auto& s = t.sparks[k];
    if (!s.live) continue;
    float flicker = 0.7f + 0.3f * sinf(t.hueDrift * 40.0f + k * 1.7f);
    float v = s.life * flicker; if (v > 1) v = 1; if (v < 0) v = 0;
    addPixel(px, t.len, (int)(s.pos + 0.5f), hsv(s.hue, (uint8_t)(v * 255.0f)));
  }
}
// heat 0..1 -> black, red, orange, yellow, white
inline RGB heatColor(float h) {
  if (h < 0) h = 0;
  if (h > 1) h = 1;
  float t = h * 3;
  if (t < 1) return {(uint8_t)(t * 255), 0, 0};
  if (t < 2) return {255, (uint8_t)((t - 1) * 200), 0};
  return {255, (uint8_t)(200 + (t - 2) * 55), (uint8_t)((t - 2) * 180)};
}
inline void renderCampfire(const Toy& t, uint8_t* px) {
  int n = t.len < Toy::MAX_HEAT ? t.len : Toy::MAX_HEAT;
  for (int i = 0; i < t.len; i++) {
    RGB c = i < n ? heatColor(t.heat[i]) : RGB{0, 0, 0};
    px[i * 3] = c.r; px[i * 3 + 1] = c.g; px[i * 3 + 2] = c.b;
  }
  drawSparks(t, px);
}
inline void renderToggle(const Toy& t, uint8_t* px) {
  int n = t.len < Toy::MAX_HEAT ? t.len : Toy::MAX_HEAT;
  for (int i = 0; i < t.len; i++) {
    uint8_t v = t.fadeSec > 0 && i < n ? (uint8_t)(40 + t.cellLife[i] * 215 / 255) : 255;   // fading LEDs dim out
    RGB c = (i < n && t.heat[i] > 0) ? hsv((uint8_t)((int)t.heat[i] - 1), v) : RGB{0, 0, 0};
    px[i * 3] = c.r; px[i * 3 + 1] = c.g; px[i * 3 + 2] = c.b;
  }
  // the cursor: a soft white glow so you can see where you are, even on lit LEDs
  {
    int cur = (int)(t.pos + 0.5f);
    for (int k = -1; k <= 1; k++) {
      int i = cur + k;
      if (i < 0 || i >= t.len) continue;
      uint8_t* q = px + i * 3;
      uint8_t w = k == 0 ? 200 : 60;
      q[0] = (uint8_t)((q[0] + w) > 255 ? 255 : q[0] + w);
      q[1] = (uint8_t)((q[1] + w) > 255 ? 255 : q[1] + w);
      q[2] = (uint8_t)((q[2] + w) > 255 ? 255 : q[2] + w);
    }
  }
  if (t.two) {                                     // the eraser: a dim red glow
    int cur = (int)(t.pos2 + 0.5f);
    for (int k = -1; k <= 1; k++) {
      int i = cur + k;
      if (i < 0 || i >= t.len) continue;
      uint8_t* q = px + i * 3;
      q[0] = k == 0 ? 160 : 50; q[1] = k == 0 ? 10 : 0; q[2] = k == 0 ? 10 : 0;
    }
  }
}
inline void renderRain(const Toy& t, uint8_t* px, float dt) {
  fade(px, t.len, dt, 0.04f);
  for (auto& q : t.parts) {
    if (!q.live) continue;
    float v = sinf(3.14159f * q.life); if (v < 0) v = 0;     // fade in, then out
    int i = (int)(q.pos + 0.5f);
    addPixel(px, t.len, i, hsv(q.hue, (uint8_t)(v * 255)));
    int tail = (int)(fabsf(q.vel) * 0.04f);                   // windy drops streak
    for (int k = 1; k <= tail && k < 8; k++)
      addPixel(px, t.len, q.vel > 0 ? i - k : i + k, hsv(q.hue, (uint8_t)(v * 255 / (k + 1))));
  }
}
inline void renderSwarm(const Toy& t, uint8_t* px, float dt) {
  fade(px, t.len, dt, 0.06f);
  for (auto& q : t.parts) {
    if (!q.live) continue;
    float v = 0.35f + 0.65f * (0.5f + 0.5f * sinf(q.phase));
    addPixel(px, t.len, (int)(q.pos + 0.5f), hsv(q.hue, (uint8_t)(v * 255)));
  }
}
inline void renderRainVsFire(const Toy& t, uint8_t* px, float dt) {
  fade(px, t.len, dt, 0.05f);
  for (auto& q : t.parts) {
    if (!q.live) continue;
    addPixel(px, t.len, (int)(q.pos + 0.5f), hsv(q.hue, 165));   // dimmer, so the clash stands out
  }
  drawSparks(t, px);
  float c = t.center(), edge = c > 0 ? fabsf(t.front - c) / c : 0;
  float g = t.flashGlow > 1 ? 1 : t.flashGlow;
  int w = 1 + (int)(edge * 6);
  int f = (int)(t.front + 0.5f);
  for (int k = -w; k <= w; k++) {
    float fall = 1.0f - (float)(k < 0 ? -k : k) / (w + 1);
    float v = (0.35f + 0.65f * g) * fall;
    addPixel(px, t.len, f + k, {(uint8_t)(255 * v), (uint8_t)(220 * v), (uint8_t)(255 * v)});
  }
}

// Frame buffer: len*3 bytes, RGB.
// Ball/Follow fade the old frame for a trail; Paint keeps everything it touched.
inline void renderBeams(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  for (auto& q : t.parts) {
    if (!q.live) continue;
    float L = q.phase;
    RGB col = hsv(q.hue, 255);
    float front = q.pos, back = q.vel > 0 ? q.pos - L : q.pos + L;
    float lo = front < back ? front : back, hiE = front < back ? back : front;
    int a = (int)floorf(lo), b = (int)ceilf(hiE);
    for (int i = a; i <= b; i++) {
      if (i < 0 || i >= n) continue;
      float edge = fminf(i - lo, hiE - i);          // soft ends, 3 LEDs wide
      if (edge < 0) continue;
      float v = edge >= 3 ? 1.0f : (edge + 0.5f) / 3.5f;
      v *= v;
      // Overlaps mix into a new colour, never white: add the two lights, take out the white they share
      // (whatever all three channels have in common), and bring what's left back to the brighter one's level.
      // Opposite colours would leave nothing, so there the one already drawn stays.
      uint8_t* c = px + i * 3;
      int nr = (int)(col.r * v), ng = (int)(col.g * v), nb = (int)(col.b * v);
      if (!(c[0] | c[1] | c[2])) { c[0] = (uint8_t)nr; c[1] = (uint8_t)ng; c[2] = (uint8_t)nb; continue; }
      int was = c[0] > c[1] ? c[0] : c[1]; if (c[2] > was) was = c[2];
      int now = nr > ng ? nr : ng; if (nb > now) now = nb;
      int want = was > now ? was : now;
      int r = c[0] + nr, g = c[1] + ng, bl = c[2] + nb;
      int w = r < g ? r : g; if (bl < w) w = bl;
      r -= w; g -= w; bl -= w;
      int top = r > g ? r : g; if (bl > top) top = bl;
      if (top * 4 < want) {                         // near enough opposite: keep whichever is brighter
        if (now > was) { c[0] = (uint8_t)nr; c[1] = (uint8_t)ng; c[2] = (uint8_t)nb; }
        continue;
      }
      c[0] = (uint8_t)(r * want / top); c[1] = (uint8_t)(g * want / top); c[2] = (uint8_t)(bl * want / top);
    }
  }
}

inline void drawSparks(const Toy& t, uint8_t* px);
inline void renderFusion(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  for (auto& q : t.parts) {
    if (!q.live) continue;
    float r = t.fusionRadius(q.life);
    RGB col = hsv((uint8_t)q.phase, 255);
    float white = q.decay > 1 ? 1 : q.decay;        // a bump flashes it toward white
    float flick = Toy::fusUnstable(q) ? 0.70f + 0.30f * sinf(t.spawnAcc[0] * 22.0f + q.pos) : 1.0f;   // unstable: it flickers
    int a = (int)floorf(q.pos - r), b = (int)ceilf(q.pos + r);
    for (int i = a; i <= b; i++) {
      if (i < 0 || i >= n) continue;
      float e = 1.0f - fabsf(i - q.pos) / (r + 0.5f);
      if (e <= 0) continue;
      float v = e > 0.5f ? 1.0f : e * 2;            // solid middle, soft edge
      v *= v * flick;
      uint8_t* c = px + i * 3;
      int rr = c[0] + (int)((col.r + (255 - col.r) * white) * v), gg = c[1] + (int)((col.g + (255 - col.g) * white) * v), bb = c[2] + (int)((col.b + (255 - col.b) * white) * v);
      c[0] = (uint8_t)(rr > 255 ? 255 : rr); c[1] = (uint8_t)(gg > 255 ? 255 : gg); c[2] = (uint8_t)(bb > 255 ? 255 : bb);
    }
  }
  drawSparks(t, px);
  for (auto& q : t.parts) if (q.live && Toy::fusMine(q)) {   // your ball: a white core
    int c = (int)(q.pos + 0.5f);
    if (c >= 0 && c < n) { px[c * 3] = 255; px[c * 3 + 1] = 255; px[c * 3 + 2] = 255; }
  }
}

inline void drawSparks(const Toy& t, uint8_t* px);
inline void renderPinball(const Toy& t, uint8_t* px) {
  int n = t.len;
  // The explosion: the whole strip white with specks of colour, then it dissolves LED by LED
  float g = t.flashGlow;
  float gLo = 0, gHi = (float)(n - 1);                // while it's spreading: white only between these
  if (t.pinGrow > 0) { float e = t.pinGrow * t.pinGrow; g = 1.4f; gLo = t.pinLo * (1 - e); gHi = t.pinHi + (n - 1 - t.pinHi) * e; }
  for (int i = 0; i < n; i++) {
    uint8_t* c = px + i * 3;
    c[0] = c[1] = c[2] = 0;
    if (g < 0.02f || i < gLo || i > gHi) continue;
    uint32_t h = ((uint32_t)i + 1) * 2654435761u ^ t.pinSeed; h ^= h >> 15; h *= 2246822519u; h ^= h >> 13;
    float lvl = (g * 1.25f - (h & 255) / 255.0f) * 3.0f;      // each LED goes out at its own moment
    if (lvl <= 0) continue;
    if (lvl > 1) lvl = 1;
    RGB col = (h >> 8) % 6 == 0 ? hsv((uint8_t)(h >> 16), 255) : RGB{255, 255, 255};   // one in six is a colour
    c[0] = (uint8_t)(col.r * lvl); c[1] = (uint8_t)(col.g * lvl); c[2] = (uint8_t)(col.b * lvl);
  }
  float r = t.pinR();
  float white = t.pinCharge > 1 ? 1 : t.pinCharge;   // squeezed solid: the block heats up to white just before it blows
  int shake = 0;                                      // locked in: everything rattles, harder toward the end
  bool calm = t.bot(0) && t.bot(1);                   // playing itself, maybe with nobody watching over it: nothing may flicker (3 flashes a second is the limit)
  if (t.pinLock > 0 && !calm) shake = (((int)(t.pinLock * 44)) % 2 ? 1 : -1) * (t.pinLock < 0.35f ? 2 : 1);
  for (auto& src : t.parts) {
    if (!src.live) continue;
    Toy::Part q = src; q.pos += shake;
    RGB col = hsv((uint8_t)q.phase, 255);
    if (q.decay > 0) { float f = 0.55f + 0.45f * cosf(calm ? q.decay * 4.2f : q.decay * q.decay * 7.0f); col = {(uint8_t)(col.r * f), (uint8_t)(col.g * f), (uint8_t)(col.b * f)}; }   // on a paddle, about to bud: it pulses faster and faster
    float hot = q.life > 0 ? 1.0f : 0.0f;
    float rr = r * (1.0f + 0.6f * hot);               // a hot ball is bigger, so the colour mixing shows as it passes through
    int a = (int)floorf(q.pos - rr), b = (int)ceilf(q.pos + rr);
    for (int i = a; i <= b; i++) {
      if (i < 0 || i >= n) continue;
      float e = 1.0f - fabsf(i - q.pos) / (rr + 0.5f);
      if (e <= 0) continue;
      float v = e > 0.5f ? 1.0f : e * 2; v *= v;
      uint8_t* c = px + i * 3;
      int R = c[0] + (int)((col.r + (255 - col.r) * white) * v), G = c[1] + (int)((col.g + (255 - col.g) * white) * v), B = c[2] + (int)((col.b + (255 - col.b) * white) * v);
      c[0] = (uint8_t)(R > 255 ? 255 : R); c[1] = (uint8_t)(G > 255 ? 255 : G); c[2] = (uint8_t)(B > 255 ? 255 : B);
    }
  }
  if (t.pinGrow > 0) return;                          // spreading white: nothing else shows
  drawSparks(t, px);
  for (int pdl = 0; pdl < 2; pdl++) {                 // the paddles: white bars with a red LED at each edge
    float at = pdl ? t.pos2 : t.pos; int pw = (int)(t.pinPad() + 0.5f), mid = (int)(at + 0.5f) + shake;
    for (int i = mid - pw; i <= mid + pw; i++) {
      if (i < 0 || i >= n) continue;
      bool edge = i == mid - pw || i == mid + pw;
      float wound = t.pinPlunge[pdl] / t.pinPlungeMax();    // winding the plunger: the white drains to red
      uint8_t wv = (uint8_t)(220 * (1.0f - wound));
      px[i * 3] = edge ? 255 : (uint8_t)(220 + 35 * wound); px[i * 3 + 1] = edge ? 0 : wv; px[i * 3 + 2] = edge ? 0 : wv;
    }
  }
}

inline void renderMatrix(const Toy& t, uint8_t* px) {
  int n = t.len, m = n < Toy::MAX_HEAT ? n : Toy::MAX_HEAT;
  memset(px, 0, (size_t)n * 3);
  for (int i = 0; i < m; i++) {                    // the trails: pure green, with just a hint of the others when bright
    float h = t.heat[i]; if (h <= 0) continue;
    if (h > 1) h = 1;
    float v = h * h;                               // fades to dark green smoothly
    px[i * 3] = (uint8_t)(18 * v); px[i * 3 + 1] = (uint8_t)(12 + 228 * v); px[i * 3 + 2] = (uint8_t)(40 * v * h);
  }
  for (auto& q : t.parts) {                        // the heads: pale green-white, with a soft edge so they glide
    if (!q.live) continue;
    int i0 = (int)floorf(q.pos); float f = q.pos - i0;
    for (int k = 0; k < 2; k++) {
      int i = i0 + k; if (i < 0 || i >= n) continue;
      float w = k ? f : 1 - f;
      uint8_t* o = px + i * 3;
      int r = (int)(170 * w), g = (int)(255 * w), b = (int)(190 * w);
      if (r > o[0]) o[0] = (uint8_t)r;
      if (g > o[1]) o[1] = (uint8_t)g;
      if (b > o[2]) o[2] = (uint8_t)b;
    }
  }
}
// One bar: LEDs a..b-1, filling from a with bar k's level, a dark LED or two at its far end
inline void drawBar(const Toy& t, uint8_t* px, int k, int nb, int a, int b) {
  int n = t.len; if (b > n) b = n; if (b - a < 1) return;
  int gap = (b - a) / 6; if (gap < 1 && b - a > 2) gap = 1;
  int room = b - a - gap; if (room < 1) room = 1;
  uint8_t hue = (uint8_t)(nb > 1 ? k * 200 / (nb - 1) : 0);                  // red (bass) round to violet (treble)
  float fill = t.musBar[k] * room;
  for (int j = 0; j < room; j++) {
    float v = fill - j; if (v <= 0) break;
    if (v > 1) v = 1;
    RGB c = hsv(hue, (uint8_t)(150 * v));
    uint8_t* o = px + (a + j) * 3; o[0] = c.r; o[1] = c.g; o[2] = c.b;
  }
  int pk = (int)(t.musPeak[k] * room); if (pk >= room) pk = room - 1;        // the peak marker
  if (t.musPeak[k] > 0.03f && pk >= 0) { RGB c = hsv(hue, 255); uint8_t* o = px + (a + pk) * 3; o[0] = c.r; o[1] = c.g; o[2] = c.b; }
  bool idle = t.musAge > 1.5f;                                                // each bar's first LED always glows a little: you can see where the bars are
  uint8_t base = (uint8_t)(idle ? 14 + 8 * sinf(t.musClock * 2.0f + k) : 26);
  RGB c = hsv(hue, base); uint8_t* o = px + a * 3;
  if (o[0] + o[1] + o[2] < c.r + c.g + c.b) { o[0] = c.r; o[1] = c.g; o[2] = c.b; }
}
// The bars across the strip. With no walls set, the whole strip is one wall. Repeat: every wall shows all the
// bars. Split: the bars are shared out across the walls in proportion to their length, in order, so no bar
// turns a corner (with fewer bars than walls, the longest walls get one each).
inline void renderBars(const Toy& t, uint8_t* px) {
  int n = t.len, nb = t.barCount(), nw = t.walls();
  memset(px, 0, (size_t)n * 3);
  if (t.barRepeat || nw == 1) {
    for (int w = 0; w < nw; w++) {
      int a = t.wallStart(w), l = t.wallStart(w + 1) - a;
      for (int k = 0; k < nb; k++) drawBar(t, px, k, nb, a + (int)((long)k * l / nb), a + (int)((long)(k + 1) * l / nb));
    }
    return;
  }
  int per[Toy::MAX_WALL_CUTS + 1] = {}, given = 0;
  if (nb >= nw) {                                     // everyone gets one, the rest by length (largest remainder)
    float rem[Toy::MAX_WALL_CUTS + 1];
    for (int w = 0; w < nw; w++) {
      float share = (float)(nb - nw) * (t.wallStart(w + 1) - t.wallStart(w)) / n;
      per[w] = 1 + (int)share; rem[w] = share - (int)share; given += per[w];
    }
    while (given < nb) { int best = 0; for (int w = 1; w < nw; w++) if (rem[w] > rem[best]) best = w; per[best]++; rem[best] = -1; given++; }
  } else {
    for (int g = 0; g < nb; g++) {                    // one bar each on the nb longest walls
      int best = -1;
      for (int w = 0; w < nw; w++) if (!per[w] && (best < 0 || t.wallStart(w + 1) - t.wallStart(w) > t.wallStart(best + 1) - t.wallStart(best))) best = w;
      per[best] = 1;
    }
  }
  int k = 0;
  for (int w = 0; w < nw; w++) {
    int a = t.wallStart(w), l = t.wallStart(w + 1) - a;
    for (int j = 0; j < per[w]; j++, k++) drawBar(t, px, k, nb, a + (int)((long)j * l / per[w]), a + (int)((long)(j + 1) * l / per[w]));
  }
}
// LED finder: a faint mark every 50 LEDs (LED 0 green) so you can count, and the LED it's on, bright white or red. The page shows its number.
inline void renderFinder(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  for (int i = 0; i < n; i += 50) { uint8_t* o = px + i * 3; if (i == 0) o[1] = 60; else { o[0] = 45; o[1] = 25; } }
  int i = t.findAt; if (i < 0) i = 0; if (i >= n) i = n - 1;
  uint8_t* o = px + i * 3; o[0] = 255; o[1] = o[2] = t.alt2 ? 0 : 255;      // white, or red after a click of the second dial
}
// Colour drop: four clear colours (red, yellow, green, blue), a dark LED between bars; popping bars fade out
inline void renderDrop(const Toy& t, uint8_t* px) {
  static const RGB DROPC[4] = {{255, 40, 30}, {255, 190, 0}, {40, 230, 60}, {40, 110, 255}};
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  float fade = t.dropOver > 0 ? t.dropOver / 1.5f : 1.0f;
  auto bar = [&](int from, int cnt, RGB c, float v) {
    for (int i = from; i < from + cnt - (cnt > 1 ? 1 : 0); i++) if (i >= 0 && i < n) { uint8_t* o = px + i * 3; o[0] = (uint8_t)(c.r * v); o[1] = (uint8_t)(c.g * v); o[2] = (uint8_t)(c.b * v); }
  };
  int at = 0;
  for (int i = 0; i < t.dropN; i++) {
    bool popping = t.dropPop > 0 && i >= t.dropPopFrom;
    float v = 0.55f * fade * (popping ? t.dropPop / 0.45f : 1.0f);   // a soft fade, never a flash
    bar(at, t.dropLen[i], DROPC[t.dropCol[i] % 4], v);
    at += t.dropLen[i];
  }
  if (t.dropFalling) bar((int)(t.dropPos + 0.5f), t.dropFallLen, DROPC[t.dropFallCol % 4], 1.0f * fade);
}
// Stacker: each level has its own colour, red at the bottom round to violet at the top. Nothing flashes: a
// stop glows softly, what falls off fades, the ending fades.
inline void renderStacker(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  auto hueOf = [](int level) { return (uint8_t)(level * 21); };
  auto span = [&](float a, float b, RGB c, float v) {          // lights [a, b), the end LEDs in part
    if (v <= 0) return;
    if (v > 1) v = 1;
    int i0 = (int)floorf(a), i1 = (int)ceilf(b);
    for (int i = i0; i < i1; i++) {
      if (i < 0 || i >= n) continue;
      float lo = i < a ? a : (float)i, hi = i + 1 > b ? b : (float)(i + 1), k = (hi - lo) * v;
      if (k <= 0) continue;
      uint8_t* o = px + i * 3;
      int r = o[0] + (int)(c.r * k), g = o[1] + (int)(c.g * k), bl = o[2] + (int)(c.b * k);
      o[0] = (uint8_t)(r > 255 ? 255 : r); o[1] = (uint8_t)(g > 255 ? 255 : g); o[2] = (uint8_t)(bl > 255 ? 255 : bl);
    }
  };
  float f = t.stkField(); int step = t.stkStep(), top = (int)f + 1;
  if (t.stkEnd > 0 && t.stkWon) {                               // the top: a rainbow climbs the strip and fades
    float age = 4.0f - t.stkEnd, reach = age / 1.5f * n, fade = t.stkEnd < 1.5f ? t.stkEnd / 1.5f : 1.0f;
    for (int i = 0; i < n && i < reach; i++) { RGB c = hsv((uint8_t)(i * 255 / (n > 1 ? n : 1)), 200); span((float)i, (float)i + 1, c, fade); }
    return;
  }
  float fade = (t.stkEnd > 0) ? t.stkEnd / 2.0f : 1.0f;        // a miss: everything fades out
  for (int k = 0; k < Toy::STK_WIN; k++) {                      // the level marks: lit up to where you've climbed
    float a = (float)(top + k * step), b = a + (step > 2 ? step - 1 : 1);
    if (k < t.stkLevel) span(a, b, hsv(hueOf(k), 255), 0.55f * fade);
    else span(a, b, RGB{255, 255, 255}, (k == t.stkLevel ? 0.10f : 0.04f) * fade);
  }
  int below = t.stkLevel > 0 ? t.stkLevel - 1 : -1;
  RGB cb = below < 0 ? RGB{255, 255, 255} : hsv(hueOf(below), 255);
  span(t.stkLo, t.stkHi, cb, (0.35f + (t.stkGood > 0 ? t.stkGood : 0)) * fade);
  if (t.stkCut > 0) span(t.stkCutLo, t.stkCutHi, t.stkEnd > 0 ? RGB{255, 30, 0} : hsv(hueOf(t.stkLevel > 0 ? t.stkLevel - 1 : 0), 255), t.stkCut / 0.6f * 0.8f);
  if (t.stkEnd <= 0) span(t.stkPos, t.stkPos + t.stkLen, hsv(hueOf(t.stkLevel), 255), t.stkWait > 0 ? 1.0f - t.stkWait / 0.35f * 0.7f : 1.0f);
}
// Simon: four sections (green, red, yellow, blue) with dark gaps; each always shows faintly, so you can see
// which is which, and glows when it's shown or pressed. A miss: only the section you should have pressed, softly.
inline void renderSimon(const Toy& t, uint8_t* px) {
  static const uint8_t HUE[4] = {85, 0, 40, 165};
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  if (t.simState == 4) {                                       // twenty: a rainbow fills the strip, then fades
    float age = t.simClock, reach = age / 1.5f * n, fade = age > 2.5f ? (4.0f - age) / 1.5f : 1.0f;
    if (fade < 0) fade = 0;
    for (int i = 0; i < n && i < reach; i++) { RGB c = hsv((uint8_t)(i * 255 / (n > 1 ? n : 1)), (uint8_t)(200 * fade)); uint8_t* o = px + i * 3; o[0] = c.r; o[1] = c.g; o[2] = c.b; }
    return;
  }
  int gap = n / 40; if (gap < 1 && n >= 8) gap = 1;
  for (int k = 0; k < 4; k++) {
    int a = k * n / 4 + (k ? gap : 0), b = (k + 1) * n / 4 - (k < 3 ? gap : 0);
    if (b <= a) b = a + 1;
    float v;
    if (t.simState == 3) {                                     // over: what it should have been, fading
      float f = 1.0f - t.simClock / 2.5f; if (f < 0) f = 0;
      v = k == t.simMiss ? 0.6f * f : 0;
    } else {
      v = 0.06f + 0.94f * t.simGlow[k];
      if (t.simState == 1) v += 0.04f;                         // your turn: a little brighter, so you know
    }
    RGB c = hsv(HUE[k], (uint8_t)(255 * (v > 1 ? 1 : v)));
    for (int i = a; i < b && i < n; i++) { uint8_t* o = px + i * 3; o[0] = c.r; o[1] = c.g; o[2] = c.b; }
  }
}
// Rhythm: the zone at LED 0 glows faintly white, and in a note's colour when you get it (dim orange for a miss).
// Notes are short bars in their colour; a missed one slides on past the zone, fading. The lives are dots at the
// far end. All 64 is a rainbow, like Simon; five misses fades everything out.
inline void renderRhythm(const Toy& t, uint8_t* px) {
  static const uint8_t HUE[4] = {85, 0, 40, 165};
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  auto span = [&](float a, float b, RGB c, float v) {          // adds [a, b), the end LEDs in part
    if (v <= 0) return;
    if (v > 1) v = 1;
    int i0 = (int)floorf(a), i1 = (int)ceilf(b);
    for (int i = i0; i < i1; i++) {
      if (i < 0 || i >= n) continue;
      float lo = i < a ? a : (float)i, hi = i + 1 > b ? b : (float)(i + 1), k = (hi - lo) * v;
      if (k <= 0) continue;
      uint8_t* o = px + i * 3;
      int r = o[0] + (int)(c.r * k), g = o[1] + (int)(c.g * k), bl = o[2] + (int)(c.b * k);
      o[0] = (uint8_t)(r > 255 ? 255 : r); o[1] = (uint8_t)(g > 255 ? 255 : g); o[2] = (uint8_t)(bl > 255 ? 255 : bl);
    }
  };
  if (t.rhyEnd > 0 && t.rhyWon) {                              // all of them: a rainbow fills the strip, then fades
    float age = 4.0f - t.rhyEnd, reach = age / 1.5f * n, f = t.rhyEnd < 1.5f ? t.rhyEnd / 1.5f : 1.0f;
    for (int i = 0; i < n && i < reach; i++) span((float)i, (float)i + 1, hsv((uint8_t)(i * 255 / (n > 1 ? n : 1)), 200), f);
    return;
  }
  float fade = t.rhyEnd > 0 ? t.rhyEnd / 2.5f : 1.0f;          // over: everything fades out
  float z = t.rhyZone(), g = t.rhyGlow > 0 ? t.rhyGlow / 0.35f : 0;
  span(0, z, RGB{255, 255, 255}, 0.07f * fade);
  if (g > 0) {
    if (t.rhyGlowKind == 0) span(0, z, hsv(HUE[t.rhyGlowCol & 3], 255), 0.9f * g);
    else if (t.rhyGlowKind == 1) span(0, z, RGB{255, 70, 0}, 0.45f * g);
    else span(0, z, hsv(HUE[t.rhyGlowCol & 3], 255), 0.22f * g);
  }
  int lr = t.rhyLifeRoom();
  if (lr) for (int k = 0; k < Toy::RHY_LIVES; k++) {           // the lives, from the far end in
    int i = n - 1 - 2 * k;
    if (k < t.rhyLives) span((float)i, (float)i + 1, RGB{255, 255, 255}, 0.18f * fade);
  }
  float w = n / 40.0f; if (w < 1) w = 1; if (w > 6) w = 6;
  float hit = t.rhyHit(), top = t.rhyTop() + 1;
  for (auto& q : t.rhyN) {
    if (q.st != 1 && q.st != 3) continue;
    float at = hit + (q.t - t.rhyClock) * q.v, a = at - w * 0.5f, b = at + w * 0.5f;
    if (b > top) b = top;                                      // (they come in from under the lives)
    if (b <= a) continue;
    float v = q.st == 1 ? 1.0f : 0.5f * q.fx / 0.4f;
    span(a, b, hsv(HUE[q.col & 3], 255), v * fade);
  }
}
// Breakout: the bricks in rainbow colours at the far end, a knocked-out brick fading; the paddle pale white
// (brighter while it swings up); the ball warm white with a short streak; the balls left as dim dots just above
// the paddle's reach. A lost ball is a soft red glow at LED 0. Five walls: a rainbow; three lost: everything fades.
inline void renderBreakout(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  auto span = [&](float a, float b, RGB c, float v) {
    if (v <= 0) return;
    if (v > 1) v = 1;
    int i0 = (int)floorf(a), i1 = (int)ceilf(b);
    for (int i = i0; i < i1; i++) {
      if (i < 0 || i >= n) continue;
      float lo = i < a ? a : (float)i, hi = i + 1 > b ? b : (float)(i + 1), k = (hi - lo) * v;
      if (k <= 0) continue;
      uint8_t* o = px + i * 3;
      int r = o[0] + (int)(c.r * k), g = o[1] + (int)(c.g * k), bl = o[2] + (int)(c.b * k);
      o[0] = (uint8_t)(r > 255 ? 255 : r); o[1] = (uint8_t)(g > 255 ? 255 : g); o[2] = (uint8_t)(bl > 255 ? 255 : bl);
    }
  };
  if (t.brkEnd > 0 && t.brkWon) {
    float age = 4.0f - t.brkEnd, reach = age / 1.5f * n, f = t.brkEnd < 1.5f ? t.brkEnd / 1.5f : 1.0f;
    for (int i = 0; i < n && i < reach; i++) span((float)i, (float)i + 1, hsv((uint8_t)(i * 255 / (n > 1 ? n : 1)), 200), f);
    return;
  }
  float fade = t.brkEnd > 0 ? t.brkEnd / 2.0f : 1.0f;
  float w = t.brkW(), base = t.brkBase(), in = t.brkClear > 0 ? 1.0f - t.brkClear / 1.2f : 1.0f;   // a new wall fades in
  for (int k = 0; k < t.brkN; k++) {
    RGB c = hsv((uint8_t)(k * 255 / (t.brkN > 1 ? t.brkN : 1) * 0.8f), 255);
    float a = base + k * w, b = a + (w > 2 ? w - 1 : w * 0.6f);
    if (t.brkMask & (1u << k)) span(a, b, c, 0.45f * fade * in);
    else if (k == t.brkPopI && t.brkPop > 0) span(a, b, c, t.brkPop / 0.35f * 0.8f);
  }
  float lz = floorf(t.brkZone() + t.brkPad() + 2);
  for (int k = 0; k < t.brkBalls && t.brkEnd <= 0; k++) span(lz + 2 * k, lz + 2 * k + 1, RGB{255, 255, 255}, 0.15f);
  float pl = t.brkPad();
  span(t.pos, t.pos + pl, RGB{200, 210, 255}, (t.brkSinceUp < 0.3f ? 0.75f : 0.35f) * fade);
  if (t.brkLost > 0) span(0, 3, RGB{255, 30, 0}, t.brkLost / 0.6f * 0.5f);
  if (t.brkEnd <= 0) {
    float a = t.brkPrevX < t.brkX ? t.brkPrevX : t.brkX, b = t.brkPrevX < t.brkX ? t.brkX : t.brkPrevX;
    if (b - a > 1) span(a, b, RGB{255, 160, 60}, 0.3f);                                      // the streak
    span(t.brkX - 0.5f, t.brkX + 0.5f, RGB{255, 200, 120}, t.brkServe ? 0.6f : 1.0f);
  }
}
// Invaders: the cannon pale blue (bright just after a shot, soft red when hit, soft green between waves); shots
// pale yellow; enemies red, orange (runners) and pink (two hits); a hit one is a small orange puff that fades.
inline void renderInvaders(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  auto span = [&](float a, float b, RGB c, float v) {
    if (v <= 0) return;
    if (v > 1) v = 1;
    int i0 = (int)floorf(a), i1 = (int)ceilf(b);
    for (int i = i0; i < i1; i++) {
      if (i < 0 || i >= n) continue;
      float lo = i < a ? a : (float)i, hi = i + 1 > b ? b : (float)(i + 1), k = (hi - lo) * v;
      if (k <= 0) continue;
      uint8_t* o = px + i * 3;
      int r = o[0] + (int)(c.r * k), g = o[1] + (int)(c.g * k), bl = o[2] + (int)(c.b * k);
      o[0] = (uint8_t)(r > 255 ? 255 : r); o[1] = (uint8_t)(g > 255 ? 255 : g); o[2] = (uint8_t)(bl > 255 ? 255 : bl);
    }
  };
  if (t.invEnd > 0 && t.invWon) {
    float age = 4.0f - t.invEnd, reach = age / 1.5f * n, f = t.invEnd < 1.5f ? t.invEnd / 1.5f : 1.0f;
    for (int i = 0; i < n && i < reach; i++) span((float)i, (float)i + 1, hsv((uint8_t)(i * 255 / (n > 1 ? n : 1)), 200), f);
    return;
  }
  float fade = t.invEnd > 0 ? t.invEnd / 2.5f : 1.0f;
  static const RGB FOE[4] = {{255, 0, 0}, {255, 110, 0}, {255, 0, 150}, {255, 0, 0}};
  float w = n / 60.0f; if (w < 1) w = 1; if (w > 4) w = 4;
  if (t.invLifeRoom()) for (int k = 0; k < t.invLives; k++) span((float)(n - 1 - 2 * k), (float)(n - 2 * k), RGB{255, 255, 255}, 0.18f * fade);
  for (auto& f : t.invF) if (f.live) span(f.x, f.x + w, FOE[f.kind & 3], 0.8f * fade);
  for (int i = 0; i < Toy::INV_POPS; i++) if (t.invPopT[i] > 0) {
    float k = t.invPopT[i] / 0.35f, r = w * 0.5f + (1 - k) * 2;
    span(t.invPopX[i] - r, t.invPopX[i] + w + r, t.invPopK[i] == 4 ? RGB{255, 30, 0} : RGB{255, 140, 20}, 0.6f * k);
  }
  for (int i = 0; i < Toy::INV_SHOTS; i++) if (t.invShotOn[i]) {
    span(t.invShot[i] - 2, t.invShot[i], RGB{255, 230, 120}, 0.25f);
    span(t.invShot[i], t.invShot[i] + 1, RGB{255, 240, 160}, 1.0f);
  }
  RGB gun = t.invHurt > 0 ? RGB{255, 40, 0} : (t.invPause > 0 ? RGB{40, 255, 60} : RGB{80, 160, 255});
  span(0, t.invGun(), gun, (t.invCool > 0.2f ? 0.9f : 0.45f) * fade);
}
// Missile command: the base teal in the middle (soft red when hit, soft green between waves); each side's aim a
// faint dot (blue left, pink right), brighter while it's about to fire; missiles red with a fading trail back
// toward the end they came from; shots pale yellow; bursts warm white, soft-edged; a missile hit is an orange puff.
inline void renderMissile(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  auto span = [&](float a, float b, RGB c, float v) {
    if (v <= 0) return;
    if (v > 1) v = 1;
    int i0 = (int)floorf(a), i1 = (int)ceilf(b);
    for (int i = i0; i < i1; i++) {
      if (i < 0 || i >= n) continue;
      float lo = i < a ? a : (float)i, hi = i + 1 > b ? b : (float)(i + 1), k = (hi - lo) * v;
      if (k <= 0) continue;
      uint8_t* o = px + i * 3;
      int r = o[0] + (int)(c.r * k), g = o[1] + (int)(c.g * k), bl = o[2] + (int)(c.b * k);
      o[0] = (uint8_t)(r > 255 ? 255 : r); o[1] = (uint8_t)(g > 255 ? 255 : g); o[2] = (uint8_t)(bl > 255 ? 255 : bl);
    }
  };
  if (t.mcEnd > 0 && t.mcWon) {
    float age = 4.0f - t.mcEnd, reach = age / 1.5f * n * 0.5f, f = t.mcEnd < 1.5f ? t.mcEnd / 1.5f : 1.0f, c = t.mcMid();
    for (int i = 0; i < n; i++) if (fabsf(i - c) < reach) span((float)i, (float)i + 1, hsv((uint8_t)(fabsf(i - c) * 255 / (c > 1 ? c : 1)), 200), f);   // a rainbow from the middle out
    return;
  }
  float fade = t.mcEnd > 0 ? t.mcEnd / 2.5f : 1.0f, c = t.mcMid(), b = t.mcBase();
  RGB base = t.mcHurt > 0 ? RGB{255, 40, 0} : (t.mcPause > 0 ? RGB{40, 255, 60} : RGB{0, 200, 160});
  span(c - b + 0.5f, c + b + 0.5f, base, 0.5f * fade);
  if (t.mcEnd <= 0) for (int s2 = 0; s2 < (t.two ? 2 : 1); s2++) {
    RGB ac = s2 ? RGB{255, 80, 200} : RGB{80, 160, 255};
    float v = t.mcArmed[s2] && t.mcCool[s2] <= 0 ? 0.45f : 0.2f;
    span(t.mcAim[s2], t.mcAim[s2] + 1, ac, v);
  }
  float tl = n / 25.0f; if (tl < 2) tl = 2;
  for (auto& m : t.mcM) if (m.live) {
    float back = m.v > 0 ? -1.0f : 1.0f;
    for (int j = 1; j <= (int)tl; j++) span(m.x + back * j, m.x + back * j + 1, RGB{255, 20, 0}, 0.35f * (1.0f - (float)j / (tl + 1)) * fade);
    span(m.x, m.x + 1, RGB{255, 30, 0}, 0.9f * fade);
  }
  for (auto& q : t.mcS) {
    if (q.st == 1) span(q.x, q.x + 1, RGB{255, 240, 160}, 0.8f);
    if (q.st == 2) { float r = t.mcRadius(q), v = q.t < 0.5f ? 0.7f : 0.7f * (0.9f - q.t) / 0.4f;
      span(q.x - r + 0.5f, q.x + r + 0.5f, RGB{255, 190, 120}, v); }
  }
  float w = 1;
  for (int i = 0; i < Toy::INV_POPS; i++) if (t.invPopT[i] > 0) {
    float k = t.invPopT[i] / 0.35f, r = w * 0.5f + (1 - k) * 2;
    span(t.invPopX[i] - r, t.invPopX[i] + w + r, t.invPopK[i] == 4 ? RGB{255, 30, 0} : RGB{255, 140, 20}, 0.6f * k);
  }
}
// Jump: you are a warm white dot; up in the air you glow brighter and a little wider, highest halfway through the
// jump. Barrels orange; a faint line of progress grows from LED 0 to you (one step per barrel cleared, 40 in all).
// Bumped: you're soft red for a moment. The lives are dots at the far end.
inline void renderJump(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  auto span = [&](float a, float b, RGB c, float v) {
    if (v <= 0) return;
    if (v > 1) v = 1;
    int i0 = (int)floorf(a), i1 = (int)ceilf(b);
    for (int i = i0; i < i1; i++) {
      if (i < 0 || i >= n) continue;
      float lo = i < a ? a : (float)i, hi = i + 1 > b ? b : (float)(i + 1), k = (hi - lo) * v;
      if (k <= 0) continue;
      uint8_t* o = px + i * 3;
      int r = o[0] + (int)(c.r * k), g = o[1] + (int)(c.g * k), bl = o[2] + (int)(c.b * k);
      o[0] = (uint8_t)(r > 255 ? 255 : r); o[1] = (uint8_t)(g > 255 ? 255 : g); o[2] = (uint8_t)(bl > 255 ? 255 : bl);
    }
  };
  if (t.jmpEnd > 0 && t.jmpWon) {
    float age = 4.0f - t.jmpEnd, reach = age / 1.5f * n, f = t.jmpEnd < 1.5f ? t.jmpEnd / 1.5f : 1.0f;
    for (int i = 0; i < n && i < reach; i++) span((float)i, (float)i + 1, hsv((uint8_t)(i * 255 / (n > 1 ? n : 1)), 200), f);
    return;
  }
  float fade = t.jmpEnd > 0 ? t.jmpEnd / 2.5f : 1.0f, at = t.jmpAt();
  span(0, at * t.jmpCleared / (float)Toy::JMP_WIN, RGB{40, 255, 80}, 0.08f * fade);
  if (t.jmpLifeRoom()) for (int k = 0; k < t.jmpLives; k++) span((float)(n - 1 - 2 * k), (float)(n - 2 * k), RGB{255, 255, 255}, 0.18f * fade);
  for (auto& b : t.jmpB) if (b.live) span(b.x, b.x + b.w, RGB{255, 80, 0}, 0.75f * fade);
  float h = t.jmpAir() ? sinf(3.14159f * t.jmpUp / Toy::JMP_AIR) : 0;               // how high: 0 on the ground, 1 at the top
  RGB me = t.jmpHurt > 0 ? RGB{255, 60, 30} : RGB{255, 220, 150};
  if (h > 0) span(at - h * 1.5f, at + 1 + h * 1.5f, me, 0.25f * h * fade);           // a halo while you're up
  span(at, at + 1, me, (0.4f + 0.6f * h) * fade);
}
// Tug of war: blue from LED 0 up to the knot, red from the far end down to it, each brighter toward the knot and
// brighter still while that side is pulling hard; the knot white. Rounds won are brighter dots near each end.
// A won round: the winner's colour sweeps the strip. The match: a rainbow for a person's win; the computer's win
// just fades red.
inline void renderTug(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  auto span = [&](float a, float b, RGB c, float v) {
    if (v <= 0) return;
    if (v > 1) v = 1;
    int i0 = (int)floorf(a), i1 = (int)ceilf(b);
    for (int i = i0; i < i1; i++) {
      if (i < 0 || i >= n) continue;
      float lo = i < a ? a : (float)i, hi = i + 1 > b ? b : (float)(i + 1), k = (hi - lo) * v;
      if (k <= 0) continue;
      uint8_t* o = px + i * 3;
      int r = o[0] + (int)(c.r * k), g = o[1] + (int)(c.g * k), bl = o[2] + (int)(c.b * k);
      o[0] = (uint8_t)(r > 255 ? 255 : r); o[1] = (uint8_t)(g > 255 ? 255 : g); o[2] = (uint8_t)(bl > 255 ? 255 : bl);
    }
  };
  static const RGB SIDE[2] = {{0, 90, 255}, {255, 20, 0}};
  if (t.tugEnd > 0) {
    float age = 4.0f - t.tugEnd, f = t.tugEnd < 1.5f ? t.tugEnd / 1.5f : 1.0f;
    if (t.tugWho == 1 && !t.two) { for (int i = 0; i < n; i++) span((float)i, (float)i + 1, SIDE[1], 0.3f * t.tugEnd / 4.0f); return; }
    float reach = age / 1.5f * n;
    for (int i = 0; i < n; i++) {
      bool lit = t.tugWho == 0 ? i < reach : (n - 1 - i) < reach;                     // from the winner's end
      if (lit) span((float)i, (float)i + 1, hsv((uint8_t)(i * 255 / (n > 1 ? n : 1)), 200), f);
    }
    return;
  }
  float m = t.tugM;
  if (t.tugRoundEnd > 0) {                                                           // the winner's colour sweeps across
    float age = 1.8f - t.tugRoundEnd, reach = age / 0.6f * n, f = t.tugRoundEnd < 0.6f ? t.tugRoundEnd / 0.6f : 1.0f;
    for (int i = 0; i < n; i++) {
      bool lit = t.tugWho == 0 ? i < reach : (n - 1 - i) < reach;
      span((float)i, (float)i + 1, SIDE[t.tugWho], (lit ? 0.35f : 0.06f) * f);
    }
    return;
  }
  float push[2];
  for (int s2 = 0; s2 < 2; s2++) { float r = t.tugRate(s2) / 80.0f; push[s2] = r > 1 ? 1 : r; }
  float dim = t.tugReady > 0 ? 0.5f : 1.0f;
  for (int i = 0; i < n; i++) {
    float c = i + 0.5f;
    int s2 = c < m ? 0 : 1;
    float d = s2 ? (c - m) / (n - m > 1 ? n - m : 1) : (m - c) / (m > 1 ? m : 1);   // 0 at the knot, 1 at the end
    span((float)i, (float)i + 1, SIDE[s2], (0.08f + 0.25f * (1 - d) + 0.3f * push[s2] * (1 - d)) * dim);
  }
  for (int s2 = 0; s2 < 2; s2++) for (int k = 0; k < t.tugScore[s2]; k++) {
    float at = s2 ? (float)(n - 2 - 2 * k) : (float)(1 + 2 * k);
    span(at, at + 1, SIDE[s2], 0.6f);
  }
  float knot = t.tugReady > 0 ? 0.4f + 0.3f * sinf(t.tugClock * 4.0f) : 0.85f;
  span(m - 0.5f, m + 0.5f, RGB{255, 255, 255}, knot);
}
// Lander: you are a yellow dot with a short tail showing which way you're going; a thrust puts a small orange
// flame under you. The ground (LED 0) is faint green. The coming gate: red outside its gap, from faint to bright
// as it nears, the gap's edges a little brighter. A passed gate fades. A crash: you're soft red for a moment.
// Gates passed show as a faint line of dots near the top, one per gate.
inline void renderLander(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  auto span = [&](float a, float b, RGB c, float v) {
    if (v <= 0) return;
    if (v > 1) v = 1;
    int i0 = (int)floorf(a), i1 = (int)ceilf(b);
    for (int i = i0; i < i1; i++) {
      if (i < 0 || i >= n) continue;
      float lo = i < a ? a : (float)i, hi = i + 1 > b ? b : (float)(i + 1), k = (hi - lo) * v;
      if (k <= 0) continue;
      uint8_t* o = px + i * 3;
      int r = o[0] + (int)(c.r * k), g = o[1] + (int)(c.g * k), bl = o[2] + (int)(c.b * k);
      o[0] = (uint8_t)(r > 255 ? 255 : r); o[1] = (uint8_t)(g > 255 ? 255 : g); o[2] = (uint8_t)(bl > 255 ? 255 : bl);
    }
  };
  if (t.lanEnd > 0 && t.lanWon) {
    float age = 4.0f - t.lanEnd, reach = age / 1.5f * n, f = t.lanEnd < 1.5f ? t.lanEnd / 1.5f : 1.0f;
    for (int i = 0; i < n && i < reach; i++) span((float)i, (float)i + 1, hsv((uint8_t)(i * 255 / (n > 1 ? n : 1)), 200), f);
    return;
  }
  float fade = t.lanEnd > 0 ? t.lanEnd / 2.5f : 1.0f;
  span(0, 1, RGB{40, 255, 60}, 0.12f * fade);
  if (!t.lanWait && t.lanEnd <= 0) {
    float lead = t.lanLead(), k = t.lanGate < lead ? 1.0f - t.lanGate / lead : 0;      // 0 far off, 1 passing now
    if (k > 0) {
      float v = 0.03f + 0.32f * k * k, a = t.lanGc - t.lanGw, b = t.lanGc + t.lanGw + 1;
      span(1, a, RGB{255, 10, 0}, v); span(b, (float)n, RGB{255, 10, 0}, v);
      span(a - 1, a, RGB{255, 60, 0}, v * 0.6f); span(b, b + 1, RGB{255, 60, 0}, v * 0.6f);
    }
  }
  if (t.lanPass > 0) {
    float v = 0.35f * t.lanPass / 0.35f, a = t.lanPassC - t.lanPassW, b = t.lanPassC + t.lanPassW + 1;
    span(1, a, RGB{255, 10, 0}, v); span(b, (float)n, RGB{255, 10, 0}, v);
  }
  for (int k = 0; k < t.lanScore && 2 * k < n / 3; k++) span((float)(n - 1 - 2 * k), (float)(n - 2 * k), RGB{40, 255, 60}, 0.1f * fade);
  RGB me = t.lanHurt > 0 ? RGB{255, 50, 20} : RGB{255, 200, 0};
  float y = t.lanY, tail = -t.lanV * 0.05f;                                         // the tail trails behind your motion
  if (tail > 3) tail = 3;
  if (tail < -3) tail = -3;
  if (fabsf(tail) > 0.3f) span(tail > 0 ? y + 1 : y + tail, tail > 0 ? y + 1 + tail : y, me, 0.25f * fade);
  if (t.lanFlame > 0) span(y - 1.5f, y, RGB{255, 90, 0}, t.lanFlame / 0.25f * 0.6f);
  span(y, y + 1, me, 0.95f * fade);
}
// Kaboom: the bucket a pale blue bar (it glows the colour of what it just caught); the bomber a faint white dot;
// each falling thing at the spot it will land, a wide faint smudge while high that shrinks to a bright dot as it
// lands. One that hits the ground: a soft orange puff spreading from where it landed. Lives at the far end.
inline void renderKaboom(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  auto span = [&](float a, float b, RGB c, float v) {
    if (v <= 0) return;
    if (v > 1) v = 1;
    int i0 = (int)floorf(a), i1 = (int)ceilf(b);
    for (int i = i0; i < i1; i++) {
      if (i < 0 || i >= n) continue;
      float lo = i < a ? a : (float)i, hi = i + 1 > b ? b : (float)(i + 1), k = (hi - lo) * v;
      if (k <= 0) continue;
      uint8_t* o = px + i * 3;
      int r = o[0] + (int)(c.r * k), g = o[1] + (int)(c.g * k), bl = o[2] + (int)(c.b * k);
      o[0] = (uint8_t)(r > 255 ? 255 : r); o[1] = (uint8_t)(g > 255 ? 255 : g); o[2] = (uint8_t)(bl > 255 ? 255 : bl);
    }
  };
  if (t.kbEnd > 0 && t.kbWon) {
    float age = 4.0f - t.kbEnd, reach = age / 1.5f * n, f = t.kbEnd < 1.5f ? t.kbEnd / 1.5f : 1.0f;
    for (int i = 0; i < n && i < reach; i++) span((float)i, (float)i + 1, hsv((uint8_t)(i * 255 / (n > 1 ? n : 1)), 200), f);
    return;
  }
  float fade = t.kbEnd > 0 ? t.kbEnd / 2.5f : 1.0f;
  if (t.kbLifeRoom()) for (int k = 0; k < t.kbLives; k++) span((float)(n - 1 - 2 * k), (float)(n - 2 * k), RGB{255, 255, 255}, 0.18f * fade);
  float h = t.kbW() * 0.5f;
  span(t.pos - h + 0.5f, t.pos + h + 0.5f, RGB{80, 160, 255}, 0.4f * fade);
  if (t.kbCatch > 0) span(t.pos - h + 0.5f, t.pos + h + 0.5f, hsv(t.kbCatchHue, 255), t.kbCatch / 0.3f * 0.7f);
  if (t.kbEnd <= 0) span(t.kbBx, t.kbBx + 1, RGB{255, 255, 255}, 0.12f);
  for (auto& d : t.kbD) if (d.live) {
    float f = d.age / d.fall; if (f > 1) f = 1;                                       // 0 just dropped, 1 landing
    float r = 3.5f * (1 - f) + 0.5f, v = 0.06f + 0.84f * f * f;
    span(d.x + 0.5f - r, d.x + 0.5f + r, hsv(d.hue, 255), v / (r * 0.8f + 0.6f));     // the smudge: wide and faint, then small
    span(d.x, d.x + 1, hsv(d.hue, 255), v * fade);
  }
  if (t.kbBoom > 0) { float k = t.kbBoom / 0.5f, r = 1 + (1 - k) * 4; span(t.kbBoomX + 0.5f - r, t.kbBoomX + 0.5f + r, RGB{255, 90, 0}, 0.6f * k); }
}
// Egg catch: the cup a pale blue bar with its top where the egg sits; each egg its own colour, going red while it's
// coming in too fast to survive the cup as it is; a smashed egg a yellow splash with bits of shell in its colour; an
// egg brought home a glow of its colour at the bottom. Lives under the floor.
inline void renderEgg(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  auto span = [&](float a, float b, RGB c, float v) {
    if (v <= 0) return;
    if (v > 1) v = 1;
    int i0 = (int)floorf(a), i1 = (int)ceilf(b);
    for (int i = i0; i < i1; i++) {
      if (i < 0 || i >= n) continue;
      float lo = i < a ? a : (float)i, hi = i + 1 > b ? b : (float)(i + 1), k = (hi - lo) * v;
      if (k <= 0) continue;
      uint8_t* o = px + i * 3;
      int r = o[0] + (int)(c.r * k), g = o[1] + (int)(c.g * k), bl = o[2] + (int)(c.b * k);
      o[0] = (uint8_t)(r > 255 ? 255 : r); o[1] = (uint8_t)(g > 255 ? 255 : g); o[2] = (uint8_t)(bl > 255 ? 255 : bl);
    }
  };
  if (t.egEnd > 0 && t.egWon) {
    float age = 4.0f - t.egEnd, reach = age / 1.5f * n, f = t.egEnd < 1.5f ? t.egEnd / 1.5f : 1.0f;
    for (int i = 0; i < n && i < reach; i++) span((float)i, (float)i + 1, RGB{255, 200, 90}, f * 0.8f);
    return;
  }
  float fade = t.egEnd > 0 ? t.egEnd / 2.5f : 1.0f;
  if (t.egLow()) for (int k = 0; k < t.egLives; k++) span((float)(2 * k), (float)(2 * k + 1), RGB{255, 255, 255}, 0.18f * fade);
  if (t.egHome > 0) span((float)t.egLow(), t.egTopMin() + t.egE(), Toy::egColour(t.egHomeCol), t.egHome / 0.8f);
  span(t.pos - t.egW(), t.pos, RGB{80, 160, 255}, 0.45f * fade);
  float e = t.egE();
  RGB col = Toy::egColour(t.egCol);
  if (t.egLive) {
    float bad = t.egRide ? 0 : t.egHit() / t.egSafe();                                // over 1: it would smash now
    bad = bad < 0.6f ? 0 : (bad - 0.6f) / 0.6f; if (bad > 1) bad = 1;
    RGB c{(uint8_t)(col.r + (255 - col.r) * bad), (uint8_t)(col.g * (1 - bad)), (uint8_t)(col.b * (1 - bad))};   // towards red
    span(t.egY, t.egY + e, c, 0.95f);
  } else if (t.egEnd <= 0 && t.egGap <= 0) {                                         // forming at the top
    float f = t.egDrip / t.egDripTime(); if (f > 1) f = 1;
    span(n - e * (0.4f + 0.6f * f), (float)n, col, 0.15f + 0.8f * f);
  }
  if (t.egSmash > 0) {
    float k = t.egSmash / 0.8f, r = 1 + (1 - k) * (2 + n / 40.0f);
    span(t.egSmashY - r, t.egSmashY + r, RGB{255, 170, 0}, 0.7f * k);
    span(t.egSmashY + r * 0.8f, t.egSmashY + r * 0.8f + 1, Toy::egColour(t.egSmashCol), k);
    span(t.egSmashY - r * 0.8f - 1, t.egSmashY - r * 0.8f, Toy::egColour(t.egSmashCol), k);
  }
}
inline void renderMusic(const Toy& t, uint8_t* px) {
  int n = t.len;
  if (t.musAge > 1.5f && t.musVol < 0.02f) {             // nothing from the app: a slow breathing dot in the middle says "listening"
    memset(px, 0, (size_t)n * 3);
    uint8_t v = (uint8_t)(18 + 14 * sinf(t.musClock * 2.0f));
    int c = n / 2;
    for (int i = c - 1; i <= c + 1; i++) if (i >= 0 && i < n) { px[i * 3] = v; px[i * 3 + 1] = v; px[i * 3 + 2] = v; }
    return;
  }
  // the glow: dim, in the chord's colour, a little brighter with the volume and while the music swells
  // (it never drops to black while music plays, unless the second dial turns the glow right off: low contrast is calmer)
  float level = (0.10f + 0.20f * t.musVol + 0.10f * (t.musSwell > 0 ? t.musSwell : 0)) * t.musGlow;
  if (t.musBeatOn) level += 0.05f * t.musGlow * expf(-t.musSinceBeat * 4.0f);   // the glow lifts a little on each beat
  if (level > 0.6f) level = 0.6f;
  const float BLEND = 14.0f;                                                                   // half-width of a chord change's cross-fade, in LEDs
  float front = t.musWipeUp ? t.musWipe * (n + 2 * BLEND) - BLEND : (1 - t.musWipe) * (n + 2 * BLEND) - BLEND;   // where the sweep has got to
  // The glow at one LED. A chord change doesn't switch colour at a hard edge: old and new cross-fade over a
  // stretch of the strip that travels along it, a little brighter in the middle of the stretch.
  auto glow = [&](int i) {
    float hueNew = t.musHue + 10.0f * sinf(i * 0.045f + t.musClock * 0.4f);                    // a slow drift along the strip
    float lv = level, mixOld = 0;
    if (t.musWipe < 1) {
      float d = t.musWipeUp ? (i - front) : (front - i);                                       // > 0: the sweep hasn't reached this LED yet
      mixOld = d >= BLEND ? 1.0f : (d <= -BLEND ? 0.0f : (d + BLEND) / (2 * BLEND));
      lv += (1.0f - fabsf(d) / BLEND > 0 ? 1.0f - fabsf(d) / BLEND : 0) * 0.12f * t.musGlow;
    }
    uint8_t v = (uint8_t)(255 * (lv > 1 ? 1 : lv));
    RGB a = hsv((uint8_t)(int)fmodf(hueNew + 512.0f, 256.0f), v);
    if (mixOld <= 0) return a;
    RGB o = hsv((uint8_t)(int)fmodf(t.musWipeFrom + 512.0f, 256.0f), v);
    return RGB{(uint8_t)(a.r + (o.r - a.r) * mixOld), (uint8_t)(a.g + (o.g - a.g) * mixOld), (uint8_t)(a.b + (o.b - a.b) * mixOld)};
  };
  for (int i = 0; i < n; i++) { RGB c = glow(i); px[i * 3] = c.r; px[i * 3 + 1] = c.g; px[i * 3 + 2] = c.b; }
  // Events sit on top of the glow, and where two overlap the brighter one wins: they are never added together.
  // Added up, a clap landing on a pulse would go near-white and jump in brightness far faster than either alone.
  auto put = [&](int i, RGB c, float v) {
    if (i < 0 || i >= n || v <= 0) return;
    RGB g = glow(i);
    uint8_t* p = px + i * 3;
    int e[3] = {(int)(c.r * v), (int)(c.g * v), (int)(c.b * v)}, base[3] = {g.r, g.g, g.b};
    for (int k = 0; k < 3; k++) {
      int have = p[k] - base[k]; if (have < 0) have = 0;                                       // the event light already on this LED
      int now = base[k] + (e[k] > have ? e[k] : have);
      p[k] = (uint8_t)(now > 255 ? 255 : now);
    }
  };
  float peak = t.musBright(), mid = (n - 1) * 0.5f;
  for (auto& q : t.parts) {
    if (!q.live) continue;
    float life = q.life > 1 ? 1 : q.life;
    // nothing snaps on: a fade-in over the first MUS_ATTACK seconds (a pulse's age is how far it has travelled)
    float age = q.kind == 1 ? fabsf(q.pos - mid) / (fabsf(q.vel) > 1 ? fabsf(q.vel) : 1) : q.vel;
    float in = age >= Toy::MUS_ATTACK ? 1.0f : age / Toy::MUS_ATTACK;
    if (q.kind == 3) { put((int)(q.pos + 0.5f), {255, 215, 150}, life * in * 0.25f); continue; }   // hat: one faint warm LED
    RGB col = hsv(q.hue, 255);
    if (q.kind == 2) col = {(uint8_t)(col.r + (255 - col.r) * 0.45f), (uint8_t)(col.g + (255 - col.g) * 0.45f), (uint8_t)(col.b + (255 - col.b) * 0.45f)};   // clap: a pastel
    float w = q.phase < 0.5f ? 0.5f : q.phase;
    float bright = (q.kind == 4 ? life * life : life) * in * peak;                             // a note fades most gently
    int a = (int)floorf(q.pos - w), b = (int)ceilf(q.pos + w);
    for (int i = a; i <= b; i++) {
      float e = 1.0f - fabsf(i - q.pos) / (w + 0.5f);
      if (e <= 0) continue;
      put(i, col, e * e * bright);                                                             // soft-edged, every kind
    }
  }
}

inline void renderPong(const Toy& t, uint8_t* px) {
  int n = t.len, hi = n - 1;
  memset(px, 0, (size_t)n * 3);
  static const RGB SIDE[2] = {{0, 110, 255}, {255, 70, 0}};   // near player blue, far player orange
  auto set = [&](int i, RGB c) { if (i >= 0 && i < n) { px[i * 3] = c.r; px[i * 3 + 1] = c.g; px[i * 3 + 2] = c.b; } };
  auto dim = [](RGB c, float f) { return RGB{(uint8_t)(c.r * f), (uint8_t)(c.g * f), (uint8_t)(c.b * f)}; };
  if (t.pongWin > 0) {                             // the winner's colour ripples over the whole strip
    RGB c = SIDE[t.pongWho];
    for (int i = 0; i < n; i++) { float v = 0.5f + 0.5f * sinf(i * 0.6f + t.pongClock * (t.pongWho ? -12.0f : 12.0f)); set(i, dim(c, v * v)); }
    return;
  }
  int zone = (int)(t.pongZone() + 0.5f);
  set(zone, dim(SIDE[0], 0.06f)); set(hi - zone, dim(SIDE[1], 0.06f));   // faint marks: how far each paddle reaches
  if (t.pongPause > 0) {                           // between points: the score, as pips counted in from each end
    int gap = n >= 60 ? 3 : 2;
    for (int sd = 0; sd < 2; sd++)
      for (int j = 0; j < t.pongScore[sd]; j++) {
        int at = 2 + j * gap; bool fresh = sd == t.pongWho && j == t.pongScore[sd] - 1 && ((int)(t.pongClock * 6)) % 2;   // the new point blinks
        RGB c = fresh ? RGB{255, 255, 255} : SIDE[sd];
        set(sd ? hi - at : at, c); if (gap == 3) set(sd ? hi - at - 1 : at + 1, c);
      }
    if (t.pongPause < 0.5f) set((int)(t.pongX + 0.5f), {120, 120, 120});   // the ball shows up just before the serve
    return;
  }
  int pw = n >= 100 ? 2 : (n >= 40 ? 1 : 0);        // paddles: a bar in the player's colour, dim while resting (open goal)
  int a = (int)(t.pos + 0.5f), b = (int)(t.pos2 + 0.5f);
  bool outA = t.pos > 0.8f, outB = t.pos2 < hi - 0.8f;
  for (int i = a - pw; i <= a; i++) set(i < 0 ? 0 : i, dim(SIDE[0], outA ? 1.0f : 0.25f));
  for (int i = b; i <= b + pw; i++) set(i > hi ? hi : i, dim(SIDE[1], outB ? 1.0f : 0.25f));
  int x = (int)(t.pongX + 0.5f);                    // the ball: white, with a short tail that grows with its speed
  int tail = (int)(fabsf(t.pongV) / (n * 0.25f)); if (tail > 6) tail = 6;
  for (int j = tail; j >= 1; j--) { uint8_t v = (uint8_t)(110 / j); int i = t.pongV > 0 ? x - j : x + j; if (i > a && i < b) set(i, {v, v, v}); }
  for (int s = 0; s < 2; s++) if (t.iceOn[s]) {       // ice shards: pale blue, two LEDs
    int ix = (int)(t.iceX[s] + 0.5f);
    set(ix, {120, 200, 255}); set(ix + (s ? 1 : -1) < 0 ? 0 : (ix + (s ? 1 : -1) > hi ? hi : ix + (s ? 1 : -1)), {30, 70, 110});
  }
  for (int s = 0; s < 2; s++) if (t.wallPushes[s] == 1 && t.pongClock - t.wallFirst[s] < 1.5f && t.iceReady[s] <= 0) set(s ? hi : 0, {60, 140, 220});   // one push in: the end glows blue
  set(x, t.pongChill > 0 ? RGB{150, 220, 255} : RGB{255, 255, 255});   // a chilled ball is pale blue
}

inline void renderPacman(const Toy& t, uint8_t* px) {
  int n = t.len;
  memset(px, 0, (size_t)n * 3);
  auto set = [&](int i, RGB c) { if (i >= 0 && i < n) { px[i * 3] = c.r; px[i * 3 + 1] = c.g; px[i * 3 + 2] = c.b; } };
  if (t.pmWin > 0) {                               // level cleared: the whole strip flashes blue and white
    bool on = ((int)(t.pmWin * 6)) % 2 == 0;
    for (int i = 0; i < n; i++) set(i, on ? RGB{30, 30, 160} : RGB{90, 90, 90});
    return;
  }
  int top = (int)(t.pmTop + 0.5f);
  for (int i = n - 1 - ((n - 1) % 2); i > top; i -= 2) set(i, {56, 56, 56});       // white dots on every other LED he hasn't reached
  bool blink = ((int)(t.pmClock * 4)) % 2 == 0;
  for (int d : t.pmDot) if (d >= 0) set(d, blink ? RGB{255, 180, 0} : RGB{0, 0, 0});   // power dots blink orange
  static const RGB GHOST[4] = {{255, 0, 0}, {176, 0, 176}, {0, 220, 220}, {255, 120, 0}};   // red, purple, cyan, orange
  // Blue ghosts stay plain blue for the run back. Once the first of them is on the last stretch before LED 0 they
  // all flash white, together.
  float flashZone = n * 0.10f; if (flashZone < 6) flashZone = 6;
  float lowest = 1e9f;
  for (const auto& g : t.ghosts) if (g.used && g.state == 1 && g.pos < lowest) lowest = g.pos;
  bool flashOn = lowest < flashZone && ((int)(t.pmClock * 8)) % 2;
  for (int gi = 0; gi < Toy::MAX_GHOSTS; gi++) {
    const auto& g = t.ghosts[gi];
    if (!g.used || g.state == 2) continue;
    RGB c = GHOST[gi];
    if (g.state == 1) c = flashOn ? RGB{200, 200, 200} : RGB{0, 0, 255};
    if (g.state == 3) c = RGB{110, 110, 150};          // eaten: a pair of pale eyes heading home
    set((int)floorf(g.pos + 0.5f), c);
  }
  if (t.pmDead > 0) {                              // Pac-Man fades and a red ring spreads from where he was caught
    int c = (int)(t.pmDeadAt + 0.5f);
    float f = t.pmDead / 1.4f;                     // 1 -> 0
    int r = (int)((1.0f - f) * 8);
    uint8_t v = (uint8_t)(255 * f);
    set(c, {v, (uint8_t)(v * 0.8f), 0});
    set(c - r, {v, 0, 0}); set(c + r, {v, 0, 0});
    return;
  }
  int i = (int)(t.pos + 0.5f);                     // Pac-Man: one yellow LED
  set(i, {255, 255, 0});
  if (t.flashGlow > 0.5f) set(i, {255, 255, 255});
}

inline void render(const Toy& t, uint8_t* px, float dt) {
  int n = t.len;
  switch (t.mode) {
    case Mode::Fireworks:  renderFireworks(t, px, dt); return;
    case Mode::Campfire:   renderCampfire(t, px); return;
    case Mode::Rain:       renderRain(t, px, dt); return;
    case Mode::Swarm:      renderSwarm(t, px, dt); return;
    case Mode::RainVsFire: renderRainVsFire(t, px, dt); return;
    case Mode::Toggle:     renderToggle(t, px); return;
    case Mode::Pacman:     renderPacman(t, px); return;
    case Mode::Beams:      renderBeams(t, px); return;
    case Mode::Pinball:    renderPinball(t, px); return;
    case Mode::Music:      renderMusic(t, px); return;
    case Mode::MusicBars:  renderBars(t, px); return;
    case Mode::Finder:     renderFinder(t, px); return;
    case Mode::Drop:       renderDrop(t, px); return;
    case Mode::Stacker:    renderStacker(t, px); return;
    case Mode::Simon:      renderSimon(t, px); return;
    case Mode::Rhythm:     renderRhythm(t, px); return;
    case Mode::Breakout:   renderBreakout(t, px); return;
    case Mode::Invaders:   renderInvaders(t, px); return;
    case Mode::Missile:    renderMissile(t, px); return;
    case Mode::Jump:       renderJump(t, px); return;
    case Mode::Tug:        renderTug(t, px); return;
    case Mode::Lander:     renderLander(t, px); return;
    case Mode::Kaboom:     renderKaboom(t, px); return;
    case Mode::Egg:        renderEgg(t, px); return;
    case Mode::Matrix:     renderMatrix(t, px); return;
    case Mode::Pong:       renderPong(t, px); return;
    case Mode::Fusion:     renderFusion(t, px); return;
    case Mode::Laser:                               // one red LED, nothing else
      memset(px, 0, (size_t)n * 3);
      { // lights every LED it crossed since the last frame, so a fast dart never skips one (and leaves nothing behind)
        int a = (int)(t.prevPos + 0.5f), b = (int)(t.pos + 0.5f);
        if (a > b) { int x = a; a = b; b = x; }
        if (b - a > 1) { if ((int)(t.prevPos + 0.5f) < (int)(t.pos + 0.5f)) a++; else b--; }   // not the LED it left
        for (int i = a; i <= b; i++) if (i >= 0 && i < n) { px[i * 3] = 255; px[i * 3 + 1] = 0; px[i * 3 + 2] = 0; }
      }
      return;
    default: break;
  }
  if (t.mode == Mode::Spring && fabsf(t.pos - t.rest()) > 0.5f) {   // the stretched band
    fade(px, n, dt, t.p.trailHalfLife);
    int a = (int)(t.rest() + 0.5f), b = (int)(t.pos + 0.5f);
    if (a > b) { int x = a; a = b; b = x; }
    float tension = fabsf(t.pos - t.rest()) / (t.center() > 0 ? t.center() : 1);
    for (int i = a; i <= b; i++) addPixel(px, n, i, {(uint8_t)(20 + 60 * tension), (uint8_t)(10 + 20 * tension), 0});
  }
  if (t.mode == Mode::Swing) addPixel(px, n, (int)(t.center() + 0.5f), {18, 18, 18});  // where it hangs from
  if (t.mode == Mode::Spring) addPixel(px, n, (int)(t.rest() + 0.5f), {18, 10, 0});   // where the band is tied
  if (t.mode == Mode::Paint && t.fadeSec > 0) fade(px, n, dt, t.fadeSec * 0.3f);       // the second dial: paint that fades
  if (t.mode != Mode::Paint) {
    float keep = powf(0.5f, dt / (t.p.trailHalfLife * t.trailMul));   // the second dial sets the tail length
    uint16_t k = (uint16_t)(keep * 256.0f);
    if (k > 256) k = 256;
    for (int i = 0; i < n * 3; i++) px[i] = (uint8_t)((px[i] * k) >> 8);
  }
  float w = t.p.headWidth;
  bool second = t.two && t.mode == Mode::Follow;
  for (int pl = 0; pl < (second ? 2 : 1); pl++) {
    float pos = pl ? t.pos2 : t.pos, prevPos = pl ? t.prevPos2 : t.prevPos;
    int hueShift = pl ? 128 : 0;                     // the second player is the opposite color
    // Draw the whole path covered since last frame so fast moves are one smooth streak.
    float lo = prevPos < pos ? prevPos : pos;
    float hi = prevPos < pos ? pos : prevPos;
    float span = hi - lo;
    int a = (int)floorf(lo - w), b = (int)ceilf(hi + w);
    for (int i = a; i <= b; i++) {
      if (i < 0 || i >= n) continue;
      float d = (i < lo) ? lo - i : (i > hi ? i - hi : 0.0f);
      float inten = 1.0f - d / w;
      if (inten <= 0) continue;
      if (span > 0.5f && d == 0.0f) {                 // streak dims toward its tail
        float fromHead = fabsf(i - pos) / span;
        inten *= 1.0f - 0.6f * fromHead;
      }
      uint8_t* q = px + i * 3;
      if (t.mode == Mode::Paint) {
        // new paint replaces old paint (no muddy mixing)
        RGB c = hsv((uint8_t)(((int)(t.hueDrift * 4.0f) + hueShift) & 0xFF), 255);
        q[0] = (uint8_t)(q[0] + (c.r - q[0]) * inten);
        q[1] = (uint8_t)(q[1] + (c.g - q[1]) * inten);
        q[2] = (uint8_t)(q[2] + (c.b - q[2]) * inten);
      } else {
        uint8_t hue = (uint8_t)((i * 256L) / (n > 1 ? n : 1) + (int)t.hueDrift + hueShift);  // color shows position
        RGB c = hsv(hue, (uint8_t)(inten * 255.0f));
        if (c.r > q[0]) q[0] = c.r;
        if (c.g > q[1]) q[1] = c.g;
        if (c.b > q[2]) q[2] = c.b;
      }
    }
  }
}

// Stretches or squeezes a frame to another strip length (nearest LED), for "same picture on every light".
// Shrinking keeps the brightest of each group of LEDs, so a single dot (the laser, a spark) stays
// fully lit and steps smoothly from LED to LED instead of flickering in and out.
inline void scaleStrip(const uint8_t* src, int srcLen, uint8_t* dst, int dstLen) {
  if (srcLen <= 0 || dstLen <= 0) return;
  for (int i = 0; i < dstLen; i++) {
    if (dstLen >= srcLen) {                       // stretching: nearest LED
      int j = (int)(((long)i * srcLen + srcLen / 2) / dstLen);
      if (j >= srcLen) j = srcLen - 1;
      memcpy(dst + i * 3, src + j * 3, 3);
      continue;
    }
    int a = (int)((long)i * srcLen / dstLen), b = (int)((long)(i + 1) * srcLen / dstLen);
    if (b <= a) b = a + 1;
    if (b > srcLen) b = srcLen;
    uint8_t r = 0, g = 0, bl = 0; int best = -1;
    for (int j = a; j < b; j++) {                 // the brightest LED in this group, colour and all
      const uint8_t* q = src + j * 3;
      int lum = q[0] + q[1] + q[2];
      if (lum > best) { best = lum; r = q[0]; g = q[1]; bl = q[2]; }
    }
    dst[i * 3] = r; dst[i * 3 + 1] = g; dst[i * 3 + 2] = bl;
  }
}

// ---------- WLED UDP realtime (DNRGB, protocol 4) ----------
// [4][timeout s][start hi][start lo][r g b]... up to 489 LEDs per packet.
const int DNRGB_MAX = 489;
const int DNRGB_PACKET = 4 + DNRGB_MAX * 3;

// Builds one packet for LEDs start..start+count-1 (count clipped to 489).
// Returns the packet size in bytes.
inline int buildDnrgb(uint8_t* out, uint8_t timeoutSec, int start, const uint8_t* px, int count) {
  if (count > DNRGB_MAX) count = DNRGB_MAX;
  if (count < 0) count = 0;
  out[0] = 4;
  out[1] = timeoutSec;
  out[2] = (uint8_t)(start >> 8);
  out[3] = (uint8_t)(start & 0xFF);
  memcpy(out + 4, px + start * 3, (size_t)count * 3);
  return 4 + count * 3;
}

}  // namespace toy
