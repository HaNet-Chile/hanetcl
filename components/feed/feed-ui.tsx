import { FeedEventCard, FeedPollView } from '@/components/feed/feed-attachments';
import { FeedMarkdown } from '@/components/feed/feed-markdown';
import { ThemedText } from '@/components/themed-text';
import { CustomIcon } from '@/components/ui/custom-icon';
import { AppColors, AppTheme, AppPressed, AppRadii, AppSpacing, AppTouch } from '@/constants/design-tokens';
import { EASE_OUT_CUBIC, SPRING_MOMENTUM, SPRING_SMOOTH } from '@/constants/motion';
import { EMOJI_NAMES, feedWhen, spaceGroup } from '@/services/feed-service';
import type { FeedPost, FeedSpace } from '@/services/feed-service';
import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  Keyframe,
  LayoutAnimationConfig,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';
import { t } from '@/i18n';

// Feed y Comunidad, v2 (2026-12-05): a social feed with HaNet's voice.
// Espacios sit on top like stories (a pink ring while they have something
// new, a grey drop that slides to the one chosen); posts read like X, with
// the Espacio's mark in a column beside the text; photos fill a mosaic and a
// double tap reacts with the first emoji, as a heart on Instagram.

const SPACE_TINTS: Record<string, string> = {
  school: AppColors.surfaceRaised,
  cee: AppColors.accent,
  course: AppColors.surfaceMuted,
  hanet: AppColors.primaryStrong,
};

/** A small pop for things that appear: never from nothing. */
const POP_IN = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 6 }, { scale: 0.92 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: EASE_OUT_CUBIC },
}).duration(180);

function Isotipo({ size }: { size: number }) {
  return (
    <Svg width={size * (20 / 29)} height={size} viewBox="0 0 20 29" fill="none">
      <Path d="M0 0L6.87688 6.43605V13.1403L10.3153 13.5425V8.98366L19.3082 9.78816V19.1741L10.3153 19.9786V15.4197L6.87688 15.822V22.5262L0 28.9622V0Z" fill={AppColors.accent} />
    </Svg>
  );
}

/** The Espacio's round mark: its initials on its color, or the HaNet isotipo. */
export function SpaceAvatar({ space, size = 48 }: { space: FeedSpace; size?: number }) {
  const group = spaceGroup(space.key);
  return (
    <View accessible={false} style={[styles.avatar, { width: size, height: size, backgroundColor: SPACE_TINTS[group] ?? AppColors.surfaceMuted }]}>
      {space.imageUrl
        ? <Image source={{ uri: space.imageUrl }} style={[styles.avatarImage, { width: size, height: size }]} contentFit="cover" transition={120} />
        : group === 'hanet'
        ? <Isotipo size={size * 0.5} />
        : <ThemedText maxFontSizeMultiplier={1} style={[styles.avatarText, { fontSize: size * 0.3 }]}>{space.initials}</ThemedText>}
    </View>
  );
}

