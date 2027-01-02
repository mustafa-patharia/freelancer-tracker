// Illustrations drawn in code: flat geometric animals, each shape split into tonal blocks.
// Detail comes from shades and overlapping parts, never from decoration on top. Sizes step by the golden ratio.
// Colours are the ink, lime and silver shades from global.css; every drawing shares one 1024 grid.
import { groundTiles } from './patterns';

const ink = { 200: '#7E8C8A', 300: '#526462', 400: '#38504F', 500: '#243837', 600: '#1D2D2C' };
const lime = { 300: '#C9FA9B', 500: '#B1FA63', 600: '#92D352', 700: '#73AC43', 800: '#558331' };
const silver = { 300: '#E2E2E2', 500: '#D1D1D1', 600: '#B0B0B0' };
const white = '#FFFFFF';

/** Gunmetal shapes vanish on a dark card, so there each one is drawn two shades lighter. The shapes, lime and silver stay as they are. */
const lighter: Record<string, string> = { [ink[600]]: ink[400], [ink[500]]: ink[300], [ink[400]]: ink[200], [ink[300]]: ink[200] };
export const onDarkArt = (xml: string) => xml.replace(/#[0-9A-F]{6}/g, color => lighter[color] ?? color);

const p = (fill: string, d: string, clip?: string) => `<path d="${d}" fill="${fill}"${clip ? ` clip-path="url(#${clip})"` : ''}/>`;
const c = (fill: string, x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const r = (fill: string, x: number, y: number, w: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const clip = (id: string, d: string) => `<defs><clipPath id="${id}"><path d="${d}"/></clipPath></defs>`;
const eye = (x: number, y: number, size: number, ring = ink[200]) => c(ring, x, y, size) + c(white, x, y, size * 0.75) + c(ink[600], x, y, size * 0.45);
/** A disc in two tones, light on the left. */
const disc = (left: string, right: string, x: number, y: number, size: number) => c(left, x, y, size) + p(right, `M${x} ${y - size}a${size} ${size} 0 0 1 0 ${size * 2}z`);
/** Where two circles overlap, in its own shade. */
const overlap = (id: string, fill: string, [x, y, size]: number[], [x2, y2, size2]: number[]) => `<defs><clipPath id="${id}"><circle cx="${x2}" cy="${y2}" r="${size2}"/></clipPath></defs><circle cx="${x}" cy="${y}" r="${size}" fill="${fill}" clip-path="url(#${id})"/>`;
const svg = (viewBox: string, ...shapes: string[]) => ({ viewBox, xml: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${shapes.join('')}</svg>` });

const toucan = svg('170 226 684 556',
  p(ink[600], 'M320 640h13v115h16a14 14 0 0 1 14 14h-43zM452 660h13v95h16a14 14 0 0 1 14 14h-43z'),
  p(ink[500], 'M404 303a66 65 0 0 1 66-65h98v278a163 164 0 0 1-288 104L404 420z'),
  p(ink[600], 'M568 472 362 674a163 164 0 0 1-82-54L404 420v-60z'),
  p(silver[500], 'M568 238h-70a68 68 0 0 0-68 72c0 30 10 50 28 66l110 96z'),
  p(silver[600], 'M568 238h-62a67.500 67.500 0 0 0 0 135h62z'), eye(505, 302, 38),
  r(lime[500], 568, 238, 80, 90), r(lime[600], 568, 328, 80, 45), p(lime[300], 'M648 238h32c50 0 84 16 112 58H648z'),
  r(lime[600], 648, 296, 112, 32), r(lime[800], 648, 328, 112, 45), p(ink[500], 'M760 296h46c24 24 34 50 36 77h-82z'), p(lime[700], 'M760 262c18 8 34 20 46 34h-46z'),
  p(ink[400], 'M182 634C260 520 340 440 410 418c40-8 66 24 66 62 0 90-110 140-294 154z'),
  p(ink[500], 'M182 634l140-92 94 28c-50 40-130 58-234 64z'),
  p(silver[500], 'M182 634C260 520 340 440 410 418h18C400 490 290 570 182 634z'),
  p(lime[300], 'M182 634C290 570 400 490 428 418c8 2 16 6 22 12C420 510 300 590 182 634z'),
  p(lime[600], 'M182 634 280 568 326 606c-42 16-90 24-144 28z'),
  p(silver[600], 'M534 500c10 60-10 122-66 122-20 0-32-8-40-17z'),
);

const giraffe = svg('352 100 330 818',
  clip('hide', 'M420 268h57v222l115 82c38 18 53 48 53 83v45H420l-24-68c-12-32-4-62 24-142z'),
  p(ink[600], 'M396 632l24 134h18l22-76zM530 690c14 36 30 58 53 76h18v-76z'),
  r(ink[600], 420, 760, 18, 150), r(ink[600], 583, 760, 18, 150),
  c(ink[500], 423, 126, 17), c(ink[500], 474, 126, 17), r(ink[500], 419, 136, 9, 44), r(ink[500], 470, 136, 9, 44),
  p(silver[600], 'M476 170h58c0 24-14 40-38 40h-20z'), p(ink[500], 'M480 177h38c0 12-8 20-20 20h-18z'),
  p(silver[300], 'M410 177h60a34 34 0 0 1 33 44c0 32-22 52-60 52h-24c-36 0-62-18-62-50 0-28 22-46 53-46z'),
  p(silver[500], 'M440 177h30a34 34 0 0 1 33 44c0 32-22 52-60 52h-20c30-30 38-60 17-96z'), c(ink[200], 386, 218, 10), eye(456, 210, 22),
  `<g clip-path="url(#hide)">${r(lime[500], 380, 260, 100, 240)}${r(lime[600], 448, 260, 40, 240)}${r(silver[300], 380, 480, 110, 240)}${p(lime[300], 'M477 480 660 600 575 640 490 700V480z')}${p(lime[600], 'M490 700 575 640h80v70z')}${p(silver[500], 'M580 560h80v90h-85z')}${p(lime[500], 'M380 600 440 690H380z')}
  ${c(ink[500], 462, 336, 17)}${c(ink[500], 434, 402, 22)}${c(ink[400], 476, 454, 18)}${c(ink[500], 446, 546, 32)}${c(ink[500], 556, 562, 34)}${c(ink[400], 398, 598, 16)}${c(ink[400], 450, 622, 20)}${c(ink[500], 512, 650, 22)}${c(ink[500], 628, 606, 20)}</g>`,
  p(silver[300], 'M424 690h66l-14 76h-18z'), p(silver[500], 'M456 690h34l-14 76h-9z'), r(ink[500], 458, 760, 18, 150),
  p(lime[600], 'M572 630h73v136h-18c-36-28-56-72-55-136z'), p(lime[700], 'M604 630h41v136h-18c-14-40-22-84-23-136z'), c(ink[500], 630, 680, 17), r(ink[500], 627, 760, 18, 150),
);

const owl = svg('200 166 624 728',
  clip('right', 'M512 0h512v1024H512z'), `<defs><clipPath id="low"><path d="M0 600h1024v424H0z"/></clipPath></defs>`,
  p(ink[600], 'M420 800v64h-44v20h64a16 16 0 0 0 16-16v-68zM604 800v64h44v20h-64a16 16 0 0 1-16-16v-68z'),
  p(ink[500], 'M286 176 430 256h164l144-80v424a226 226 0 0 1-452 0z'), p(ink[600], 'M512 256h82l144-80v424a226 226 0 0 1-226 226z'),
  p(ink[300], 'M286 176 430 256 286 300zM738 176 594 256l144 44z'),
  p(lime[500], 'M286 440C196 520 180 660 262 790 330 690 340 560 286 440z'), p(lime[700], 'M286 440C196 520 180 660 262 790 330 690 340 560 286 440z', 'low'),
  p(silver[500], 'M738 440c90 80 106 220 24 350-68-100-78-230-24-350z'), p(ink[200], 'M738 440c90 80 106 220 24 350-68-100-78-230-24-350z', 'low'),
  disc(silver[300], silver[600], 404, 372, 108), disc(silver[500], silver[600], 620, 372, 108), eye(404, 372, 72), eye(620, 372, 72),
  p(lime[300], 'M512 392 464 440 512 512z'), p(lime[600], 'M512 392 560 440 512 512z'),
  p(silver[300], 'M384 556h128v228a128 128 0 0 1-128-128z'), p(silver[500], 'M512 556h128v100a128 128 0 0 1-128 128z'),
  p(lime[500], 'M384 656h128v128a128 128 0 0 1-128-128z'), p(lime[700], 'M640 656H512v128a128 128 0 0 0 128-128z'),
  p(lime[500], 'M310 208 386 250 310 270z'), p(lime[700], 'M714 208 638 250 714 270z'),
);

const elephant = svg('94 208 854 618',
  clip('body', 'M150 560a200 200 0 0 1 200-200h270v300H150z'), '<defs><clipPath id="head"><circle cx="650" cy="452" r="152"/></clipPath></defs>', clip('ear', 'M600 330v270a176 176 0 0 1-176-176v-94z'),
  p(ink[600], 'M150 520 104 640h24l30-70z'), r(ink[600], 236, 620, 92, 196), r(ink[600], 486, 620, 92, 196),
  `<g clip-path="url(#body)">${r(ink[300], 150, 360, 470, 300)}${p(ink[400], 'M150 360h200v100L150 660zM350 660 620 390v270z')}${p(ink[500], 'M150 640V480a160 160 0 0 1 160 160z')}</g>`,
  r(ink[400], 150, 640, 104, 176), r(ink[300], 400, 640, 104, 176), p(lime[500], 'M150 784h104v32H150zM400 784h104v32H400z'), p(lime[700], 'M254 784h74v32h-74zM504 784h74v32h-74z'),
  p(ink[300], 'M722 452h80v200a34 34 0 0 0 68 0v-36h68v36a102 102 0 0 1-204 0z'), r(ink[200], 734, 560, 68, 68), r(lime[500], 870, 616, 68, 32),
  `<g clip-path="url(#head)">${r(ink[300], 490, 290, 330, 330)}${r(ink[200], 650, 290, 160, 162)}</g>`,
  p(silver[300], 'M700 562c10 60 50 96 112 96v-30c-40-4-62-28-66-74z'), p(white, 'M746 554c4 46 26 70 66 74v-20c-26-6-40-26-44-60z'),
  `<g clip-path="url(#ear)">${r(silver[500], 420, 330, 180, 280)}${p(silver[600], 'M600 330v270L424 424z')}${p(lime[600], 'M600 440v160a176 176 0 0 1-100-32z')}</g>`, eye(700, 420, 36, ink[400]),
  r(ink[600], 291, 318, 10, 44), r(ink[600], 325, 318, 10, 44),
  p(lime[500], 'M196 250 250 262h146a78 78 0 0 1-78 70 90 90 0 0 1-84-46z'), p(lime[700], 'M240 262h90a62 62 0 0 1-62 46z'),
  p(ink[500], 'M416 240 464 262h-46z'), c(lime[600], 376, 262, 44), p(lime[300], 'M332 262a44 44 0 0 1 44-44v44z'), eye(386, 250, 14, white),
  r(lime[500], 316, 360, 104, 130), r(lime[700], 368, 360, 52, 130), r(ink[500], 316, 449, 52, 55), r(ink[600], 368, 449, 52, 55),
);

const pig = svg('150 212 720 598',
  clip('trunk', 'M230 540a180 180 0 0 1 180-180h170a180 180 0 0 1 0 360H410a180 180 0 0 1-180-180z'),
  `<path d="M238 520c-60 6-76-54-34-58s34 46-22 40" fill="none" stroke="${ink[400]}" stroke-width="14"/>`,
  disc(lime[500], lime[600], 480, 286, 64), c(white, 480, 286, 40), p(lime[300], 'M480 246a40 40 0 0 1 0 80z'),
  r(ink[600], 372, 690, 62, 110), r(ink[600], 604, 690, 62, 110),
  `<g clip-path="url(#trunk)">${r(silver[500], 230, 360, 180, 180)}${r(silver[600], 230, 540, 180, 180)}${r(silver[300], 410, 360, 360, 180)}${r(silver[500], 410, 540, 360, 180)}${p(lime[600], 'M410 720V540a180 180 0 0 1 180 180z')}${p(lime[500], 'M230 540a180 180 0 0 1 180-180v180z')}</g>`,
  r(ink[400], 300, 690, 72, 110), r(ink[400], 532, 690, 72, 110), r(ink[600], 300, 776, 72, 24), r(ink[600], 532, 776, 72, 24), r(ink[500], 416, 360, 128, 16),
  p(ink[500], 'M616 402V300l104 70z'), disc(silver[500], silver[300], 690, 490, 111), p(ink[400], 'M640 396v-96l100 80z'),
  p(lime[600], 'M760 450h60a40 40 0 0 1 40 40v40h-100z'), p(lime[700], 'M760 530h100a40 40 0 0 1-40 40h-60z'), c(ink[500], 796, 506, 9), c(ink[500], 832, 506, 9), eye(700, 456, 26), p(ink[400], 'M690 560h64a32 32 0 0 1-64 0z'),
  p(lime[500], 'M656 386v-46l42 32z'),
);

const beaver = svg('118 248 772 582',
  p(lime[700], 'M330 780c-130 20-210-50-200-150 90-30 170 10 200 80z'), p(lime[800], 'M330 780c-80 12-140-10-172-54l172-16z'),
  p(ink[400], 'M300 820V570a140 140 0 0 1 140-140v390z'), p(ink[500], 'M440 430a140 140 0 0 1 140 140v250H440z'),
  p(silver[500], 'M360 820V660a80 80 0 0 1 80-80v240z'), p(silver[600], 'M440 580a80 80 0 0 1 80 80v160h-80z'),
  p(ink[600], 'M310 500h260a130 130 0 0 1-260 0z'),
  c(ink[500], 336, 304, 44), c(ink[500], 544, 304, 44), c(lime[600], 336, 304, 22), c(lime[600], 544, 304, 22),
  p(ink[300], 'M310 290h130v320a130 130 0 0 1-130-130z'), p(ink[400], 'M440 290h130v190a130 130 0 0 1-130 130z'), eye(384, 384, 36), eye(496, 384, 36),
  r(white, 414, 520, 25, 46), r(silver[300], 441, 520, 25, 46), c(silver[300], 402, 486, 42), c(silver[500], 478, 486, 42), p(ink[600], 'M404 440h72l-36 42z'),
  r(lime[500], 636, 710, 110, 110), p(lime[600], 'M746 710v110H636z'), r(silver[500], 760, 710, 110, 110), p(silver[600], 'M870 710v110H760z'), r(ink[400], 698, 586, 110, 110), p(ink[500], 'M808 586v110H698z'), p(lime[300], 'M698 572 753 480v92z'), p(lime[600], 'M753 480 808 572h-55z'),
  p(ink[300], 'M548 620h136a28 28 0 0 1 0 56H548z'), p(ink[400], 'M380 700h80a28 28 0 0 1 0 56h-80z'), r(ink[600], 300, 796, 116, 24), r(ink[600], 464, 796, 116, 24),
);

const dachshund = svg('108 300 822 440',
  p(ink[600], 'M196 480 118 330h34l96 130z'), r(ink[600], 306, 610, 56, 116), r(ink[600], 620, 610, 56, 116),
  p(ink[400], 'M180 540a90 90 0 0 1 90-90h135v180H270a90 90 0 0 1-90-90z'), r(lime[500], 405, 450, 140, 111), r(lime[700], 405, 561, 140, 69), r(ink[300], 545, 450, 115, 180), p(ink[400], 'M545 630l115-180v180z'),
  p(lime[600], 'M405 450a90 90 0 0 1 0 180z'), p(ink[400], 'M660 630V400h110v120a110 110 0 0 1-110 110z'),
  r(ink[400], 236, 600, 60, 126), r(ink[300], 556, 600, 60, 126), p(lime[600], 'M236 702h76v24h-76zM556 702h76v24h-76z'),
  p(ink[300], 'M650 400a90 90 0 0 1 90-90h50v170H650z'), p(ink[200], 'M740 310h40a80 80 0 0 1 80 80H740z'), p(ink[300], 'M740 390h140a40 40 0 0 1 40 40v10a40 40 0 0 1-40 40H740z'), p(silver[500], 'M780 440h140a40 40 0 0 1-40 40H780z'), p(ink[600], 'M876 388h14a30 30 0 0 1 30 30v10h-44z'), eye(784, 372, 26),
  p(ink[600], 'M650 350h80v120a50 50 0 0 1-80 40z'), p(ink[500], 'M650 350h80L650 470z'), r(lime[500], 654, 526, 112, 22), c(lime[700], 744, 560, 18),
  p(ink[300], 'M180 540a90 90 0 0 1 90-90h135a111 111 0 0 1-111 111H182z'),
);

const cat = svg('290 226 500 604',
  p(ink[400], 'M660 660V440a52 52 0 0 1 104 0v180a120 120 0 0 1-104 118z'), p(lime[500], 'M660 440a52 52 0 0 1 104 0v14H660z'), p(lime[700], 'M712 388a52 52 0 0 1 52 52v14h-52z'),
  p(silver[300], 'M330 820V660a182 182 0 0 1 182-182v342z'), p(silver[500], 'M512 478a182 182 0 0 1 182 182v160H512z'), p(silver[600], 'M694 820V660l-110 160z'),
  p(ink[500], 'M316 240 420 310h92v292a196 180 0 0 1-196-180z'), p(ink[600], 'M708 240 604 310h-92v292a196 180 0 0 0 196-180z'), p(lime[500], 'M342 288l62 42-62 42z'), p(lime[700], 'M682 288l-62 42 62 42z'),
  p(silver[300], 'M512 460a70 58 0 0 0 0 116 70 58 0 0 1-70-58 70 58 0 0 1 70-58z'), p(silver[300], 'M442 520a70 60 0 0 1 70-60v122a70 62 0 0 1-70-62z'), p(silver[500], 'M582 520a70 60 0 0 0-70-60v122a70 62 0 0 0 70-62z'),
  eye(426, 420, 42), eye(598, 420, 42), p(lime[600], 'M486 478h52l-26 32z'), r(ink[300], 508, 508, 8, 30),
  r(lime[600], 392, 596, 120, 26), r(lime[700], 512, 596, 120, 26),
  disc(lime[500], lime[600], 512, 716, 82), c(white, 512, 716, 54), p(lime[300], 'M512 662a54 54 0 0 1 0 108z'),
  p(ink[400], 'M330 690h84a34 34 0 0 1 0 68h-84z'), p(ink[500], 'M694 690h-84a34 34 0 0 0 0 68h84z'), p(ink[400], 'M360 788h76a32 32 0 0 1 32 32H360z'), p(ink[500], 'M664 788h-76a32 32 0 0 0-32 32h108z'),
  p(ink[500], 'M712 454h52v166a120 120 0 0 1-52 96z'),
);

const pelican = svg('128 166 790 676',
  p(lime[700], 'M340 730h16v88h24a14 14 0 0 1 14 14h-54zM452 730h16v88h24a14 14 0 0 1 14 14h-54z'),
  p(white, 'M664 176h112l44 44v170H664z'), p(silver[300], 'M664 176h112l44 44v170H664z'), p(silver[600], 'M776 176v44h44z'), r(ink[300], 688, 222, 70, 12), r(ink[200], 688, 250, 108, 12), r(ink[200], 688, 278, 108, 12),
  p(silver[500], 'M230 560h330v30a165 165 0 0 1-165 165C300 755 240 680 230 560z'), p(silver[600], 'M560 560v30a165 165 0 0 1-165 165z'),
  p(silver[300], 'M452 310a96 96 0 0 1 96-96h52v154h-40v196H452z'), p(silver[500], 'M560 368v196h-54V400z'),
  p(ink[500], 'M138 690C200 560 280 480 400 480c60 0 96 40 90 90-10 90-160 120-352 120z'), p(ink[400], 'M138 690C200 560 280 480 400 480c-20 100-130 170-262 210z'), p(lime[600], 'M138 690l120-88 60 74c-50 10-110 14-180 14z'), p(lime[300], 'M138 690l120-88 20 34z'),
  p(ink[600], 'M452 290c0-50 40-86 96-86h30v24c-60 0-90 20-126 62z'),
  p(lime[500], 'M600 338h280c-10 120-90 190-170 190-66 0-110-70-110-190z'), p(lime[300], 'M600 338h120v190c-76 4-120-64-120-190z'), p(lime[600], 'M800 338h80c-10 90-60 150-110 176z'),
  p(lime[700], 'M600 290h270a38 38 0 0 1 38 38v40h-28v-30H600z'), p(ink[500], 'M850 290h20a38 38 0 0 1 38 38v40h-28v-30h-30z'), eye(552, 290, 34),
  p(lime[700], 'M740 338h16v176l-16 10zM780 338h16v142l-16 22z'),
);

const squirrel = svg('166 226 644 604',
  p(lime[600], 'M180 420a150 150 0 0 1 300 0v70h-96v-64a54 54 0 0 0-108 0v204c0 56 44 96 124 100v90C260 814 180 740 180 620z'), p(lime[300], 'M180 420a150 150 0 0 1 150-150v102a54 54 0 0 0-54 54v74h-96z'), p(lime[500], 'M330 270a150 150 0 0 1 150 150v70h-96v-64a54 54 0 0 0-54-54z'), p(lime[700], 'M180 640h97c6 52 50 86 123 90v90C270 814 186 750 180 640z'),
  p(ink[400], 'M380 820V620a140 140 0 0 1 140-140v340z'), p(ink[300], 'M520 480a140 140 0 0 1 140 140c0 60-20 100-60 130l-80 70z'), p(silver[500], 'M560 520c70 20 100 60 100 110 0 60-30 100-80 120-40-70-46-150-20-230z'),
  p(ink[500], 'M512 380 526 240l78 92z'), p(ink[400], 'M480 430a100 100 0 0 1 100-100h10v200h-10a100 100 0 0 1-100-100z'), p(ink[300], 'M590 330c60 0 110 40 150 100 10 50-20 80-70 90l-80 10z'), p(silver[300], 'M620 530c10-50 60-70 118-90 6 46-22 72-68 80z'), c(ink[600], 736, 434, 15), eye(620, 414, 32),
  disc(lime[500], lime[600], 726, 630, 66), c(white, 726, 630, 42), p(lime[300], 'M726 588a42 42 0 0 1 0 84z'), p(ink[500], 'M540 600h130a24 24 0 0 1 0 48H540z'), p(ink[400], 'M560 660h110a22 22 0 0 1 0 44H560z'),
  p(ink[500], 'M420 820a120 120 0 0 1 120-120v120z'), p(ink[600], 'M420 780h220a40 40 0 0 1 40 40H420z'),
  p(lime[500], 'M534 364 542 288l42 48z'),
);

const fanColors = [[lime[500], ink[500]], [silver[500], lime[700]], [ink[400], lime[500]], [lime[300], ink[400]], [ink[300], lime[300]], [silver[300], lime[600]], [lime[700], ink[500]]];
const at = (angle: number, radius: number) => [512 + Math.cos(angle) * radius, 620 + Math.sin(angle) * radius].map(value => value.toFixed(1)).join(' ');
const peacock = svg('112 214 800 640',
  ...fanColors.map(([fill], index) => p(fill, `M512 620 ${at(Math.PI * (1 + index / 7), 390)}A390 390 0 0 1 ${at(Math.PI * (1 + (index + 1) / 7), 390)}z`)),
  ...fanColors.map(([, dot], index) => { if (index === 3) return ''; const [x, y] = at(Math.PI * (1 + (index + 0.5) / 7), 312).split(' ').map(Number); return c(dot, x, y, 34) + c(white, x, y, 17); }),
  p(ink[600], 'M468 740h14v84h22a14 14 0 0 1 14 14h-50zM556 740h-14v84h-22a14 14 0 0 0-14 14h50z'),
  p(ink[500], 'M422 640c0-60 40-90 40-170a50 50 0 0 1 50-50v340a90 100 0 0 1-90-120z'), p(ink[600], 'M602 640c0-60-40-90-40-170a50 50 0 0 0-50-50v340a90 100 0 0 0 90-120z'), p(lime[500], 'M512 600v120a50 56 0 0 1-50-60c0-30 24-40 50-60z'), p(lime[700], 'M512 600v120a50 56 0 0 0 50-60c0-30-24-40-50-60z'),
  r(ink[600], 508, 316, 8, 50), p(ink[600], 'M484 330l22 42-8 4-22-42zM540 330l-22 42 8 4 22-42z'), c(lime[500], 512, 312, 13), c(lime[500], 478, 328, 11), c(lime[500], 546, 328, 11),
  disc(ink[500], ink[600], 512, 422, 64), eye(486, 412, 22), eye(538, 412, 22), p(lime[500], 'M494 438h18v38z'), p(lime[700], 'M530 438h-18v38z'),
);

// Each body is cut by circles centred on the nose, every radius 1.618 times the last.
const swimmer = (id: string, tail: [string, string], fin: string, top: string[], bottom: string[]) =>
  p(tail[0], 'M250 380 140 280v100z') + p(tail[1], 'M250 380 140 480V380z') + p(fin, 'M400 270 470 236h90l-30 36z')
  + ['M230 380C340 220 600 210 740 380z', 'M230 380C340 540 600 550 740 380z'].map((half, index) => clip(id + index, half)
    + `<g clip-path="url(#${id}${index})">${[520, 393, 243, 150].map((size, band) => c((index ? bottom : top)[band], 740, 380, size)).join('')}</g>`).join('') + eye(652, 352, 26);
const fish = svg('130 226 764 604',
  swimmer('a', [ink[400], ink[500]], lime[300], [lime[600], lime[500], lime[300], silver[300]], [lime[800], lime[700], lime[600], silver[600]]),
  '<g transform="translate(1024 308) scale(-1 1)">', swimmer('b', [lime[500], lime[700]], ink[200], [ink[400], ink[300], ink[200], silver[300]], [ink[600], ink[500], ink[400], silver[600]]), '</g>',
);

const segments = [[284, 635, 35], [346, 626, 44], [424, 614, 56], [520, 598, 72], [640, 579, 91]];
const caterpillar = svg('236 250 668 468',
  p(ink[600], segments.map(([x, , size]) => `M${x - size * 0.4} 655h12v55h-12zM${x + size * 0.4 - 12} 655h12v55h-12z`).join('')),
  disc(lime[600], lime[700], 284, 635, 35), disc(silver[300], silver[600], 346, 626, 44), overlap('s1', ink[200], segments[1], segments[0]),
  disc(ink[300], ink[400], 424, 614, 56), overlap('s2', ink[500], segments[2], segments[1]), disc(lime[300], lime[600], 520, 598, 72), overlap('s3', lime[800], segments[3], segments[2]),
  disc(ink[400], ink[500], 640, 579, 91), overlap('s4', ink[600], segments[4], segments[3]),
  r(ink[600], 734, 300, 10, 100), r(ink[600], 806, 300, 10, 100), c(lime[500], 739, 286, 24), c(lime[700], 811, 286, 24),
  disc(lime[500], lime[600], 776, 470, 116), p(lime[300], 'M660 470a116 116 0 0 1 116-116v116z'), overlap('s5', lime[700], [776, 470, 116], segments[4]), eye(752, 450, 32), eye(836, 450, 32), p(ink[500], 'M760 514h68a34 34 0 0 1-68 0z'),
);

const penguin = svg('216 240 698 610',
  p(lime[600], 'M392 800h110v40H372a30 30 0 0 1 20-40zM522 800h110a30 30 0 0 1 20 40H522z'),
  p(ink[400], 'M332 480C250 540 220 640 232 730c60-20 100-70 110-130zM692 480c60 40 96 96 108 170l-56 16c-40-20-60-60-62-90z'),
  p(ink[500], 'M332 430a180 180 0 0 1 180-180v560H412a80 80 0 0 1-80-80z'), p(ink[600], 'M512 250a180 180 0 0 1 180 180v300a80 80 0 0 1-80 80H512z'),
  p(white, 'M396 420a58 58 0 0 1 116 0v390h-60a56 56 0 0 1-56-56z'), p(silver[300], 'M396 420a58 58 0 0 1 116 0v390h-60a56 56 0 0 1-56-56z'), p(silver[500], 'M628 420a58 58 0 0 0-116 0v390h60a56 56 0 0 0 56-56z'), p(silver[600], 'M628 640v114a56 56 0 0 1-56 56h-60z'),
  eye(454, 414, 34), eye(570, 414, 34), p(lime[500], 'M466 456h46v52z'), p(lime[700], 'M558 456h-46v52z'),
  p(lime[500], 'M432 540l80 38-80 38z'), p(lime[700], 'M592 540l-80 38 80 38z'), r(ink[500], 498, 562, 28, 32),
  p(ink[600], 'M760 656a24 24 0 0 1 24-24h52a24 24 0 0 1 24 24v24h-18v-18h-64v18h-18z'), r(lime[600], 716, 676, 188, 66), r(lime[800], 716, 742, 188, 66), r(silver[300], 796, 728, 28, 30),
);

const kangaroo = svg('96 70 700 766',
  p(ink[500], 'M430 600C360 700 270 778 132 790a15 15 0 0 0 0 30h328z'), p(ink[600], 'M117 805C260 803 350 780 430 720h30v100H132a15 15 0 0 1-15-15z'),
  clip('roo', 'M536 320h104c8 100 74 170 74 290a180 170 0 0 1-180 170h-108c-60-100-40-200 20-280 50-60 84-110 90-180z'), clip('rooHead', 'M536 330v-56a76 76 0 0 1 76-76c62 0 116 32 140 74 14 28-4 58-38 58z'),
  p(silver[500], 'M536 320h104c8 100 74 170 74 290a180 170 0 0 1-180 170h-108c-60-100-40-200 20-280 50-60 84-110 90-180z'), p(ink[400], 'M320 310h284c6 180-4 340-44 480H320z', 'roo'),
  p(ink[500], 'M520 310h62c-10 110-70 180-130 300H330z', 'roo'),
  p(ink[600], 'M572 244C506 190 482 134 496 78c60 28 96 78 104 150z'),
  p(ink[400], 'M584 206c-20-54-14-98 16-130 34 40 44 84 32 134z'), p(lime[500], 'M600 201c-10-38-8-70 2-97 18 32 24 63 16 98z'),
  p(ink[300], 'M536 330v-56a76 76 0 0 1 76-76c62 0 116 32 140 74 14 28-4 58-38 58z'), p(ink[400], 'M530 274h160v60H530z', 'rooHead'), p(silver[500], 'M686 190h90v84h-90z', 'rooHead'), p(silver[600], 'M686 274h90v60h-90z', 'rooHead'),
  c(ink[600], 744, 268, 17), eye(630, 262, 28),
  p(ink[500], 'M606 512c-26-20-36-44-32-72 28 12 44 34 48 62z'), p(ink[600], 'M638 512c26-20 36-44 32-72-28 12-44 34-48 62z'),
  disc(ink[200], ink[300], 622, 546, 50), p(silver[300], 'M594 566a28 24 0 0 1 28-24v44h-28z'), p(silver[600], 'M650 566a28 24 0 0 0-28-24v44h28z'), eye(602, 532, 13, ink[300]), eye(642, 532, 13, ink[200]), p(ink[600], 'M611 548h22l-11 12z'),
  p(lime[500], 'M480 582h142v160c-70 0-122-60-142-160z', 'roo'), p(lime[700], 'M622 582h110v90c-20 44-60 70-110 70z', 'roo'), p(lime[300], 'M480 582h142v24H484z', 'roo'), p(lime[600], 'M622 582h110v24H622z', 'roo'),
  disc(ink[300], ink[500], 452, 668, 126), p(ink[600], 'M452 782h196a38 38 0 0 1 38 38H452z'),
  p(ink[300], 'M524 458c0-42 24-66 66-66h118a22 22 0 0 1 0 44h-98c-26 0-38 6-38 22a24 24 0 0 1-48 0z'), p(ink[600], 'M688 392h20a22 22 0 0 1 0 44h-20z'),
);

const fox = svg('102 214 744 616',
  r(ink[500], 252, 250, 14, 570), p(lime[500], 'M252 256H112l44 64h96z'), p(lime[700], 'M252 320h-96l-44 64h140z'),
  p(ink[300], 'M610 810c150 20 230-80 226-220-4-60-30-100-60-120-20 90-120 130-190 200z'), p(ink[400], 'M610 810c150 20 230-80 226-220-60 90-140 130-240 160z'), p(silver[300], 'M836 590c-4-60-30-100-60-120-14 56-50 92-94 124z'),
  p(ink[300], 'M392 820V660a120 120 0 0 1 120-120v280z'), p(ink[400], 'M512 540a120 120 0 0 1 120 120v160H512z'), p(silver[300], 'M452 600h60v150a80 80 0 0 1-60-80z'), p(silver[500], 'M572 600h-60v150a80 80 0 0 0 60-80z'),
  p(ink[300], 'M316 224 430 320h82v286L316 440z'), p(ink[400], 'M708 224 594 320h-82v286l196-166z'), p(lime[500], 'M344 286l60 50-60 50z'), p(lime[700], 'M680 286l-60 50 60 50z'),
  p(silver[300], 'M316 440c70-10 130 20 196 90v76z'), p(silver[500], 'M708 440c-70-10-130 20-196 90v76z'), eye(424, 424, 36), eye(600, 424, 36), p(ink[600], 'M476 562h72l-36 44z'),
  p(ink[600], 'M392 796h96v24h-96zM536 796h96v24h-96z'),
  p(ink[500], 'M392 796v-70a70 70 0 0 1 70 70z'), p(ink[600], 'M632 796v-70a70 70 0 0 0-70 70z'),
);

/** Empty screens, by what is missing. */
export const emptyArt = {
  customer: giraffe, invoice: toucan, bank: pig, project: beaver, search: dachshund, payment: cat,
  service: owl, bill: pelican, expense: squirrel, category: peacock, transfer: fish, ledger: caterpillar, assistant: elephant,
};
/** Shown once, when an import finishes: everything carried in safely. */
export const importedArt = kangaroo;
export const onboardingArt = { welcome: elephant, work: penguin, invoices: toucan, spending: squirrel, profile: beaver, billing: pelican, modules: peacock, ready: fox };

/**
 * The app mark. Two parts slide in from opposite sides, and what they leave of the square is an S.
 * The square carries the account cards' pattern. scripts/render-icons.ts makes the launcher icons from it.
 */
const CUT = { thick: 176, depth: 720, top: 349, bottom: 675 };
const round = CUT.thick / 2;
/** `beyond` carries the cuts past the square, for a launcher that crops a larger picture. */
export const markCuts = (first: string = lime[500], second: string = white, beyond = 0) =>
  p(first, `M${1024 + beyond} ${CUT.top - round}H${1024 - CUT.depth + round}a${round} ${round} 0 0 0 0 ${CUT.thick}H${1024 + beyond}z`)
  + p(second, `M${-beyond} ${CUT.bottom - round}H${CUT.depth - round}a${round} ${round} 0 0 1 0 ${CUT.thick}H${-beyond}z`);
/** The pattern repeats `around` times past each side. */
export const markGround = (around = 0) => {
  const steps = Array.from({ length: around * 2 + 1 }, (_, step) => step - around), size = 1024 * steps.length, start = -1024 * around;
  return r(ink[500], start, start, size, size) + steps.flatMap(x => steps.map(y => `<g transform="translate(${x * 1024} ${y * 1024}) scale(${1024 / 240})">${groundTiles}</g>`)).join('');
};
/** The S alone in one colour, for the status bar. */
export const markSilhouette = (fill: string) => p(fill, `M230 0H794A230 230 0 0 1 1024 230V${CUT.top - round}H${1024 - CUT.depth + round}a${round} ${round} 0 0 0 0 ${CUT.thick}H1024V794A230 230 0 0 1 794 1024H230A230 230 0 0 1 0 794V${CUT.bottom + round}H${CUT.depth - round}a${round} ${round} 0 0 0 0 ${-CUT.thick}H0V230A230 230 0 0 1 230 0z`);
export const mark = svg('0 0 1024 1024', '<defs><clipPath id="mark"><rect width="1024" height="1024" rx="230"/></clipPath></defs>', `<g clip-path="url(#mark)">${markGround()}${markCuts()}</g>`);
