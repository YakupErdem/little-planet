/**
 * The sound library: what is asked of ElevenLabs Sound Effects v3, word for word, and how the answers are cut.
 *
 * kind   single: one event per take   multi: several separate events in one take, cut apart afterwards   loop: seamless bed
 * keep   how many variations end up in the game (public/audio), the best ones by measurement (tools/audio/master.py)
 * Every text stays under the 450 characters the model reads.
 */
const DRY = 'isolated, dry close microphone, no music, no voices, no background noise', GAPS = 'clearly separated by silence';
export const GROUPS = {
  shot: { seconds: 3, loop: false, influence: 0.6 }, tail: { seconds: 6, loop: false, influence: 0.55 }, strike: { seconds: 3, loop: false, influence: 0.6 },
  move: { seconds: 1.6, loop: false, influence: 0.6 }, foley: { seconds: 10, loop: false, influence: 0.6 }, storm: { seconds: 14, loop: false, influence: 0.55 }, bed: { seconds: 22, loop: true, influence: 0.5 },
};
/** @type {{id:string,group:keyof GROUPS,kind:string,keep:number,bus:string,text:string[]}[]} */
export const LIBRARY = [
  // ---- weapon, first in the queue ----
  { id: 'shot', group: 'shot', kind: 'single', keep: 6, bus: 'weapon', text: [
    'Single shot of a bolt-action sporting rifle fired once outdoors in open grassy countryside, sharp powerful crack transient, rich low-end body, crisp mechanical texture, natural open-field decay rolling away, close perspective, professional field recording, isolated single event, no music, no voices, no distortion',
    'One hunting rifle shot in an open meadow, heavy punchy boom with a crisp snap in front, deep chest thump, short clean outdoor tail, recorded close to the shooter, isolated single event, no echo flutter, no voices, no distortion',
    'Single wooden-stocked sporting rifle discharge outdoors, tight explosive crack, full warm low-mid body, faint metallic action ring, air rushing away over grassland, close stereo recording, one shot only, no voices, no music',
    'One loud large-bore rifle shot in quiet farmland, thick bass impulse, bright supersonic crack, dry field with soft natural decay, professional game audio source recording, isolated single event, no voices, no clipping' ] },
  { id: 'tail', group: 'tail', kind: 'single', keep: 4, bus: 'reverb', text: [
    'Distant echo of a single rifle shot rolling across open countryside, soft low rumble spreading and fading over hills, no close crack, long natural outdoor decay, no voices, no music',
    'Far away gunshot reverberation returning from a tree line, muffled boom, diffuse airy tail slowly dying over meadows, no close transient, no voices',
    'Outdoor slapback echo of a rifle shot from distant hills, dull thud then rolling thunder-like decay, wide stereo field recording, no birds, no voices',
    'Long soft tail of a hunting shot heard from a kilometre away across a valley, low rounded boom melting into air, no voices, no music',
    'Rolling echo of one far rifle report over wide grassland, dark filtered boom, several faint overlapping reflections fading out, no voices' ] },
  { id: 'bolt', group: 'foley', kind: 'multi', keep: 4, bus: 'foley', text: [
    `Bolt-action rifle bolt being lifted and pulled back firmly, smooth heavy steel sliding in oiled rails with a solid stop, four separate repetitions ${GAPS}, ${DRY}`,
    `Bolt-action rifle bolt pushed forward and locked down, precise machined steel glide ending in a dense satisfying clack, four separate repetitions ${GAPS}, ${DRY}` ] },
  { id: 'click', group: 'foley', kind: 'multi', keep: 4, bus: 'foley', text: [
    `Small metallic clicks of a precision steel mechanism, latch, catch and spring, tight and crisp, six separate clicks ${GAPS}, ${DRY}`,
    `Steel magazine pressed into a rifle until it latches with a firm click, five separate repetitions ${GAPS}, ${DRY}` ] },
  { id: 'dry', group: 'foley', kind: 'multi', keep: 2, bus: 'foley', text: [ `Empty rifle trigger pull, single light dry firing-pin click of steel on steel, five separate repetitions ${GAPS}, ${DRY}` ] },
  { id: 'draw', group: 'foley', kind: 'multi', keep: 3, bus: 'character', text: [ `Heavy wooden rifle swung off the shoulder into the hands, leather sling creak, cotton shirt rustle, palm landing on walnut, soft metal rattle, three separate repetitions ${GAPS}, ${DRY}` ] },
  { id: 'holster', group: 'move', kind: 'single', keep: 3, bus: 'character', text: Array(4).fill('One heavy wooden rifle being slung back over the shoulder, leather strap sliding firmly across a cotton shirt, metal sling swivel clinking softly, wooden stock settling against the back with a soft low thump, close perspective, natural foley recording, dry, clearly audible, no voice, no music') },
  { id: 'inspect', group: 'foley', kind: 'multi', keep: 5, bus: 'foley', text: [
    'Extremely detailed close-mic foley of human hands slowly handling a heavy object of polished walnut wood and brushed steel, subtle skin friction, delicate mechanical movement, tiny metallic clicks, natural fabric rustle, intimate perspective, separate gentle movements with pauses, no music, no background noise',
    'Close-mic foley of a wooden rifle turned over in bare hands, palms shifting on oiled walnut, sling swivel ticking softly, sleeve brushing, separate slow movements with pauses, intimate and dry, no music, no background noise' ] },
  { id: 'wood', group: 'foley', kind: 'multi', keep: 5, bus: 'foley', text: [ `Hand and fingers landing softly on a solid walnut rifle stock, warm muted wooden knock and pat, eight separate light contacts ${GAPS}, ${DRY}` ] },
  { id: 'casing', group: 'foley', kind: 'multi', keep: 5, bus: 'foley', text: [
    `Single empty brass rifle cartridge case dropping onto packed earth and short grass, small bright metallic tink with a tiny bounce, six separate drops ${GAPS}, ${DRY}`,
    `Empty brass cartridge case falling on a stone, delicate high ringing tinkle and roll, five separate drops ${GAPS}, ${DRY}` ] },
  { id: 'cloth', group: 'foley', kind: 'multi', keep: 4, bus: 'character', text: [ `Cotton work shirt sleeve and denim moving as a man raises his arms, soft natural fabric rustle, seven separate short movements ${GAPS}, ${DRY}` ] },
  { id: 'skin', group: 'foley', kind: 'multi', keep: 4, bus: 'foley', text: [ `Bare palm sliding and re-gripping on smooth oiled wood, very soft dry skin friction, seven separate small movements ${GAPS}, ${DRY}` ] },
  // ---- targets ----
  { id: 'steel', group: 'strike', kind: 'single', keep: 6, bus: 'impact', text: [
    'A single sharp impact against a suspended steel sporting target in open countryside, rich metallic resonance, natural vibrating decay, subtle mechanical swinging, dry outdoor acoustics, no gunshot, high fidelity field recording',
    'One bullet hitting a hanging steel gong plate outdoors, bright hard clang with long shimmering ring, no gunshot, no voices, isolated single event',
    'Single heavy strike on a thick round steel plate hung on chains outside, deep bell-like clang, slow beating decay, no gunshot, isolated single event',
    'One crisp ping on a small steel plate target outdoors, tight high metallic ring fading quickly, no gunshot, isolated single event' ] },
  { id: 'plank', group: 'foley', kind: 'multi', keep: 4, bus: 'impact', text: [ `Hard single knock splitting a dry pine board, sharp woody crack with small splinters, outdoors, no gunshot, five separate impacts ${GAPS}, no voices, no music` ] },
  { id: 'ceramic', group: 'strike', kind: 'single', keep: 4, bus: 'impact', text: [
    'Terracotta clay pot shattering from one sharp hit outdoors, brittle burst, shards falling onto grass, no gunshot, isolated single event',
    'Clay disc target bursting in the air, dry brittle ceramic crack with fine fragments scattering, no gunshot, isolated single event',
    'Thin ceramic plate breaking apart from one hard strike, bright crunchy shatter and small pieces settling on soil, no gunshot, isolated single event',
    'Fired clay flower pot exploding into chunks, hollow crack then pattering shards on the ground, no gunshot, isolated single event' ] },
  { id: 'glass', group: 'strike', kind: 'single', keep: 4, bus: 'impact', text: [
    'Glass bottle shattering from one sharp hit outdoors, bright crisp burst, fine shards tinkling down onto wood and grass, no gunshot, isolated single event',
    'Old glass jar exploding from a single impact, sharp transient then delicate glittering fragments falling, dry outdoors, no gunshot',
    'Thick green wine bottle breaking apart outdoors, hollow pop and heavy glass pieces dropping on a plank, no gunshot, isolated single event',
    'Small glass bottle bursting, quick bright shatter with thin sparkling debris, dry outdoor recording, no gunshot, isolated single event' ] },
  { id: 'dirt', group: 'foley', kind: 'multi', keep: 4, bus: 'impact', text: [ `Hard object punching into dry packed soil, dull thud with spray of loose earth crumbs falling, outdoors, no gunshot, five separate impacts ${GAPS}, no voices` ] },
  { id: 'turf', group: 'foley', kind: 'multi', keep: 4, bus: 'impact', text: [ `Hard object thudding into thick meadow turf, soft muffled thump with torn grass and light debris, outdoors, no gunshot, five separate impacts ${GAPS}, no voices` ] },
  { id: 'servo', group: 'foley', kind: 'multi', keep: 4, bus: 'impact', text: [ `Old sporting range target frame flipping up on a spring hinge, wooden board with steel hinge squeak and solid stop, five separate movements ${GAPS}, outdoors, no voices, no music` ] },
  // ---- feet ----
  ...[['stepDry', 'dry meadow grass, crisp stalks bending and soft crunch'], ['stepWet', 'dense wet meadow grass after rainfall, soft vegetation compression, tiny water droplets, subtle muddy ground response'], ['stepMud', 'thick wet mud, squelch and gentle suction release'], ['stepWater', 'a shallow rain puddle, small splash with droplets settling'], ['stepGravel', 'a dry gravel path, gritty crunch of small stones']].map(([id, on]) => (
    { id, group: 'foley', kind: 'multi', keep: 6, bus: 'footsteps', text: [ `Slow heavy leather boot footsteps on ${on}, close perspective, eight separate single steps with silence between them, natural organic texture, professional outdoor foley, no music, no voices, no birds` ] })),
  { id: 'land', group: 'foley', kind: 'multi', keep: 2, bus: 'footsteps', text: [ `Man in leather boots jumping and landing with both feet on grassy ground, soft heavy thud and cloth movement, four separate landings ${GAPS}, no voices, no music` ] },
  // ---- weather and country ----
  { id: 'windSoft', group: 'bed', kind: 'loop', keep: 1, bus: 'environment', text: [ 'Gentle countryside wind over a wide open grass meadow, soft airy continuous breeze with slow natural swells, no birds, no voices, no whistling, calm field recording' ] },
  { id: 'windTrees', group: 'bed', kind: 'loop', keep: 1, bus: 'environment', text: [ 'Strong wind blowing through large leafy trees, dense rustling foliage in heavy gusts, continuous, no birds, no rain, no voices, field recording' ] },
  { id: 'leaves', group: 'bed', kind: 'loop', keep: 1, bus: 'environment', text: [ 'Light breeze in the crown of one oak tree, delicate leaf rustle, close, continuous, no birds, no voices' ] },
  { id: 'pines', group: 'bed', kind: 'loop', keep: 1, bus: 'environment', text: [ 'Soft wind sighing through pine needles, smooth breathy hush, continuous, no birds, no voices' ] },
  { id: 'rainGrass', group: 'bed', kind: 'loop', keep: 1, bus: 'weather', text: [ 'Steady rain falling on meadow grass and leaves, soft dense patter on vegetation, wide stereo, continuous, no thunder, no wind, no voices' ] },
  { id: 'rainHeavy', group: 'bed', kind: 'loop', keep: 1, bus: 'weather', text: [ 'Heavy downpour in open countryside, thick roaring rain on soaked ground and puddles, continuous, no thunder, no voices' ] },
  { id: 'rainWood', group: 'bed', kind: 'loop', keep: 1, bus: 'weather', text: [ 'Rain drumming on old wooden shingles and porch boards, warm hollow taps, close, continuous, no thunder, no voices' ] },
  { id: 'rainMetal', group: 'bed', kind: 'loop', keep: 1, bus: 'weather', text: [ 'Rain drops hitting a painted sheet metal tractor hood, bright irregular pings and taps, close, continuous, no thunder, no voices' ] },
  { id: 'drips', group: 'bed', kind: 'loop', keep: 1, bus: 'weather', text: [ 'Water dripping from wet tree leaves after rain has stopped, sparse random drops on grass and puddles, quiet, continuous, no birds, no voices' ] },
  { id: 'thunder', group: 'storm', kind: 'single', keep: 4, bus: 'weather', text: [
    'Distant thunder rolling over open countryside, deep low rumble slowly building and fading, no rain, no voices',
    'Far thunderstorm, one long soft rumble travelling across the horizon, dark and wide, no rain, no voices',
    'One nearby thunderclap outdoors, tearing crack then heavy rolling rumble fading over fields, no rain, no voices',
    'Medium distance thunder strike, dull boom followed by long uneven rolling decay over hills, no rain, no voices' ] },
  { id: 'birds', group: 'bed', kind: 'loop', keep: 1, bus: 'environment', text: [ 'Songbirds in a sunny meadow on a calm morning, several species at different distances, sparse and natural, no wind, no water, no voices, field recording' ] },
  { id: 'insects', group: 'bed', kind: 'loop', keep: 1, bus: 'environment', text: [ 'Summer meadow grasshoppers and soft insect buzz in the grass, warm afternoon, delicate, continuous, no birds, no voices' ] },
  { id: 'night', group: 'bed', kind: 'loop', keep: 1, bus: 'environment', text: [ 'Field crickets at night in quiet countryside, gentle steady chirping near and far, no frogs, no voices' ] },
  { id: 'country', group: 'bed', kind: 'loop', keep: 1, bus: 'environment', text: [ 'Quiet rural countryside ambience in the daytime, faint distant birds, light air, very calm farmland, no traffic, no voices, no music' ] },
  { id: 'laundry', group: 'bed', kind: 'loop', keep: 1, bus: 'environment', text: [ 'Cotton sheets on a washing line flapping gently in the breeze, soft fabric billows and snaps, close, continuous, no birds, no voices' ] },
  // single birds, placed in the trees
  ...[['robin', 'American robin song phrases, clear liquid caroling'], ['cardinal', 'Northern cardinal whistled song, bright sliding notes'], ['sparrow', 'song sparrow short varied trills'], ['chickadee', 'black-capped chickadee calls, two-note whistle and chick-a-dee'], ['dove', 'mourning dove slow soft cooing'], ['crow', 'American crow, two or three caws in the distance'], ['meadowlark', 'eastern meadowlark clear flute-like whistle'], ['owl', 'great horned owl low hooting at night']].map(([id, what]) => (
    { id, group: 'foley', kind: 'multi', keep: 3, bus: 'environment', text: [ `One ${what}, a single bird, three separate phrases with silence between them, outdoors, no other birds, no wind, no voices` ] })),
  { id: 'bee', group: 'foley', kind: 'multi', keep: 2, bus: 'environment', text: [ 'A single bumblebee flying past close to the ear, soft low buzz approaching and leaving, twice with silence between, no other sounds' ] },
  { id: 'breath', group: 'foley', kind: 'multi', keep: 4, bus: 'character', text: [ 'Man breathing through the nose and mouth after light running, calm natural breaths, close, four separate breath cycles, no voice, no moaning, no background noise' ] },
  // ---- the machine ----
  { id: 'engineIdle', group: 'bed', kind: 'loop', keep: 1, bus: 'machine', text: [ 'Old single-cylinder riding lawn mower engine idling slowly and evenly, warm steady putter, close, constant speed, no blades, no voices' ] },
  { id: 'engineRun', group: 'bed', kind: 'loop', keep: 1, bus: 'machine', text: [ 'Vintage single-cylinder riding lawn mower engine at constant full working speed, firm throaty drone, close, perfectly steady, no revving, no voices' ] },
  { id: 'deckWhirr', group: 'bed', kind: 'loop', keep: 1, bus: 'machine', text: [ 'Steel mower deck blades spinning steadily, hollow whirring air rush, constant speed, no engine, no voices' ] },
  { id: 'cutting', group: 'bed', kind: 'loop', keep: 1, bus: 'machine', text: [ 'Thick grass being chopped by a mower deck, soft dense shredding and clippings hitting sheet metal, continuous, no engine, no voices' ] },
  { id: 'rollGrass', group: 'bed', kind: 'loop', keep: 1, bus: 'machine', text: [ 'Rubber tyres rolling slowly over grass and soft soil, muted rumble, slight creak of a steel frame, continuous, no engine, no voices' ] },
  { id: 'rollGravel', group: 'bed', kind: 'loop', keep: 1, bus: 'machine', text: [ 'Rubber tyres rolling slowly over loose gravel, crunching small stones, continuous, no engine, no voices' ] },
  { id: 'engineStart', group: 'tail', kind: 'single', keep: 1, bus: 'machine', text: [ 'Old riding lawn mower starting, electric starter cranks briefly, single-cylinder engine catches and settles into an even idle, close, no voices' ] },
  { id: 'engineStop', group: 'shot', kind: 'single', keep: 1, bus: 'machine', text: [ 'Old single-cylinder lawn mower engine switched off, idle sputters, slows down and stops with a final shudder, close, no voices' ] },
  { id: 'rattle', group: 'foley', kind: 'multi', keep: 4, bus: 'machine', text: [ `Riding mower chassis jolting over a bump, sheet metal and steel frame rattle with a dull thump, no engine, five separate jolts ${GAPS}, no voices` ] },
  { id: 'seat', group: 'foley', kind: 'multi', keep: 4, bus: 'character', text: [ `Man sitting down on a sprung vinyl tractor seat, spring creak and soft cushion compression, four separate times ${GAPS}, no engine, no voices` ] },
  { id: 'plate', group: 'foley', kind: 'multi', keep: 3, bus: 'character', text: [ `Leather boot stepping on a ribbed steel footplate, short dull metallic thunk, five separate steps ${GAPS}, no engine, no voices` ] },
  // ---- small things around the range and the porch ----
  { id: 'chimes', group: 'bed', kind: 'loop', keep: 1, bus: 'environment', text: [ 'Metal tube wind chimes on a wooden porch in a light breeze, soft sparse gentle tones with quiet pauses, no birds, no wind noise, no voices, no music' ] },
  { id: 'rail', group: 'bed', kind: 'loop', keep: 1, bus: 'impact', text: [ 'Small steel trolley wheels rolling steadily along a metal rail, light rattle and hum, constant speed, close, no motor, no voices' ] },
  { id: 'stone', group: 'foley', kind: 'multi', keep: 4, bus: 'impact', text: [ `Hard sharp chip striking a field stone outdoors, dry crack of rock with tiny grit falling, no gunshot, five separate impacts ${GAPS}, no voices` ] },
  { id: 'paper', group: 'foley', kind: 'multi', keep: 3, bus: 'impact', text: [ `Stiff cardboard target on a wooden frame punched through once, short dry papery snap and light wood knock, no gunshot, five separate hits ${GAPS}, no voices` ] },
  { id: 'splash', group: 'foley', kind: 'multi', keep: 3, bus: 'impact', text: [ `Small stone hitting shallow pond water, quick plunk and fine droplets, five separate splashes ${GAPS}, no voices` ] },
  { id: 'bell', group: 'foley', kind: 'multi', keep: 2, bus: 'impact', text: [ `Small brass counter bell struck once, clean bright ding ringing out, four separate strikes ${GAPS}, no voices, no music` ] },
  { id: 'tick', group: 'foley', kind: 'multi', keep: 3, bus: 'impact', text: [ `Single small hardwood block click, short dry wooden tick, seven separate clicks ${GAPS}, no voices, no music` ] },
  { id: 'shards', group: 'foley', kind: 'multi', keep: 4, bus: 'impact', text: [ `Few small pieces of broken glass dropping on packed soil and grass, delicate short tinkles, seven separate drops ${GAPS}, no voices` ] },
  { id: 'sherds', group: 'foley', kind: 'multi', keep: 4, bus: 'impact', text: [ `Few small pieces of broken terracotta pottery dropping on packed soil, dull short ceramic clicks, seven separate drops ${GAPS}, no voices` ] },
  { id: 'housesparrow', group: 'foley', kind: 'multi', keep: 3, bus: 'environment', text: [ 'One house sparrow chirping, simple short cheerful chirps, a single bird, three separate phrases with silence between them, outdoors, no other birds, no wind, no voices' ] },
];
// second helpings where the first take held too few usable events
const MORE = {
  casing: ['Empty brass rifle cartridge cases dropped one at a time on a hard dirt path, light bright brass tink with one small bounce each, eight drops one second apart, isolated, dry close microphone, no music, no voices', 'Single brass shell casing landing on short dry grass and gravel, soft metallic clink, eight drops one second apart, isolated, dry close microphone, no music, no voices'],
  plank: ['Dry pine board struck and cracked by a hard projectile, short sharp woody smack, eight impacts one second apart, isolated, dry outdoors, no gunshot, no voices', 'Thick wooden plank target hit hard once, deep dry knock with splintering edge, eight impacts one second apart, isolated, no gunshot, no voices'],
  servo: ['Wooden target board flipping upright on a steel spring hinge, quick swing and firm wooden clack at the stop, six movements one and a half seconds apart, isolated, close, no voices', 'Small steel lever mechanism raising a target, short ratchet, spring twang and solid clunk, six movements one and a half seconds apart, isolated, close, no voices'],
  stone: ['Small hard pebble striking a boulder at high speed, sharp dry rock crack, eight impacts one second apart, isolated, outdoors, no gunshot, no voices'],
  splash: ['Pebble dropped into shallow pond water, small round plop and droplets, eight splashes one second apart, isolated, no voices'],
  bell: ['Small brass desk bell, single clear ding each time, four strikes two seconds apart, isolated, no voices, no music'],
  shards: ['Tiny glass fragments falling on soil, delicate crisp tinkle, eight separate small drops one second apart, isolated, dry, no voices'],
  skin: ['Dry hands rubbing and re-gripping a smooth wooden handle, close detailed skin friction, eight short separate rubs one second apart, isolated, very quiet room, no voices'],
  cloth: ['Cotton canvas jacket sleeve moving, short crisp natural fabric rustles, eight separate movements one second apart, isolated, close microphone, very quiet room, no voices'],
  sparrow: ['Song sparrow singing in a hedge, two clear notes then a short buzzy trill, one bird, repeated four times with pauses, close and clean, no other birds, no wind, no voices'],
  chickadee: ['Black-capped chickadee calling chick-a-dee-dee-dee and a clear two-note fee-bee, one bird, repeated four times with pauses, close and clean, no other birds, no wind'],
  meadowlark: ['Eastern meadowlark singing, three to five pure slurred descending whistles, one bird, repeated four times with pauses, close and clean, no other birds, no wind'],
  robin: ['American robin singing at dawn, short rising and falling liquid phrases, one bird, repeated four times with pauses, close and clean, no other birds, no wind'],
  cardinal: ['Northern cardinal singing, repeated bright downward slurred whistles, one bird, repeated three times with pauses, close and clean, no other birds, no wind'],
  owl: ['Great horned owl hooting at night, deep soft five-note hoot, one bird, repeated twice with a long pause, close and clean, no other birds, no wind'],
};
for (const l of LIBRARY) if (MORE[l.id]) l.text.push(...MORE[l.id]);
/** Published price of eleven_text_to_sound_v3 when a length is given (docs, December 2026): credits per second. The account was billed 1.67 per second in the web studio. */
export const CREDITS_PER_SECOND = 40;