/** The pink seal of an official Espacio (the school and HaNet). */
export function OfficialSeal({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={{ flexShrink: 0 }} accessibilityLabel={t('components.feed.feedUi.espacioOficial')}>
      <Path fill={AppColors.accent} d="M12 1.8l2.6 2 3.2-.3 1 3.1 2.8 1.7-.9 3.1.9 3.1-2.8 1.7-1 3.1-3.2-.3-2.6 2-2.6-2-3.2.3-1-3.1-2.8-1.7.9-3.1-.9-3.1 2.8-1.7 1-3.1 3.2.3z" />
      <Path d="M8.2 12.2l2.6 2.6 5-5.2" fill="none" stroke={AppColors.textPrimary} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const STORY = 64;
const STORY_SLOT = 80;

/** One circle of the row on top: the whole feed (`space` null) or an Espacio. */
function SpaceStory({ space, selected, fresh, onPress, onLongPress, onLayout }: {
  space: FeedSpace | null;
  selected: boolean;
  fresh: boolean;
  onPress: () => void;
  /** Only on the Espacios this person publishes in: change its picture. */
  onLongPress?: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const name = space ? space.name.replace(/^Comunidad /, '') : t('anniversary.score.todo');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={space
        ? (selected ? t('components.feed.feedUi.nameMostrandoSoloEsteEspacio', { name: space.name }) : t('components.feed.feedUi.verSoloName', { name: space.name })) + (fresh ? t('components.feed.feedUi.tienePublicacionesNuevas') : '')
        : t('components.feed.feedUi.todoElFeed')}
      accessibilityHint={selected && space ? t('components.feed.feedUi.vuelveAMostrarTodoEl') : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityActions={onLongPress ? [{ name: 'longpress', label: t('eventForm.cambiarImagen') }] : undefined}
      onAccessibilityAction={onLongPress ? () => onLongPress() : undefined}
      onLayout={onLayout}
      style={({ pressed }) => [styles.story, pressed && AppPressed]}
    >
      <View style={[styles.storyRing, fresh && styles.storyRingFresh]}>
        {space ? (
          <SpaceAvatar space={space} size={STORY - 8} />
        ) : (
          <View style={[styles.avatar, styles.storyAll]}>
            <CustomIcon name="feed" size={26} color={AppColors.controlOnActive} />
          </View>
        )}
      </View>
      <ThemedText numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.storyLabel, selected && styles.storyLabelSelected]}>
        {name}
      </ThemedText>
    </Pressable>
  );
}

/**
 * The Espacios on top, like stories. A pink ring marks the ones with posts
 * since the last visit; a grey drop under the label slides to the chosen one.
 */
export function SpaceStories({ spaces, selected, fresh, onSelect, editable, onEdit }: {
  spaces: FeedSpace[];
  /** Keys of the Espacios this person publishes in. */
  editable?: Set<string>;
  /** Holding an Espacio this person publishes in opens its picture options. */
  onEdit?: (space: FeedSpace) => void;
  /** The chosen Espacio's group, or null for the whole feed. */
  selected: string | null;
  /** Groups with something new. */
  fresh: Set<string>;
  onSelect: (group: string | null) => void;
}) {
  const reduceMotion = useReducedMotion();
  const [spots, setSpots] = useState<Record<string, number>>({});
  const x = useSharedValue(-1);
  const key = selected ?? '*';

  useEffect(() => {
    const left = spots[key];
    if (left == null) return;
    const target = left + STORY_SLOT / 2 - DROP / 2;
    if (reduceMotion || x.get() < 0) x.set(target);
    else x.set(withSpring(target, SPRING_MOMENTUM));
  }, [key, reduceMotion, spots, x]);

  const drop = useAnimatedStyle(() => ({
    opacity: x.get() < 0 ? 0 : 1,
    transform: [{ translateX: Math.max(x.get(), 0) }],
  }));

  const choose = (group: string | null) => {
    if (Platform.OS !== 'web') void Haptics.selectionAsync();
    onSelect(group);
  };

  const remember = (spot: string) => (event: LayoutChangeEvent) => {
    const left = event.nativeEvent.layout.x;
    setSpots(current => (current[spot] === left ? current : { ...current, [spot]: left }));
  };

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stories}>
      <SpaceStory space={null} selected={!selected} fresh={false} onPress={() => choose(null)} onLayout={remember('*')} />
      {spaces.map(space => {
        const group = spaceGroup(space.key);
        return (
          <SpaceStory
            key={space.key}
            space={space}
            selected={selected === group}
            fresh={fresh.has(group)}
            onPress={() => choose(selected === group ? null : group)}
            onLongPress={onEdit && editable?.has(space.key) ? () => {
              if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onEdit(space);
            } : undefined}
            onLayout={remember(group)}
          />
        );
      })}
      <Animated.View pointerEvents="none" style={[styles.drop, drop]} />
    </ScrollView>
  );
}

const DROP = 18;

const COMPACT = 30;
/** The capsule slides down from under the status bar; no fade, so real glass stays glass. */
const SLIDE_IN = new Keyframe({
  0: { transform: [{ translateY: -72 }, { scale: 0.94 }] },
  100: { transform: [{ translateY: 0 }, { scale: 1 }], easing: EASE_OUT_CUBIC },
}).duration(240);
const SLIDE_OUT = new Keyframe({
  0: { transform: [{ translateY: 0 }, { scale: 1 }] },
  100: { transform: [{ translateY: -72 }, { scale: 0.94 }], easing: EASE_OUT_CUBIC },
}).duration(180);

/**
 * The Espacios, shrunk into a floating capsule that stays on top while the
 * feed scrolls, to switch fast. The chosen one opens into a pill with its
 * name; the others are just their marks (pink ring: something new).
 */
