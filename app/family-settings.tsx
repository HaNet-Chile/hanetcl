import { ThemedText } from '@/components/themed-text';
import { SettingsGroup, SettingsNote } from '@/components/settings/settings-list';
import { FrostedScreen, withTopInset } from '@/components/ui/frosted-screen';
import { HanetButton } from '@/components/ui/hanet-button';
import { HanetDialog, HanetDialogActions, dialogStyles } from '@/components/ui/hanet-dialog';
import { MessageCard } from '@/components/ui/message-card';
import { PageHeader } from '@/components/ui/page-header';
import { useWide, widePageStyle } from '@/components/ui/wide-page';
import { AppColors, AppDisplay, AppRadii, AppRowPressed, AppSpacing, AppType } from '@/constants/design-tokens';
import { useDocumentScroll } from '@/hooks/use-document-scroll';
import { t } from '@/i18n';
import { describeAuthError } from '@/services/auth-service';
import {
  answerGuardianRequest,
  createFamilyInvite,
  getMyFamily,
  rememberedCodes,
  removeGuardian,
  revokeFamilyInvite,
  type FamilyGuardian,
  type MyFamily,
  type Relation,
} from '@/services/family-service';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Configuraciones → Tu familia en HaNet (HaNet Familias, functions/family.js):
// the student invites a guardian with a one-use code, confirms whoever used it
// (from 14 years old) and, from 14, can take someone off.

function relationLabel(relation: Relation) {
  switch (relation) {
    case 'madre': return t('familySettings.madre');
    case 'padre': return t('familySettings.padre');
    case 'tutor': return t('familySettings.tutorA');
    default: return t('familySettings.apoderadoA');
  }
}

function hoursLeft(expiresAt: number, now: number) {
  return Math.max(1, Math.round((expiresAt - now) / 3600000));
}

function shortDate(ms: number | null) {
  if (!ms) return '';
  return new Date(ms).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' });
}

type IconName = keyof typeof Ionicons.glyphMap;

// What a guardian sees and doesn't, before the student shares anything
// (the flow mockup's screen 2). Shown on the empty page and under the list.
function SeeCards() {
  const sees = [
    t('familySettings.calendarDelCurso'),
    t('familySettings.tusClasesDelDia'),
    t('familySettings.notasCuandoLasDestapes'),
    t('familySettings.avisosDeLaInstitucionProximamente'),
  ];
  const hidden = [
    t('familySettings.tusEntregas'),
    t('familySettings.electividad'),
    t('familySettings.feedDelCurso'),
    t('familySettings.tuActividad'),
  ];
  const card = (title: string, items: string[], icon: IconName, color: string) => (
    <View style={styles.seeCard}>
      <ThemedText style={styles.seeTitle}>{title}</ThemedText>
      {items.map(item => (
        <View key={item} style={styles.seeItem}>
          <Ionicons name={icon} size={15} color={color} style={styles.seeIcon} />
          <ThemedText style={styles.seeBody}>{item}</ThemedText>
        </View>
      ))}
    </View>
  );
  return (
    <View style={styles.seeCards}>
      {card(t('familySettings.vaAVer'), sees, 'checkmark-circle', AppColors.accent)}
      {card(t('familySettings.noVaAVer'), hidden, 'close-circle', AppColors.textSecondary)}
    </View>
  );
}

