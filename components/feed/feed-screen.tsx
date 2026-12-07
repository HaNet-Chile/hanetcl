import { TAB_BAR_CLEARANCE } from '@/components/AppTabBar';
import { tabBarScrollProps } from '@/services/tab-bar-minimize';
import { WIDE_PAGE, useWide } from '@/components/ui/wide-page';
import { useContentWidth } from '@/hooks/use-desktop-layout';
import { eventBar, useEventBar } from '@/components/events/event-bar-store';
import { markdownToPlain } from '@/components/feed/feed-markdown';
import { CompactSpaces, FeedPostView, SpaceStories } from '@/components/feed/feed-ui';
import { StoryShareSheet, storyShareAvailable } from '@/components/share/story-share';
import type { StoryItem } from '@/components/share/story-share';
import { ThemedText } from '@/components/themed-text';
import { CustomIcon } from '@/components/ui/custom-icon';
import { HanetButton } from '@/components/ui/hanet-button';
import { HanetDialog } from '@/components/ui/hanet-dialog';
import { AppColors, AppSpacing } from '@/constants/design-tokens';
import { getFeedSeenAt, setFeedSeenAt } from '@/services/feed-seen';
import { describeAuthError, useSession } from '@/services/auth-service';
import { REPORT_REASONS, pickSpaceImage, setFeedSpaceImage, uploadFeedImage, canShareAsStory, deleteFeedPost, listFeed, reportFeedPost, setFeedPostPinned, spaceGroup, toggleFeedReaction, voteFeedPoll } from '@/services/feed-service';
import type { Feed, FeedPost, FeedSpace } from '@/services/feed-service';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCached } from '@/services/cache';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, RefreshControl, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FrostedScreen, withTopInset } from '@/components/ui/frosted-screen';
import { t } from '@/i18n';

const MAX_WIDTH = 480;
// Beside the side navigation (wide web window) the posts read in a wider
// column, centered like any feed on a computer.
const WIDE_WIDTH = 680;

type Dialog =
  | { kind: 'more'; post: FeedPost }
  | { kind: 'delete'; post: FeedPost }
  | { kind: 'report'; post: FeedPost }
  | { kind: 'share'; post: FeedPost }
  | { kind: 'space'; space: FeedSpace }
  | null;

/**
 * The Feed, or with `tag` only its posts with that tag (the Aniversario's
 * avisos, app/anniversary/notices.tsx), with the same reactions and menus.
 */