export function CompactSpaces({ spaces, selected, fresh, top, onSelect }: {
  spaces: FeedSpace[];
  selected: string | null;
  fresh: Set<string>;
  /** Distance from the top of the screen (the status bar). */
  top: number;
  onSelect: (group: string | null) => void;
}) {
  const reduceMotion = useReducedMotion();
  const glass = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  const Surface: React.ComponentType<any> = glass ? GlassView : BlurView;
  const morph = reduceMotion ? undefined : LinearTransition.duration(220).easing(EASE_OUT_CUBIC);
  const items: { group: string | null; space: FeedSpace | null }[] = [
    { group: null, space: null },
    ...spaces.map(space => ({ group: spaceGroup(space.key), space })),
  ];

  // Scrubbing, like the bottom bar: a finger dragged along the capsule lights
  // each Espacio it passes, with a tick, and opens the one it is let go on.
  // Where each item sits is frozen when the drag starts, so the pill growing
  // under the finger never moves the targets.
  const spots = useSharedValue<number[]>([]);
  const frozen = useSharedValue<number[]>([]);
  const lastSpot = useSharedValue(-1);
  const [lit, setLit] = useState<number | null>(null);
  // A drag ends with the finger lifting on an item: that is not a tap.
  const blockTap = useSharedValue(false);
  const remember = (index: number) => (event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    const next = [...spots.get()];
    next[index * 2] = x;
    next[index * 2 + 1] = x + width;
    spots.set(next);
  };
  const scrubTo = (index: number, moved: boolean) => {
    if (moved && Platform.OS !== 'web') void Haptics.selectionAsync();
    setLit(index);
  };
  const scrubEnd = (index: number) => {
    setLit(null);
    blockTap.set(true);
    setTimeout(() => blockTap.set(false), 400);
    const item = items[index];
    if (!item || item.group === selected) return;
    if (Platform.OS !== 'web') void Haptics.selectionAsync();
    onSelect(item.group);
  };
  const scrubGesture = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-14, 14])
    .onStart((event) => {
      frozen.set(spots.get());
      const ranges = frozen.get();
      let spot = -1;
      for (let i = 0; i * 2 + 1 < ranges.length; i++) if (event.x >= ranges[i * 2] && event.x <= ranges[i * 2 + 1]) spot = i;
      lastSpot.set(spot);
      if (spot >= 0) scheduleOnRN(scrubTo, spot, false);
    })
    .onUpdate((event) => {
      const ranges = frozen.get();
      let spot = -1;
      for (let i = 0; i * 2 + 1 < ranges.length; i++) {
        // Past either end, the first or the last one.
        if (event.x >= ranges[i * 2] - 2 && event.x <= ranges[i * 2 + 1] + 2) spot = i;
      }
      if (spot < 0) spot = event.x < (ranges[0] ?? 0) ? 0 : Math.max(0, ranges.length / 2 - 1);
      if (spot === lastSpot.get()) return;
      lastSpot.set(spot);
      scheduleOnRN(scrubTo, spot, true);
    })
    .onFinalize(() => {
      const spot = lastSpot.get();
      lastSpot.set(-1);
      if (spot < 0) return;
      // Once the drag took over, letting go anywhere opens the one lit.
      scheduleOnRN(scrubEnd, spot);
    });

  return (
    <Animated.View
      entering={reduceMotion ? FadeIn.duration(120) : SLIDE_IN}
      exiting={reduceMotion ? undefined : SLIDE_OUT}
      pointerEvents="box-none"
      style={[styles.compactWrap, { top }]}
    >
      <Surface
        {...(glass
          ? { colorScheme: 'dark', glassEffectStyle: 'regular', isInteractive: true }
          : { intensity: 60, tint: AppTheme.blurTint, ...(Platform.OS === 'android' ? { blurMethod: 'dimezisBlurView' } : {}) })}
        style={[styles.compact, !glass && styles.compactFill]}
      >
        <GestureDetector gesture={scrubGesture}>
        <View style={styles.compactRow}>
        {items.map(({ group, space }, index) => {
          const chosen = selected === group;
          const name = space ? space.name.replace(/^(Comunidad|Directiva) /, '') : t('anniversary.score.todo');
          return (
            <Animated.View key={group ?? '*'} onLayout={remember(index)} layout={Platform.OS === 'web' ? undefined : morph}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: chosen }}
                accessibilityLabel={space ? t('components.feed.feedUi.verSoloName', { name: space.name }) : t('components.feed.feedUi.todoElFeed')}
                hitSlop={4}
                onPress={() => {
                  if (blockTap.get()) return;
                  if (Platform.OS !== 'web') void Haptics.selectionAsync();
                  onSelect(group);
                }}
                style={({ pressed }) => [styles.compactItem, chosen && styles.compactItemChosen, lit === index && !chosen && styles.compactItemLit, (pressed || lit === index) && AppPressed]}
              >
                <View style={[styles.compactRing, !!group && fresh.has(group) && styles.compactRingFresh]}>
                  {space
                    ? <SpaceAvatar space={space} size={COMPACT - 4} />
                    : <View style={[styles.avatar, styles.compactAll, chosen && styles.compactAllChosen]}><CustomIcon name="feed" size={15} color={chosen ? AppColors.controlActive : AppColors.controlOnActive} /></View>}
                </View>
                {chosen && (
                  <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(160).delay(60)}>
                    <ThemedText numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.compactLabel}>{name}</ThemedText>
                  </Animated.View>
                )}
              </Pressable>
            </Animated.View>
          );
        })}
        </View>
        </GestureDetector>
      </Surface>
    </Animated.View>
  );
}