export default function FamilySettingsScreen() {
  const pageScroll = useDocumentScroll();
  const insets = useSafeAreaInsets();
  const wide = useWide();

  const [family, setFamily] = useState<MyFamily | null>(null);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const [newCode, setNewCode] = useState<{ id: string; code: string; expiresAt: number } | null>(null);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [answering, setAnswering] = useState<FamilyGuardian | null>(null);
  const [removing, setRemoving] = useState<FamilyGuardian | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => getMyFamily().then(
    async (value) => {
      setFamily(value);
      setError(null);
      setNow(Date.now());
      setCodes(await rememberedCodes(value.invites.map(invite => invite.id)));
    },
    cause => setError(describeAuthError(cause, t('familySettings.noPudimosCargarTuFamilia'))),
  ), []);

  useEffect(() => { void load(); }, [load]);

  const invite = async () => {
    if (creating) return;
    setCreating(true);
    setActionError(null);
    try {
      const created = await createFamilyInvite();
      setCopied(false);
      setNewCode(created);
      void load();
    } catch (cause) {
      setActionError(describeAuthError(cause, t('familySettings.noPudimosCrearElCodigo')));
    } finally {
      setCreating(false);
    }
  };

  const copy = async (code: string) => {
    try {
      await Clipboard.setStringAsync(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const share = (code: string) => {
    void Share.share({
      message: t('familySettings.teInvitoAHanetFamilias', { code }),
    }).catch(() => undefined);
  };

  const revoke = async (id: string) => {
    setBusy(true);
    try {
      await revokeFamilyInvite(id);
      setNewCode(current => (current?.id === id ? null : current));
      await load();
    } catch (cause) {
      setActionError(describeAuthError(cause, t('familySettings.noPudimosAnularElCodigo')));
    } finally {
      setBusy(false);
    }
  };

  const answer = async (accept: boolean) => {
    if (!answering || busy) return;
    setBusy(true);
    try {
      await answerGuardianRequest(answering.uid, accept);
      setAnswering(null);
      await load();
    } catch (cause) {
      setActionError(describeAuthError(cause, t('familySettings.noPudimosGuardarTuRespuesta')));
      setAnswering(null);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!removing || busy) return;
    setBusy(true);
    try {
      await removeGuardian(removing.uid);
      setRemoving(null);
      await load();
    } catch (cause) {
      setActionError(describeAuthError(cause, t('familySettings.noPudimosQuitarAEsa')));
      setRemoving(null);
    } finally {
      setBusy(false);
    }
  };

  const full = !!family && family.guardians.length >= family.max;
  const empty = !!family && !family.guardians.length && !family.invites.length;

  const inviteButton = !!family && (
    <View style={styles.actions}>
      <HanetButton
        label={creating ? t('familySettings.creandoCodigo') : t('familySettings.invitarAUnApoderado')}
        variant="accent"
        disabled={creating || full}
        onPress={() => void invite()}
      />
      <SettingsNote error={!!actionError}>
        {actionError ?? (full ? t('familySettings.yaTienesMaxPersonasVinculadas', { max: family.max }) : t('familySettings.hastaMaxPersonas', { max: family.max }))}
      </SettingsNote>
    </View>
  );

  return (
    <FrostedScreen style={styles.screen}>
      <ScrollView ref={pageScroll} contentContainerStyle={withTopInset([styles.page, widePageStyle(wide, 'reading')], insets.top)} showsVerticalScrollIndicator={false}>
        {empty ? (
          <View style={styles.hero}>
            <View style={styles.heroIcon}><Ionicons name="people" size={32} color={AppColors.accent} /></View>
            <ThemedText accessibilityRole="header" style={styles.heroTitle}>{t('familySettings.tuFamiliaEnHanet')}</ThemedText>
            <ThemedText style={styles.heroIntro}>{t('familySettings.invitaATuMadrePadre')}</ThemedText>
          </View>
        ) : (
          <PageHeader
            eyebrow={t('common.configuraciones')}
            title={t('familySettings.tuFamiliaEnHanet')}
            intro={t('familySettings.invitaATuMadrePadre')}
            style={styles.header}
          />
        )}

        <View style={styles.sections}>
          {!family && error ? (
            <MessageCard message={error} onRetry={() => void load()} />
          ) : !family ? (
            <MessageCard message={t('common.cargando')} />
          ) : empty ? (
            <>
              <SeeCards />
              {inviteButton}
            </>
          ) : (
            <>
              <SettingsGroup
                title={t('familySettings.vinculados')}
                footer={family.canRemove ? t('familySettings.tocaUnNombreParaQuitar') : t('familySettings.paraQuitarAAlguienHabla')}
              >
                {family.guardians.length ? family.guardians.map(guardian => (
                  <Pressable
                    key={guardian.uid}
                    accessibilityRole="button"
                    onPress={() => (guardian.status === 'pending' ? setAnswering(guardian) : family.canRemove ? setRemoving(guardian) : undefined)}
                    style={({ pressed }) => [styles.row, pressed && AppRowPressed]}
                  >
                    <View style={styles.badge}><Ionicons name="person-outline" size={17} color={AppColors.textPrimary} /></View>
                    <View style={styles.copy}>
                      <ThemedText numberOfLines={1} style={styles.label}>{guardian.name}</ThemedText>
                      <ThemedText numberOfLines={1} style={styles.detail}>
                        {guardian.status === 'pending'
                          ? t('familySettings.relationEsperaTuConfirmacion', { relation: relationLabel(guardian.relation) })
                          : t('familySettings.relationDesdeElDate', { relation: relationLabel(guardian.relation), date: shortDate(guardian.since) })}
                      </ThemedText>
                    </View>
                    {guardian.status === 'pending'
                      ? <View style={styles.pendingPill}><ThemedText style={styles.pendingText}>{t('familySettings.confirmar')}</ThemedText></View>
                      : family.canRemove && <Ionicons name="chevron-forward" size={17} color={AppColors.textSecondary} />}
                  </Pressable>
                )) : (
                  <ThemedText style={styles.empty}>{t('familySettings.todaviaNoHayNadieVinculado')}</ThemedText>
                )}
              </SettingsGroup>

              {family.invites.length > 0 && (
                <SettingsGroup title={t('familySettings.codigosSinUsar')} footer={t('familySettings.cadaCodigoSirveUnaVez')}>
                  {family.invites.map(item => (
                    <View key={item.id} style={styles.row}>
                      <View style={styles.badge}><Ionicons name="key-outline" size={17} color={AppColors.textPrimary} /></View>
                      <View style={styles.copy}>
                        <ThemedText numberOfLines={1} style={styles.label}>{codes[item.id] ?? t('familySettings.codigoActivo')}</ThemedText>
                        <ThemedText numberOfLines={1} style={styles.detail}>{t('familySettings.venceEnHoursH', { hours: hoursLeft(item.expiresAt, now) })}</ThemedText>
                      </View>
                      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void revoke(item.id)} hitSlop={8} style={({ pressed }) => pressed && styles.pressed}>
                        <ThemedText style={styles.link}>{t('familySettings.anular')}</ThemedText>
                      </Pressable>
                    </View>
                  ))}
                </SettingsGroup>
              )}

              <SeeCards />
              {inviteButton}
            </>
          )}
        </View>
      </ScrollView>

      <HanetDialog
        visible={!!newCode}
        onRequestClose={() => setNewCode(null)}
        dismissOnBackdrop
        title={t('familySettings.codigoParaInvitar')}
        body={t('familySettings.daseloSoloATuMadre')}
      >
        {!!newCode && (
          <>
            <View style={styles.codeTile}>
              <ThemedText selectable style={styles.code}>{newCode.code}</ThemedText>
              <ThemedText style={styles.codeNote}>{t('familySettings.sirveUnaVezYVence')}</ThemedText>
            </View>
            <HanetDialogActions>
              <HanetButton label={copied ? t('familySettings.copiado') : t('familySettings.copiar')} variant="surface" onPress={() => void copy(newCode.code)} style={dialogStyles.action} />
              {Platform.OS !== 'web'
                ? <HanetButton label={t('familySettings.compartir')} variant="accent" onPress={() => share(newCode.code)} style={dialogStyles.action} />
                : <HanetButton label={t('familySettings.listo')} variant="accent" onPress={() => setNewCode(null)} style={dialogStyles.action} />}
            </HanetDialogActions>
          </>
        )}
      </HanetDialog>

      <HanetDialog
        visible={!!answering}
        onRequestClose={() => !busy && setAnswering(null)}
        dismissOnBackdrop={!busy}
        title={answering ? t('familySettings.nameEsTuRelation', { name: answering.name, relation: relationLabel(answering.relation) }) : undefined}
        body={answering ? t('familySettings.usoTuCodigoConLa', { email: answering.email ?? '' }) : undefined}
      >
        <HanetDialogActions>
          <HanetButton label={t('familySettings.noLaConozco')} variant="surface" disabled={busy} onPress={() => void answer(false)} style={dialogStyles.action} />
          <HanetButton label={busy ? t('familySettings.guardando') : t('familySettings.siConfirmar')} variant="accent" disabled={busy} onPress={() => void answer(true)} style={dialogStyles.action} />
        </HanetDialogActions>
      </HanetDialog>

      <HanetDialog
        visible={!!removing}
        onRequestClose={() => !busy && setRemoving(null)}
        dismissOnBackdrop={!busy}
        title={removing ? t('familySettings.quitarAName', { name: removing.name }) : undefined}
        body={t('familySettings.vaADejarDeVer')}
      >
        <HanetDialogActions>
          <HanetButton label={t('common.cancelar')} variant="surface" disabled={busy} onPress={() => setRemoving(null)} style={dialogStyles.action} />
          <HanetButton label={busy ? t('familySettings.quitando') : t('familySettings.quitar')} variant="accent" disabled={busy} onPress={() => void remove()} style={dialogStyles.action} />
        </HanetDialogActions>
      </HanetDialog>
    </FrostedScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AppColors.canvas },
  page: { width: '100%', maxWidth: 430, alignSelf: 'center', paddingHorizontal: AppSpacing.lg, paddingBottom: 150 },
  header: { paddingBottom: AppSpacing.xl },
  sections: { gap: AppSpacing.xl },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: AppSpacing.md, paddingHorizontal: AppSpacing.lg, paddingVertical: AppSpacing.sm },
  badge: { width: 30, height: 30, borderRadius: AppRadii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.surfaceMuted },
  copy: { flex: 1, minWidth: 0 },
  label: { ...AppType.body, color: AppColors.textPrimary },
  detail: { ...AppType.footnote, color: AppColors.textSecondary },
  empty: { ...AppType.footnote, color: AppColors.textSecondary, padding: AppSpacing.lg },
  pendingPill: { paddingHorizontal: AppSpacing.md, paddingVertical: 6, borderRadius: AppRadii.pill, backgroundColor: AppColors.accent },
  pendingText: { ...AppType.caption, fontFamily: 'DMSans_700Bold', color: AppColors.textOnDark },
  link: { ...AppType.footnote, fontFamily: 'DMSans_700Bold', color: AppColors.textSecondary },
  pressed: { opacity: 0.6 },
  hero: { alignItems: 'center', gap: AppSpacing.sm, paddingTop: AppSpacing.xxl, paddingBottom: AppSpacing.xl },
  heroIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.accentTint, marginBottom: AppSpacing.sm },
  heroTitle: { ...AppDisplay.title, color: AppColors.textPrimary, textAlign: 'center' },
  heroIntro: { ...AppType.callout, color: AppColors.textSecondary, textAlign: 'center', maxWidth: 320 },
  seeCards: { flexDirection: 'row', gap: AppSpacing.sm },
  seeCard: { flex: 1, gap: AppSpacing.sm, padding: AppSpacing.lg, borderRadius: AppRadii.lg, borderCurve: 'continuous', backgroundColor: AppColors.surface },
  seeTitle: { ...AppType.footnote, fontFamily: 'DMSans_700Bold', color: AppColors.textPrimary, marginBottom: 2 },
  seeItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  seeIcon: { marginTop: 1 },
  seeBody: { ...AppType.footnote, flex: 1, color: AppColors.textSecondary },
  actions: { gap: AppSpacing.sm },
  codeTile: { alignItems: 'center', gap: AppSpacing.xs, paddingVertical: AppSpacing.lg, borderRadius: AppRadii.lg, borderCurve: 'continuous', backgroundColor: AppColors.tile },
  code: { fontFamily: 'DMSans_700Bold', fontSize: 28, lineHeight: 34, letterSpacing: 2, color: AppColors.textOnLight },
  codeNote: { ...AppType.caption, color: AppColors.textOnLight, opacity: 0.7 },
});
