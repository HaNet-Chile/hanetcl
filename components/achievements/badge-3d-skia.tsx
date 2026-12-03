import { ENAMEL, LOCKED_LINE, SILVER, STEEL, hexagon, mix } from '@/components/achievements/achievement-badge';
import type { Achievement } from '@/constants/achievements';
import { AppColors } from '@/constants/design-tokens';
import { Ionicons } from '@expo/vector-icons';
import {
  BlurStyle,
  Canvas,
  ClipOp,
  PaintStyle,
  Picture,
  Skia,
  TileMode,
  createPicture,
  multiply4,
  processTransform3d,
  rotateY,
  toMatrix3,
  translate,
  useFont,
  vec,
} from '@shopify/react-native-skia';
import type { SkCanvas, SkFont, SkPath, SkPicture } from '@shopify/react-native-skia';
import React, { useMemo } from 'react';
import { useDerivedValue } from 'react-native-reanimated';

/** A shared or derived value the medal reads on the UI thread. */
export type MotionValue = { readonly value: number };

// The logro's medal in 3D, drawn with Skia: a metal slab with thickness, a
// little bent like a shield (the arc you see when it turns edge-on), its
// number or icon raised in metal on the enamel, and a back of steel with who
// earned it engraved. The light comes from the upper left: as the medal turns
// (with the finger or leaning the phone) the shading and the shine run across
// the curve.
//
// It's built in "units": the medal spans about -50..50 on both axes. The face,
// the back and the edge are recorded once as pictures; every frame cuts the
// medal into vertical strips, puts each strip where the bent slab has it in
// 3D, and paints them from the farthest to the nearest.

const STRIPS = 22;
const HALF_WIDTH = 52;
/** How far the middle of the medal bulges out (the arc). */
const BEND = 6;
/** The slab's thickness. */
const THICKNESS = 7.5;
const EDGE_LAYERS = 9;
const PERSPECTIVE = 420;
/** Where the light comes from: to the left of the viewer (radians). */
const LIGHT = -0.55;

/** The pictures are drawn around 0, so their bounds start in the negatives. */
const ART_BOUNDS = { x: -60, y: -60, width: 120, height: 120 };

const FONTS = {
  number: require('@/assets/fonts/google-sans-flex/GoogleSansFlex_900Black_Condensed.ttf'),
  icon: Object.values(Ionicons.font)[0],
  engraved: require('@expo-google-fonts/dm-sans/700Bold/DMSans_700Bold.ttf'),
};

/** A hexagon of the badge, centered on 0. */
function hexPath(radius: number): SkPath {
  return Skia.Path.MakeFromSVGString(hexagon(radius, 0.16, 0))!;
}

function gradient(colors: string[], from: [number, number], to: [number, number]) {
  return Skia.Shader.MakeLinearGradient(vec(...from), vec(...to), colors.map(color => Skia.Color(color)), null, TileMode.Clamp);
}

/** `mix` for the UI thread. */
function mixOnUi(hex: string, to: string, amount: number) {
  'worklet';
  const a = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
  const b = [1, 3, 5].map(index => parseInt(to.slice(index, index + 2), 16));
  return `#${a.map((channel, index) => Math.round(channel + (b[index] - channel) * amount).toString(16).padStart(2, '0')).join('')}`;
}

function paint(color: string, alpha = 1) {
  'worklet';
  const result = Skia.Paint();
  result.setAntiAlias(true);
  result.setColor(Skia.Color(color));
  result.setAlphaf(alpha);
  return result;
}

/** A mark (number or icon glyph) raised in metal: drop shadow, dark lip, light lip, silver fill. */
function raisedText(canvas: SkCanvas, text: string, font: SkFont, y: number, enamel: string) {
  const width = font.measureText(text).width;
  const x = -width / 2;
  const shadow = paint('#000000', 0.45);
  shadow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 1.6, true));
  canvas.drawText(text, x, y + 2.4, shadow, font);
  canvas.drawText(text, x, y + 1.1, paint(mix(enamel, '#000000', 0.6)), font);
  canvas.drawText(text, x, y - 0.7, paint('#FFFFFF', 0.95), font);
  const metal = Skia.Paint();
  metal.setAntiAlias(true);
  const bounds = font.measureText(text);
  metal.setShader(gradient(['#FFFFFF', '#D4D3D9', '#9C9BA1', '#EDEDF1'], [0, y + bounds.y], [0, y + bounds.y + bounds.height]));
  canvas.drawText(text, x, y, metal, font);
}