const GAP = 3;

/** One photo of the mosaic; `more` covers the last one with "+N". */
function Tile({ uri, label, width, height, more }: { uri: string; label: string; width: number; height: number; more?: number }) {
  return (
    <View style={{ width, height }}>
      <Image source={{ uri }} accessibilityLabel={label} style={styles.fill} contentFit="cover" transition={120} />
      {!!more && (
        <View style={[styles.fill, styles.moreCover]}>
          <ThemedText maxFontSizeMultiplier={1} style={styles.moreText}>+{more}</ThemedText>
        </View>
      )}
    </View>
  );
}

/**
 * The photos of a post, as on X: one keeps its own shape (between 4:5 and
 * 16:9), two sit side by side, three are one big and two stacked, four or
 * more a 2×2 grid with "+N" on the last.
 */
export function FeedMedia({ images, width }: { images: string[]; width: number }) {
  const [aspect, setAspect] = useState(4 / 3);
  if (!images.length) return null;
  const label = (index: number) => (images.length === 1
    ? t('components.feed.feedUi.imagenDeLaPublicacion')
    : t('components.feed.feedUi.imagenNumberDeImagescount', { number: index + 1, imagesCount: images.length }));

  if (images.length === 1) {
    return (
      <View style={[styles.media, { width, height: width / aspect }]}>
        <Image
          source={{ uri: images[0] }}
          accessibilityLabel={label(0)}
          style={styles.fill}
          contentFit="cover"
          transition={120}
          onLoad={event => {
            const { width: w, height: h } = event.source;
            if (w && h) setAspect(Math.min(Math.max(w / h, 4 / 5), 16 / 9));
          }}
        />
      </View>
    );
  }

  const half = (width - GAP) / 2;
  if (images.length === 2) {
    return (
      <View style={[styles.media, styles.mediaRow, { width }]}>
        {images.map((uri, index) => <Tile key={uri} uri={uri} label={label(index)} width={half} height={half * 1.25} />)}
      </View>
    );
  }
  if (images.length === 3) {
    const height = width * 0.75;
    return (
      <View style={[styles.media, styles.mediaRow, { width }]}>
        <Tile uri={images[0]} label={label(0)} width={half} height={height} />
        <View style={styles.mediaColumn}>
          <Tile uri={images[1]} label={label(1)} width={half} height={(height - GAP) / 2} />
          <Tile uri={images[2]} label={label(2)} width={half} height={(height - GAP) / 2} />
        </View>
      </View>
    );
  }
  const cell = half * 0.8;
  return (
    <View style={[styles.media, styles.mediaGrid, { width }]}>
      {images.slice(0, 4).map((uri, index) => (
        <Tile key={uri} uri={uri} label={label(index)} width={half} height={cell} more={index === 3 && images.length > 4 ? images.length - 4 : undefined} />
      ))}
    </View>
  );
}

type Reaction = { emoji: string; count: number; mine: boolean };