export function FeedScreen({ tag, title }: { tag?: string; title?: string }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useSession();
  const { width } = useWindowDimensions();
  const wide = useWide();
  const contentArea = useContentWidth();
  const list = useRef<FlatList<FeedPost>>(null);
  const { query } = useEventBar();

  const [loadedFeed, setFeed] = useState<Feed | null>(null);
  // What the phone kept shows until this visit's load answers.
  const kept = useCached<Feed>(user ? (tag ? `feed:tag:${tag}` : 'feed') : null);
  const feed = loadedFeed ?? kept ?? null;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // An Espacio of the row on top; null is the whole feed.
  const [filter, setFilter] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ id: string; emoji: string } | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [working, setWorking] = useState(false);
  const [voting, setVoting] = useState<string | null>(null);
  const [story, setStory] = useState<StoryItem | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // The newest post of the last visit: what came after it is new. Read once
  // per visit, so the marks stay while this visit lasts.
  const [seenAt, setSeenAt] = useState<number | null | undefined>(undefined);
  // Past the row of Espacios, they stay on top shrunk into a capsule.
  const [compact, setCompact] = useState(false);
  const storiesEnd = useRef(0);
  const compactShown = useRef(false);
  const onScrollY = useCallback((y: number) => {
    const show = storiesEnd.current > 0 && y > storiesEnd.current;
    if (show === compactShown.current) return;
    compactShown.current = show;
    setCompact(show);
  }, []);
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    (tabBarScrollProps as { onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void }).onScroll?.(event);
    onScrollY(event.nativeEvent.contentOffset.y);
  }, [onScrollY]);
  // A phone's browser scrolls the page itself instead of the list.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const listen = () => onScrollY(window.scrollY);
    window.addEventListener('scroll', listen, { passive: true });
    return () => window.removeEventListener('scroll', listen);
  }, [onScrollY]);

  // Switching from the capsule keeps it on top: the new feed starts just under the row.
  const switchFromCompact = (group: string | null) => {
    setFilter(group);
    const offset = storiesEnd.current + 1;
    requestAnimationFrame(() => {
      list.current?.scrollToOffset({ offset, animated: false });
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.scrollY > offset) window.scrollTo({ top: offset });
    });
  };

  const load = useCallback(async () => {
    try {
      const next = await listFeed(tag);
      setFeed(next);
      if (!tag) {
        const before = await getFeedSeenAt();
        setSeenAt(current => (current === undefined ? before : current));
        const newest = Math.max(0, ...next.posts.map(post => post.createdAt ?? 0));
        if (newest > (before ?? 0)) setFeedSeenAt(newest);
      }
      setNow(Date.now());
      setError(null);
    } catch (loadError) {
      setError(describeAuthError(loadError, t('components.feed.feedScreen.noPudimosCargarElFeed')));
    }
  }, [tag]);

  // Reloads on coming back from the form; the next visit marks what is new again.
  useFocusEffect(useCallback(() => {
    if (user) void load();
    return () => setSeenAt(undefined);
  }, [load, user]));

  // On the first visit nothing is marked: everything would be "new".
  const isFresh = useCallback((post: FeedPost) => seenAt != null && (post.createdAt ?? 0) > seenAt, [seenAt]);
  const freshGroups = useMemo(() => new Set((feed?.posts ?? []).filter(isFresh).map(post => spaceGroup(post.space.key))), [feed, isFresh]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const editable = useMemo(() => new Set((feed?.publishAs ?? []).map(space => space.key)), [feed]);

  const term = query.trim().toLocaleLowerCase('es');
  const visible = useMemo(() => (feed?.posts ?? []).filter(post => {
    if (filter && spaceGroup(post.space.key) !== filter) return false;
    if (!term) return true;
    return [post.body, post.space.name, ...post.tags].some(value => value.toLocaleLowerCase('es').includes(term));
  }), [feed, filter, term]);

  // Arriving from the Home's search: the feed opens on the post that was found.
  const { post: foundPost } = useLocalSearchParams<{ post?: string }>();
  const scrollOffset = insets.top + 8;
  useEffect(() => {
    if (!foundPost || tag) return;
    const position = visible.findIndex(post => post.id === foundPost);
    if (position < 0) return;
    // Once the list has drawn its rows.
    const timer = setTimeout(() => {
      list.current?.scrollToIndex({ index: position, animated: false, viewOffset: scrollOffset });
      router.setParams({ post: undefined });
    }, 60);
    return () => clearTimeout(timer);
  }, [foundPost, router, scrollOffset, tag, visible]);

  const contentWidth = wide ? Math.min(contentArea - WIDE_PAGE.gutter * 2, WIDE_WIDTH) : Math.min(width, MAX_WIDTH);
  const canPublish = (feed?.publishAs.length ?? 0) > 0;

  // Publishing goes in the bar's menu, while this screen is in front.
  useFocusEffect(useCallback(() => {
    if (!canPublish) return;
    eventBar.setCompose({
      label: tag ? t('common.publicarUnAviso') : t('components.feed.feedScreen.crearPublicacion'),
      onPress: () => router.push(tag ? { pathname: '/feed-post', params: { tag } } : '/feed-post'),
    });
    return () => eventBar.setCompose(null);
  }, [canPublish, router, tag]));

  const updatePost = (id: string, change: (post: FeedPost) => FeedPost) =>
    setFeed(current => (current ? { ...current, posts: current.posts.map(post => (post.id === id ? change(post) : post)) } : current));

  const react = async (post: FeedPost, emoji: string) => {
    if (busy) return;
    setBusy({ id: post.id, emoji });
    setNotice(null);
    // Shows the change at once and settles on what the backend counted.
    const before = post.reactions;
    const had = before.find(reaction => reaction.emoji === emoji);
    const guess = had
      ? before.map(reaction => (reaction.emoji === emoji ? { ...reaction, count: reaction.count + (reaction.mine ? -1 : 1), mine: !reaction.mine } : reaction))
      : [...before, { emoji, count: 1, mine: true }];
    const order = (reactions: FeedPost['reactions']) => (feed?.emojis ?? [])
      .map(item => reactions.find(reaction => reaction.emoji === item))
      .filter((reaction): reaction is FeedPost['reactions'][number] => !!reaction && reaction.count > 0);
    updatePost(post.id, item => ({ ...item, reactions: order(guess) }));
    if (Platform.OS !== 'web') void Haptics.selectionAsync();
    try {
      const result = await toggleFeedReaction(post.id, emoji);
      updatePost(post.id, item => ({
        ...item,
        reactions: order(item.reactions.some(reaction => reaction.emoji === emoji)
          ? item.reactions.map(reaction => (reaction.emoji === emoji ? result : reaction))
          : [...item.reactions, result]),
      }));
    } catch (reactError) {
      updatePost(post.id, item => ({ ...item, reactions: before }));
      setNotice(describeAuthError(reactError, t('components.feed.feedScreen.noPudimosGuardarTuReaccion')));
    } finally {
      setBusy(null);
    }
  };

  const vote = async (post: FeedPost, option: string) => {
    if (voting) return;
    setVoting(post.id);
    setNotice(null);
    try {
      const poll = await voteFeedPoll(post.id, option);
      updatePost(post.id, item => ({ ...item, poll }));
      if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (voteError) {
      setNotice(describeAuthError(voteError, t('components.feed.feedScreen.noPudimosGuardarTuVoto')));
    } finally {
      setVoting(null);
    }
  };

  // The school's and the CEE's posts can also go out as a story image.
  const share = (post: FeedPost) => {
    if (storyShareAvailable && canShareAsStory(post)) setDialog({ kind: 'share', post });
    else shareText(post);
  };

  const shareText = (post: FeedPost) => {
    void Share.share({ message: post.body ? `${post.space.name}: ${markdownToPlain(post.body)}` : post.space.name }).catch(() => undefined);
  };

  const run = async (action: () => Promise<void>, fallback: string, done?: string) => {
    setWorking(true);
    try {
      await action();
      setDialog(null);
      if (done) setNotice(done);
      await load();
    } catch (actionError) {
      setDialog(null);
      setNotice(describeAuthError(actionError, fallback));
    } finally {
      setWorking(false);
    }
  };

  const selectedSpace = filter ? feed?.spaces.find(space => spaceGroup(space.key) === filter) : null;

  const header = (
    <View style={styles.header}>
      <View style={styles.topBar}>
        <View style={styles.titleWrap}>
          <ThemedText accessibilityRole="header" style={[styles.title, wide && styles.titleWide]}>{title ?? 'Feed y comunidad'}</ThemedText>
          {(!!tag || !!feed?.institutionName) && (
            <ThemedText numberOfLines={1} style={styles.subtitle}>{[tag && `#${tag}`, feed?.institutionName].filter(Boolean).join(' · ')}</ThemedText>
          )}
        </View>
      </View>

      {!!feed && !tag && feed.spaces.length > 0 && (
        <View onLayout={event => { const { y, height } = event.nativeEvent.layout; storiesEnd.current = Math.max(0, y + height - 40); }}>
          <SpaceStories spaces={feed.spaces} selected={filter} fresh={freshGroups} onSelect={setFilter} editable={editable} onEdit={space => setDialog({ kind: 'space', space })} />
        </View>
      )}
      {!!error && <ThemedText accessibilityLiveRegion="polite" style={styles.error}>{error}</ThemedText>}
      {!!notice && <ThemedText accessibilityLiveRegion="polite" style={styles.notice}>{notice}</ThemedText>}
    </View>
  );

  const empty = !feed ? (
    !error ? <ActivityIndicator style={styles.loader} color={AppColors.textSecondary} /> : null
  ) : (
    <View style={styles.empty}>
      <CustomIcon name="feed" size={40} color={AppColors.textSecondary} />
      <ThemedText style={styles.emptyTitle}>
        {term ? t('events.noEncontramosCoincidencias') : selectedSpace ? t('components.feed.feedScreen.nameTodaviaNoHaPublicado', { name: selectedSpace.name }) : tag ? t('components.anniversary.noticesPreview.todaviaNoHayAvisos') : t('components.feed.feedScreen.todaviaNoHayPublicaciones')}
      </ThemedText>
      <ThemedText style={styles.emptyText}>
        {term
          ? t('components.feed.feedScreen.pruebaConOtraPalabraO')
          : tag
            ? canPublish
              ? t('components.feed.feedScreen.tocaAvisosEnLaBarra', { tag })
              : t('components.feed.feedScreen.cuandoElCeeOTu')
            : canPublish
              ? t('components.feed.feedScreen.tocaFeedEnLaBarra')
              : t('components.feed.feedScreen.cuandoTuLiceoElCee')}
      </ThemedText>
    </View>
  );

  const current = dialog && 'post' in dialog ? dialog.post : undefined;
  const editingSpace = dialog?.kind === 'space' ? dialog.space : null;
  // The Espacio of a post, among those this person publishes in.
  const ownSpace = current ? feed?.publishAs.find(space => space.key === current.space.key) : undefined;

  // A new picture for an Espacio: crop it square, upload it and let the backend keep it.
  const changeSpaceImage = (space: FeedSpace, remove: boolean) => void run(async () => {
    const group = spaceGroup(space.key) as 'school' | 'cee' | 'course' | 'hanet';
    if (remove) {
      await setFeedSpaceImage(group, null);
      return;
    }
    const picked = await pickSpaceImage();
    if (!picked) return;
    await setFeedSpaceImage(group, await uploadFeedImage(picked));
  }, t('components.feed.feedScreen.noPudimosCambiarLaImagen'));

  return (
    <FrostedScreen style={styles.container}>
      <FlatList
        onScroll={onScroll}
        scrollEventThrottle={16}
        ref={list}
        data={visible}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <FeedPostView
            post={item}
            emojis={feed?.emojis ?? []}
            width={contentWidth}
            now={now}
            fresh={isFresh(item)}
            busyEmoji={busy?.id === item.id ? busy.emoji : null}
            votingPoll={voting === item.id}
            onReact={emoji => void react(item, emoji)}
            onVote={option => void vote(item, option)}
            onOpenEvent={eventId => router.push({ pathname: '/event-detail', params: { id: eventId } })}
            onMore={() => setDialog({ kind: 'more', post: item })}
            onShare={() => share(item)}
          />
        )}
        ListHeaderComponent={header}
        // Posts have no fixed height: get near first, then land on the row.
        onScrollToIndexFailed={info => {
          list.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
          setTimeout(() => list.current?.scrollToIndex({ index: info.index, animated: false, viewOffset: scrollOffset }), 80);
        }}
        ListEmptyComponent={empty ?? undefined}
        contentContainerStyle={withTopInset([styles.content, wide && styles.contentWide], insets.top)}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={AppColors.accent} progressViewOffset={insets.top} />}
      />

      {compact && !tag && !!feed && feed.spaces.length > 0 && (
        <CompactSpaces spaces={feed.spaces} selected={filter} fresh={freshGroups} top={insets.top + 6} onSelect={switchFromCompact} />
      )}

      <HanetDialog
        visible={dialog?.kind === 'more'}
        onRequestClose={() => !working && setDialog(null)}
        dismissOnBackdrop={!working}
        title={current?.space.name}
      >
        <View style={styles.dialogButtons}>
          {current?.canEdit && (
            <HanetButton label={t('common.editar')} variant="surface" disabled={working} onPress={() => { setDialog(null); router.push({ pathname: '/feed-post', params: { id: current.id } }); }} />
          )}
          {current?.canPin && (
            <HanetButton
              label={current.pinned ? t('components.feed.feedScreen.quitarDeArriba') : t('feedPost.fijarArriba')}
              variant="surface"
              disabled={working}
              onPress={() => void run(() => setFeedPostPinned(current.id, !current.pinned), t('components.feed.feedScreen.noPudimosCambiarLaPublicacion'))}
            />
          )}
          {current?.canEdit && (
            <HanetButton label={t('common.eliminar')} variant="surface" disabled={working} onPress={() => setDialog({ kind: 'delete', post: current })} />
          )}
          {!!ownSpace && (
            <HanetButton label={t('components.feed.feedScreen.cambiarImagenDelEspacio')} variant="surface" disabled={working} onPress={() => setDialog({ kind: 'space', space: ownSpace })} />
          )}
          {current && !current.canEdit && (
            <HanetButton label={t('components.feed.feedScreen.reportar')} variant="surface" disabled={working} onPress={() => setDialog({ kind: 'report', post: current })} />
          )}
          <HanetButton label={t('common.cancelar')} variant="surface" disabled={working} onPress={() => setDialog(null)} />
        </View>
      </HanetDialog>

      <HanetDialog
        visible={dialog?.kind === 'space'}
        onRequestClose={() => !working && setDialog(null)}
        dismissOnBackdrop={!working}
        title={editingSpace ? t('components.feed.feedScreen.imagenDeName', { name: editingSpace.name }) : undefined}
        body={t('components.feed.feedScreen.seVeEnElFeed')}
      >
        <View style={styles.dialogButtons}>
          <HanetButton
            label={working ? t('common.subiendo') : t('eventForm.elegirImagen')}
            variant="primary"
            disabled={working}
            onPress={() => editingSpace && changeSpaceImage(editingSpace, false)}
          />
          {!!editingSpace?.imageUrl && (
            <HanetButton label={t('components.feed.feedScreen.quitarImagen')} variant="surface" disabled={working} onPress={() => changeSpaceImage(editingSpace, true)} />
          )}
          <HanetButton label={t('common.cancelar')} variant="surface" disabled={working} onPress={() => setDialog(null)} />
        </View>
      </HanetDialog>

      <HanetDialog
        visible={dialog?.kind === 'share'}
        onRequestClose={() => setDialog(null)}
        dismissOnBackdrop
        title={t('components.feed.feedScreen.compartirPublicacion')}
      >
        <View style={styles.dialogButtons}>
          <HanetButton label={t('eventDetail.comoHistoria')} variant="primary" onPress={() => { if (current) setStory({ kind: 'post', post: current }); setDialog(null); }} />
          <HanetButton label={t('components.feed.feedScreen.comoTexto')} variant="surface" onPress={() => { if (current) shareText(current); setDialog(null); }} />
          <HanetButton label={t('common.cancelar')} variant="surface" onPress={() => setDialog(null)} />
        </View>
      </HanetDialog>

      <StoryShareSheet item={story} onClose={() => setStory(null)} />

      <HanetDialog
        visible={dialog?.kind === 'delete'}
        onRequestClose={() => !working && setDialog(null)}
        dismissOnBackdrop={!working}
        title={t('components.feed.feedScreen.eliminarEstaPublicacion')}
        body={t('components.feed.feedScreen.desapareceDelFeedParaTodos')}
      >
        <View style={styles.dialogButtons}>
          <HanetButton
            label={working ? t('common.eliminando') : t('common.eliminar')}
            variant="accent"
            disabled={working}
            onPress={() => current && void run(() => deleteFeedPost(current.id), t('components.feed.feedScreen.noPudimosEliminarLaPublicacion'))}
          />
          <HanetButton label={t('common.cancelar')} variant="surface" disabled={working} onPress={() => setDialog(null)} />
        </View>
      </HanetDialog>

      <HanetDialog
        visible={dialog?.kind === 'report'}
        onRequestClose={() => !working && setDialog(null)}
        dismissOnBackdrop={!working}
        title={t('components.feed.feedScreen.porQueLaReportas')}
        body={t('components.feed.feedScreen.loRevisaLaAdministracionDe')}
      >
        <View style={styles.dialogButtons}>
          {REPORT_REASONS.map(reason => (
            <HanetButton
              key={reason.value}
              label={reason.label}
              variant="surface"
              disabled={working}
              onPress={() => current && void run(() => reportFeedPost(current.id, reason.value), t('components.feed.feedScreen.noPudimosEnviarElReporte'), t('components.feed.feedScreen.graciasEnviamosTuReporte'))}
            />
          ))}
          <HanetButton label={t('common.cancelar')} variant="surface" disabled={working} onPress={() => setDialog(null)} />
        </View>
      </HanetDialog>
    </FrostedScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AppColors.canvas,
  },
  content: {
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
    paddingBottom: TAB_BAR_CLEARANCE + AppSpacing.xxl,
  },
  contentWide: {
    maxWidth: WIDE_WIDTH,
    paddingTop: WIDE_PAGE.top,
  },
  header: {
    gap: AppSpacing.md,
    paddingBottom: AppSpacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: AppColors.separator,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    paddingHorizontal: AppSpacing.lg,
    paddingTop: AppSpacing.sm,
  },
  titleWrap: {
    flex: 1,
  },
  titleWide: {
    fontSize: 40,
    lineHeight: 46,
    letterSpacing: -1.6,
  },
  title: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -1.1,
    color: AppColors.textPrimary,
  },
  subtitle: {
    fontFamily: 'DMSans_500Medium',
    fontSize: 13,
    lineHeight: 18,
    color: AppColors.textSecondary,
  },
  spaces: {
    gap: 6,
    paddingHorizontal: AppSpacing.md,
    paddingBottom: AppSpacing.sm,
  },
  loader: {
    marginTop: AppSpacing.xxl,
  },
  empty: {
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingHorizontal: AppSpacing.xl,
    paddingVertical: AppSpacing.xxl,
  },
  emptyTitle: {
    textAlign: 'center',
    fontFamily: 'DMSans_500Medium',
    fontSize: 19,
    lineHeight: 25,
    color: AppColors.textPrimary,
  },
  emptyText: {
    textAlign: 'center',
    fontFamily: 'DMSans_400Regular',
    fontSize: 14,
    lineHeight: 21,
    color: AppColors.textSecondary,
  },
  error: {
    paddingHorizontal: AppSpacing.lg,
    fontFamily: 'DMSans_500Medium',
    fontSize: 14,
    lineHeight: 20,
    color: AppColors.errorText,
  },
  notice: {
    paddingHorizontal: AppSpacing.lg,
    fontFamily: 'DMSans_500Medium',
    fontSize: 14,
    lineHeight: 20,
    color: AppColors.textSecondary,
  },
  dialogButtons: {
    gap: AppSpacing.sm,
  },
});