function engravedText(canvas: SkCanvas, text: string, font: SkFont, y: number) {
  const width = font.measureText(text).width;
  canvas.drawText(text, -width / 2, y + 0.5, paint('#FFFFFF', 0.4), font);
  canvas.drawText(text, -width / 2, y, paint('#36353A', 0.9), font);
}

/** Wraps the engraved lines to the back's width. */
function wrap(lines: string[], font: SkFont, max: number) {
  const out: string[] = [];
  for (const line of lines) {
    let current = '';
    for (const word of line.toLocaleUpperCase('es').split(/\s+/)) {
      const next = current ? `${current} ${word}` : word;
      if (current && font.measureText(next).width > max) {
        out.push(current);
        current = word;
      } else current = next;
    }
    if (current) out.push(current);
  }
  return out;
}

export type Badge3DProps = {
  achievement: Achievement;
  earned: boolean;
  backLines: string[];
  size: number;
  /** Turn around the vertical axis, in degrees. */
  rotation: MotionValue;
  scale: MotionValue;
  /** The phone's lean (radians), so the medal catches the light as the hand moves. */
  tiltX: MotionValue;
  tiltY: MotionValue;
};

export function SkiaBadge3D({ achievement, earned, backLines, size, rotation, scale, tiltX, tiltY }: Badge3DProps) {
  const numberText = 'number' in achievement.mark ? achievement.mark.number : null;
  const numberFont = useFont(FONTS.number, numberText && numberText.length > 2 ? 30 : 40);
  const iconFont = useFont(FONTS.icon, 34);
  const engravedFont = useFont(FONTS.engraved, 5.2);

  // The canvas leaves room around the medal for perspective and the scale.
  const width = size * 1.3;
  const height = size * 1.2;
  const unit = size / 100;

  const art = useMemo(() => {
    if (!numberFont || !iconFont || !engravedFont) return null;
    const enamel = ENAMEL[achievement.category];
    const rim = hexPath(47);
    const rimInner = hexPath(44.6);
    const groove = hexPath(41.6);
    const face = hexPath(40.2);
    const backPlate = hexPath(42.5);

    const front = createPicture(canvas => {
      if (!earned) {
        const line = paint(LOCKED_LINE);
        line.setStyle(PaintStyle.Stroke);
        line.setStrokeWidth(1.6);
        canvas.drawPath(rim, paint(AppColors.canvas));
        canvas.drawPath(rim, line);
        const faceLine = paint(LOCKED_LINE);
        faceLine.setStyle(PaintStyle.Stroke);
        faceLine.setStrokeWidth(1);
        canvas.drawPath(face, paint('#FFFFFF', 0.03));
        canvas.drawPath(face, faceLine);
        canvas.drawLine(-38, 14, 38, 14, faceLine);
        const mark = paint(LOCKED_LINE);
        if (numberText) {
          const bounds = numberFont.measureText(numberText);
          canvas.drawText(numberText, -bounds.width / 2, -8 - (bounds.y + bounds.height / 2), mark, numberFont);
        } else if ('icon' in achievement.mark) {
          const glyph = String.fromCodePoint(Ionicons.glyphMap[achievement.mark.icon] as number);
          const bounds = iconFont.measureText(glyph);
          canvas.drawText(glyph, -bounds.width / 2, -8 - (bounds.y + bounds.height / 2), mark, iconFont);
        }
        return;
      }
      // The rim: silver, a dark outer lip and a bright inner one.
      const rimPaint = Skia.Paint();
      rimPaint.setAntiAlias(true);
      rimPaint.setShader(gradient(SILVER, [-35, -50], [35, 50]));
      canvas.drawPath(rim, rimPaint);
      const outerLip = paint('#000000', 0.35);
      outerLip.setStyle(PaintStyle.Stroke);
      outerLip.setStrokeWidth(0.8);
      canvas.drawPath(rim, outerLip);
      const innerLip = paint('#FFFFFF', 0.55);
      innerLip.setStyle(PaintStyle.Stroke);
      innerLip.setStrokeWidth(0.6);
      canvas.drawPath(rimInner, innerLip);
      canvas.drawPath(groove, paint(mix(enamel, '#000000', 0.7)));

      // The enamel, sunk a little: an inner shadow along its top.
      const enamelPaint = Skia.Paint();
      enamelPaint.setAntiAlias(true);
      enamelPaint.setShader(gradient([mix(enamel, '#FFFFFF', 0.38), enamel, mix(enamel, '#000000', 0.32)], [-40, -45], [40, 45]));
      canvas.drawPath(face, enamelPaint);
      canvas.save();
      canvas.clipPath(face, ClipOp.Intersect, true);
      const band = paint(mix(enamel, '#000000', 0.18));
      canvas.drawRect(Skia.XYWHRect(-60, 14, 120, 50), band);
      canvas.drawLine(-60, 14, 60, 14, (() => { const p = paint('#FFFFFF', 0.4); p.setStrokeWidth(0.8); return p; })());
      const groovePaint = paint('#FFFFFF', 0.12);
      groovePaint.setStrokeWidth(0.9);
      for (let index = 0; index < 9; index += 1) canvas.drawLine(-60, 17.5 + index * 3.2, 60, 17.5 + index * 3.2, groovePaint);
      const inner = paint('#000000', 0.45);
      inner.setStyle(PaintStyle.Stroke);
      inner.setStrokeWidth(5);
      inner.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 2.2, true));
      canvas.save();
      canvas.translate(0, 1.8);
      canvas.drawPath(face, inner);
      canvas.restore();
      canvas.restore();

      // The mark, raised in metal.
      if (numberText) {
        const bounds = numberFont.measureText(numberText);
        raisedText(canvas, numberText, numberFont, -8 - (bounds.y + bounds.height / 2), enamel);
      } else if ('icon' in achievement.mark) {
        const glyph = String.fromCodePoint(Ionicons.glyphMap[achievement.mark.icon] as number);
        const bounds = iconFont.measureText(glyph);
        raisedText(canvas, glyph, iconFont, -8 - (bounds.y + bounds.height / 2), enamel);
      }
    }, ART_BOUNDS);

    const back = createPicture(canvas => {
      const rimPaint = Skia.Paint();
      rimPaint.setAntiAlias(true);
      rimPaint.setShader(gradient(SILVER, [35, -50], [-35, 50]));
      canvas.drawPath(rim, rimPaint);
      const steel = Skia.Paint();
      steel.setAntiAlias(true);
      steel.setShader(gradient(earned ? STEEL : ['#4A494E', '#3C3B3E', '#45444A'], [35, -45], [-35, 45]));
      canvas.drawPath(backPlate, steel);
      const lip = paint('#FFFFFF', 0.35);
      lip.setStyle(PaintStyle.Stroke);
      lip.setStrokeWidth(0.6);
      canvas.drawPath(backPlate, lip);
      const lines = wrap(backLines, engravedFont, 56);
      const top = -((lines.length - 1) * 7.4) / 2 - 4;
      lines.forEach((line, index) => engravedText(canvas, line, engravedFont, top + index * 7.4));
      engravedText(canvas, 'HANET', engravedFont, top + lines.length * 7.4 + 8);
    }, ART_BOUNDS);

    return { front, back, rim, earned };
  }, [achievement, backLines, earned, engravedFont, iconFont, numberFont, numberText]);

  const picture = useDerivedValue<SkPicture>(() => {
    return createPicture(canvas => {
      if (!art) return;
      const turn = (rotation.value * Math.PI) / 180 + tiltY.value;
      const base = processTransform3d([
        { translate: [width / 2, height / 2] },
        { scale: unit * scale.value },
        { perspective: PERSPECTIVE },
        { rotateX: tiltX.value },
        { rotateY: turn },
      ]);
      const sin = Math.sin(turn);
      const cos = Math.cos(turn);
      const stripWidth = (HALF_WIDTH * 2) / STRIPS;

      // Each strip: where its middle sits on the bent slab, its slope, and its depth after turning.
      const strips = [];
      for (let index = 0; index < STRIPS; index += 1) {
        const x = -HALF_WIDTH + stripWidth * (index + 0.5);
        const u = x / HALF_WIDTH;
        const bulge = BEND * (1 - u * u);
        const slope = Math.atan((-2 * BEND * u) / HALF_WIDTH);
        strips.push({ x, bulge, slope, depth: -x * sin + bulge * cos });
      }
      strips.sort((a, b) => a.depth - b.depth);

      const edgeLight = 0.25 + 0.6 * Math.abs(sin);
      const edgeColor = mixOnUi('#3A393E', '#E4E3E8', Math.min(1, edgeLight));
      const edgePaint = paint(edgeColor);
      const edgeDark = paint(mixOnUi(edgeColor, '#000000', 0.18));
      // Each layer is stroked as wide as the gap to the next one, so the
      // edge reads as one solid wall when the medal is seen from the side.
      const edgeStroke = paint(edgeColor);
      edgeStroke.setStyle(PaintStyle.Stroke);
      edgeStroke.setStrokeWidth((THICKNESS / EDGE_LAYERS) * 1.3);

      for (const strip of strips) {
        const normal = turn + strip.slope;
        const facing = Math.cos(normal) > 0;
        const place = (z: number) => {
          canvas.save();
          canvas.concat(toMatrix3(multiply4(base, multiply4(translate(strip.x, 0, z), multiply4(rotateY(strip.slope), translate(-strip.x, 0, 0))))));
          canvas.clipRect(Skia.XYWHRect(strip.x - stripWidth / 2 - 0.6, -60, stripWidth + 1.2, 120), ClipOp.Intersect, false);
        };
        // The slab's edge: thin layers of the rim's outline between the back and the face.
        const layers = [];
        for (let layer = 0; layer < EDGE_LAYERS; layer += 1) layers.push(-THICKNESS / 2 + (THICKNESS * (layer + 0.5)) / EDGE_LAYERS);
        if (!facing) layers.reverse();
        if (art.earned) {
          layers.forEach((z, layer) => {
            place(z + strip.bulge);
            canvas.drawPath(art.rim, edgeStroke);
            canvas.drawPath(art.rim, layer === 0 || layer === EDGE_LAYERS - 1 ? edgeDark : edgePaint);
            canvas.restore();
          });
        }
        // The side that faces the viewer, and its light.
        const z = (facing ? THICKNESS / 2 : -THICKNESS / 2) + strip.bulge;
        place(z);
        if (facing) canvas.drawPicture(art.front);
        else {
          canvas.save();
          canvas.scale(-1, 1);
          canvas.drawPicture(art.back);
          canvas.restore();
        }
        // A locked medal is only an outline: no light on it.
        if (!art.earned) {
          canvas.restore();
          continue;
        }
        const lit = Math.cos((facing ? normal : normal + Math.PI) - LIGHT);
        const shade = (1 - Math.max(0, lit)) * 0.5;
        if (shade > 0.01) canvas.drawPath(art.rim, paint('#000000', shade));
        const shine = Math.pow(Math.max(0, Math.cos((facing ? normal : normal + Math.PI) - LIGHT / 2)), 70) * 0.32;
        if (shine > 0.01) canvas.drawPath(art.rim, paint('#FFFFFF', shine));
        canvas.restore();
      }
    }, { width, height });
  });

  return (
    <Canvas style={{ position: 'absolute', left: -(width - size) / 2, top: -(height - size) / 2, width, height }} pointerEvents="none">
      <Picture picture={picture} />
    </Canvas>
  );
}