/** A chip that pops when it becomes yours, and whose number rolls in. */
function ReactionChip({ reaction, busy, disabled, onPress }: { reaction: Reaction; busy: boolean; disabled: boolean; onPress: () => void }) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const was = useRef(reaction.mine);
  useEffect(() => {
    if (reaction.mine && !was.current && !reduceMotion) {
      scale.set(withSequence(withTiming(1.14, { duration: 90, easing: EASE_OUT_CUBIC }), withSpring(1, SPRING_SMOOTH)));
    }
    was.current = reaction.mine;
  }, [reaction.mine, reduceMotion, scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  return (
    <Animated.View entering={reduceMotion ? undefined : POP_IN} layout={reduceMotion || Platform.OS === 'web' ? undefined : LinearTransition.duration(180).easing(EASE_OUT_CUBIC)} style={pop}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: reaction.mine, busy }}
        accessibilityLabel={`${EMOJI_NAMES[reaction.emoji] ?? reaction.emoji}, ${reaction.count}${reaction.mine ? t('components.feed.feedUi.reaccionaste') : ''}`}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [styles.chip, reaction.mine && styles.chipMine, pressed && AppPressed]}
      >
        <ThemedText maxFontSizeMultiplier={1.2} style={styles.chipEmoji}>{reaction.emoji}</ThemedText>
        <Animated.View key={reaction.count} entering={reduceMotion ? undefined : FadeIn.duration(160)}>
          <ThemedText maxFontSizeMultiplier={1.2} style={[styles.chipCount, reaction.mine && styles.chipCountMine]}>{reaction.count.toLocaleString('es-CL')}</ThemedText>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

/** The reaction chips with their counts and the button that opens the picker. */
export function ReactionChips({ reactions, busyEmoji, open, onToggleOpen, onReact }: {
  reactions: Reaction[];
  busyEmoji?: string | null;
  open: boolean;
  onToggleOpen: () => void;
  onReact: (emoji: string) => void;
}) {
  // Chips already there when the post appears don't pop; only new ones do.
  return (
    <LayoutAnimationConfig skipEntering>
      {reactions.map(reaction => (
        <ReactionChip key={reaction.emoji} reaction={reaction} busy={busyEmoji === reaction.emoji} disabled={!!busyEmoji} onPress={() => onReact(reaction.emoji)} />
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? t('components.feed.feedUi.cerrarLasReacciones') : t('components.feed.feedUi.agregarUnaReaccion')}
        accessibilityState={{ expanded: open }}
        onPress={onToggleOpen}
        style={({ pressed }) => [styles.iconButton, open && styles.iconButtonOpen, pressed && AppPressed]}
      >
        <CustomIcon name={open ? 'close' : 'smile-plus'} size={open ? 18 : 22} color={open ? AppColors.controlOnActive : AppColors.textSecondary} />
      </Pressable>
    </LayoutAnimationConfig>
  );
}

/**
 * The closed set of emojis, like a tapback: the bubble pops out of the
 * button and each emoji follows a beat behind the one before.
 */
export function ReactionPicker({ emojis, reactions, busyEmoji, onReact }: {
  emojis: string[];
  reactions: Reaction[];
  busyEmoji?: string | null;
  onReact: (emoji: string) => void;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View entering={reduceMotion ? FadeIn.duration(120) : POP_IN} style={styles.picker}>
      {emojis.map((emoji, index) => {
        const mine = reactions.some(reaction => reaction.emoji === emoji && reaction.mine);
        return (
          <Animated.View key={emoji} entering={reduceMotion ? undefined : POP_IN.delay(30 + index * 22)}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: mine }}
              accessibilityLabel={`${EMOJI_NAMES[emoji] ?? emoji}${mine ? t('components.feed.feedUi.quitarTuReaccion') : ''}`}
              disabled={!!busyEmoji}
              onPress={() => onReact(emoji)}
              style={({ pressed }) => [styles.pickerItem, mine && styles.pickerItemMine, pressed && styles.pickerItemPressed]}
            >
              <ThemedText maxFontSizeMultiplier={1} style={styles.pickerEmoji}>{emoji}</ThemedText>
            </Pressable>
          </Animated.View>
        );
      })}
    </Animated.View>
  );
}

/** The emoji that jumps out of a photo on a double tap. */
function Burst({ emoji, play }: { emoji: string; play: number }) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(0.6);
  const opacity = useSharedValue(0);
  useEffect(() => {
    if (!play) return;
    if (reduceMotion) {
      opacity.set(withSequence(withTiming(1, { duration: 120 }), withDelay(400, withTiming(0, { duration: 200 }))));
      return;
    }
    scale.set(0.6);
    scale.set(withSequence(withSpring(1.15, { duration: 350, dampingRatio: 0.5 }), withDelay(220, withTiming(1.4, { duration: 220, easing: EASE_OUT_CUBIC }))));
    opacity.set(withSequence(withTiming(1, { duration: 90 }), withDelay(480, withTiming(0, { duration: 220, easing: EASE_OUT_CUBIC }))));
  }, [opacity, play, reduceMotion, scale]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ scale: scale.get() }] }));
  return (
    <View pointerEvents="none" style={[styles.fill, styles.burstWrap]}>
      <Animated.View style={[styles.burst, style]}>
        <ThemedText maxFontSizeMultiplier={1} style={styles.burstEmoji}>{emoji}</ThemedText>
      </Animated.View>
    </View>
  );
}

// Long posts open folded, as in Substack's notes.
const FOLD_CHARS = 360;

/** The start of a long post, cut at a paragraph or a word. */
function folded(body: string) {
  const head = body.slice(0, FOLD_CHARS);
  const line = head.lastIndexOf('\n');
  const cut = line > FOLD_CHARS / 2 ? line : head.lastIndexOf(' ');
  return `${head.slice(0, cut > 0 ? cut : FOLD_CHARS).trimEnd()}…`;
}

const AVATAR = 42;

type PostProps = {
  post: FeedPost;
  emojis: string[];
  width: number;
  now: number;
  /** Published after the last visit: a pink dot beside its time. */
  fresh?: boolean;
  busyEmoji?: string | null;
  votingPoll?: boolean;
  onReact: (emoji: string) => void;
  onVote: (option: string) => void;
  onOpenEvent: (id: string) => void;
  onMore: () => void;
  onShare: () => void;
};

export function FeedPostView({ post, emojis, width, now, fresh = false, busyEmoji, votingPoll = false, onReact, onVote, onOpenEvent, onMore, onShare }: PostProps) {
  const [picker, setPicker] = useState(false);
  const long = post.body.length > FOLD_CHARS;
  const [expanded, setExpanded] = useState(false);
  const [burst, setBurst] = useState(0);
  // The column beside the Espacio's mark.
  const column = width - AppSpacing.lg * 2 - AVATAR - AppSpacing.md;
  const favorite = emojis[0];

  const react = (emoji: string) => {
    setPicker(false);
    onReact(emoji);
  };

  // A double tap on the photos adds the first emoji (never takes it away).
  const doubleTap = () => {
    if (!favorite) return;
    setBurst(value => value + 1);
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!busyEmoji && !post.reactions.some(reaction => reaction.emoji === favorite && reaction.mine)) onReact(favorite);
  };
  const tap = Gesture.Tap().numberOfTaps(2).maxDelay(260).onEnd((_event, success) => {
    if (success) scheduleOnRN(doubleTap);
  });

  const meta = [post.space.kind, feedWhen(post.createdAt, now), post.edited ? t('components.feed.feedUi.editado') : null].filter(Boolean).join(' · ');

  return (
    <View style={styles.post}>
      {post.pinned && (
        <View style={styles.pinnedRow} accessibilityLabel={t('components.feed.feedUi.fijadoArriba')}>
          <View style={styles.pinnedIcon}><CustomIcon name="pin" size={14} color={AppColors.textSecondary} /></View>
          <ThemedText style={styles.pinnedText}>{t('components.feed.feedUi.fijado')}</ThemedText>
        </View>
      )}

      <View style={styles.postRow}>
        <SpaceAvatar space={post.space} size={AVATAR} />

        <View style={styles.postColumn}>
          <View style={styles.postHeader}>
            <View style={styles.postHeaderText}>
              <View style={styles.nameRow}>
                <ThemedText numberOfLines={1} style={styles.spaceName}>{post.space.name}</ThemedText>
                {post.space.official && <OfficialSeal size={16} />}
              </View>
              <View style={styles.metaRow}>
                {fresh && <View style={styles.freshDot} accessibilityLabel={t('components.notifications.notificationRow.nueva')} />}
                <ThemedText numberOfLines={1} style={styles.meta}>{meta}</ThemedText>
              </View>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t('components.feed.feedUi.masOpciones')} hitSlop={6} onPress={onMore} style={({ pressed }) => [styles.moreButton, pressed && AppPressed]}>
              <CustomIcon name="more" size={20} color={AppColors.textSecondary} />
            </Pressable>
          </View>

          {!!post.body && (
            <View style={styles.bodyWrap}>
              <FeedMarkdown source={long && !expanded ? folded(post.body) : post.body} />
              {long && (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setExpanded(value => !value)} style={({ pressed }) => pressed && AppPressed}>
                  <ThemedText style={styles.more}>{expanded ? t('anniversary.verMenos') : t('components.events.eventUi.verMas')}</ThemedText>
                </Pressable>
              )}
            </View>
          )}

          {!!post.poll && <View style={styles.bleed}><FeedPollView poll={post.poll} now={now} busy={votingPoll} onVote={onVote} /></View>}

          {post.images.length > 0 && (
            <GestureDetector gesture={tap}>
              <View accessibilityHint={favorite ? t('components.feed.feedUi.tocaDosVecesParaReaccionar', { favorite }) : undefined}>
                <FeedMedia images={post.images} width={column} />
                {!!favorite && <Burst emoji={favorite} play={burst} />}
              </View>
            </GestureDetector>
          )}

          {!!post.event && <View style={styles.bleed}><FeedEventCard event={post.event} onPress={post.event.missing ? undefined : () => onOpenEvent(post.event!.id)} /></View>}

          {post.tags.length > 0 && (
            <View style={styles.tags}>
              {post.tags.map(tag => <ThemedText key={tag} style={styles.tag}>#{tag}</ThemedText>)}
            </View>
          )}

          <View style={styles.actions}>
            <ReactionChips reactions={post.reactions} busyEmoji={busyEmoji} open={picker} onToggleOpen={() => setPicker(value => !value)} onReact={react} />
            <View style={styles.spacer} />
            <Pressable accessibilityRole="button" accessibilityLabel={t('common.compartir')} onPress={onShare} style={({ pressed }) => [styles.iconButton, pressed && AppPressed]}>
              <CustomIcon name="share" size={21} color={AppColors.textSecondary} />
            </Pressable>
          </View>

          {picker && <ReactionPicker emojis={emojis} reactions={post.reactions} busyEmoji={busyEmoji} onReact={react} />}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFill,
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: AppRadii.pill,
  },
  avatarImage: {
    borderRadius: AppRadii.pill,
  },
  avatarText: {
    fontFamily: 'DMSans_700Bold',
    letterSpacing: -0.3,
    color: AppColors.textPrimary,
  },
  stories: {
    gap: 4,
    paddingHorizontal: AppSpacing.sm,
    paddingBottom: 14,
  },
  story: {
    width: STORY_SLOT,
    alignItems: 'center',
    gap: 6,
  },
  storyRing: {
    width: STORY,
    height: STORY,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: AppRadii.pill,
    borderWidth: 2,
    borderColor: AppColors.surface,
  },
  storyRingFresh: {
    borderWidth: 2.5,
    borderColor: AppColors.accent,
  },
  storyAll: {
    width: STORY - 8,
    height: STORY - 8,
    backgroundColor: AppColors.controlActive,
  },
  storyLabel: {
    width: STORY_SLOT - 4,
    textAlign: 'center',
    fontFamily: 'DMSans_500Medium',
    fontSize: 12,
    lineHeight: 16,
    color: AppColors.textSecondary,
  },
  storyLabelSelected: {
    fontFamily: 'DMSans_700Bold',
    color: AppColors.textPrimary,
  },
  drop: {
    position: 'absolute',
    left: 0,
    bottom: 4,
    width: DROP,
    height: 4,
    borderRadius: AppRadii.pill,
    backgroundColor: AppColors.controlActive,
  },
  compactWrap: {
    position: Platform.OS === 'web' ? ('fixed' as 'absolute') : 'absolute',
    left: 0,
    right: 0,
    zIndex: 10,
    alignItems: 'center',
  },
  compact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    maxWidth: '94%',
    padding: 4,
    overflow: 'hidden',
    borderRadius: AppRadii.pill,
  },
  compactFill: {
    borderWidth: 1,
    borderColor: AppColors.glassBorder,
    backgroundColor: AppColors.glassFill,
  },
  compactItem: {
    height: COMPACT + 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 3,
    borderRadius: AppRadii.pill,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  compactItemLit: {
    backgroundColor: AppColors.overlay,
  },
  compactItemChosen: {
    paddingRight: 12,
    backgroundColor: AppColors.controlActive,
  },
  compactRing: {
    width: COMPACT,
    height: COMPACT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: AppRadii.pill,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  compactRingFresh: {
    borderColor: AppColors.accent,
  },
  compactAll: {
    width: COMPACT - 4,
    height: COMPACT - 4,
    backgroundColor: AppColors.surfaceSoft,
  },
  compactAllChosen: {
    backgroundColor: AppColors.controlOnActive,
  },
  compactLabel: {
    maxWidth: 120,
    fontFamily: 'DMSans_700Bold',
    fontSize: 13,
    lineHeight: 17,
    color: AppColors.controlOnActive,
  },
  media: {
    overflow: 'hidden',
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: AppColors.hairline,
    backgroundColor: AppColors.surface,
  },
  mediaRow: {
    flexDirection: 'row',
    gap: GAP,
  },
  mediaColumn: {
    gap: GAP,
  },
  mediaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
  },
  moreCover: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AppColors.scrim,
  },
  moreText: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 24,
    lineHeight: 28,
    letterSpacing: -0.5,
    color: AppColors.textOnDark,
  },
  burstWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  burst: {
    width: 120,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  burstEmoji: {
    fontSize: 84,
    lineHeight: 100,
  },
  post: {
    gap: AppSpacing.sm,
    paddingTop: AppSpacing.lg,
    paddingBottom: AppSpacing.xs,
    paddingHorizontal: AppSpacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: AppColors.separator,
  },
  pinnedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  pinnedIcon: {
    width: AVATAR,
    alignItems: 'flex-end',
  },
  pinnedText: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 13,
    lineHeight: 18,
    color: AppColors.textSecondary,
  },
  postRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: AppSpacing.md,
  },
  postColumn: {
    flex: 1,
    minWidth: 0,
    gap: AppSpacing.md,
  },
  postHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: AppSpacing.sm,
    minHeight: AVATAR,
  },
  postHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
    paddingTop: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  spaceName: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 16,
    lineHeight: 21,
    letterSpacing: -0.3,
    flexShrink: 1,
    color: AppColors.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  freshDot: {
    width: 7,
    height: 7,
    borderRadius: AppRadii.pill,
    backgroundColor: AppColors.accent,
  },
  meta: {
    flexShrink: 1,
    fontFamily: 'DMSans_500Medium',
    fontSize: 13,
    lineHeight: 18,
    color: AppColors.textSecondary,
  },
  moreButton: {
    width: 32,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -6,
    borderRadius: AppRadii.pill,
  },
  bodyWrap: {
    gap: AppSpacing.xs,
    marginTop: -6,
  },
  // Polls and event cards keep their own side margins; in the column they sit flush.
  bleed: {
    marginHorizontal: -AppSpacing.lg,
  },
  more: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 15,
    lineHeight: 22,
    color: AppColors.textSecondary,
  },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: AppSpacing.sm,
  },
  tag: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 14,
    lineHeight: 18,
    color: AppColors.textSecondary,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginLeft: -4,
    marginRight: -10,
  },
  chip: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 9,
    paddingRight: 11,
    borderRadius: AppRadii.pill,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: AppColors.surface,
  },
  chipMine: {
    backgroundColor: AppColors.accentTint,
    borderColor: AppColors.accent,
  },
  chipEmoji: {
    fontSize: 16,
    lineHeight: 20,
  },
  chipCount: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 14,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
    color: AppColors.textPrimary,
  },
  chipCountMine: {
    fontFamily: 'DMSans_700Bold',
  },
  iconButton: {
    width: AppTouch.minimum,
    height: AppTouch.minimum,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: AppRadii.pill,
  },
  iconButtonOpen: {
    width: 32,
    height: 32,
    marginHorizontal: 6,
    backgroundColor: AppColors.controlActive,
  },
  spacer: {
    flex: 1,
  },
  picker: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    gap: 2,
    marginTop: -4,
    marginBottom: AppSpacing.sm,
    padding: 5,
    borderRadius: AppRadii.pill,
    borderWidth: 1,
    borderColor: AppColors.glassBorder,
    backgroundColor: AppColors.surface,
    boxShadow: '0px 12px 28px rgba(0, 0, 0, 0.35)', // i18n-ignore
    transformOrigin: 'left top', // i18n-ignore
  },
  pickerItem: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: AppRadii.pill,
  },
  pickerItemMine: {
    backgroundColor: AppColors.accentTint,
  },
  pickerItemPressed: {
    transform: [{ scale: 1.18 }],
  },
  pickerEmoji: {
    fontSize: 25,
    lineHeight: 30,
  },
});
