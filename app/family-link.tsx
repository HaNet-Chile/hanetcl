import { ThemedText } from '@/components/themed-text';
import { FrostedScreen, withTopInset } from '@/components/ui/frosted-screen';
import { HanetButton } from '@/components/ui/hanet-button';
import { HanetChip } from '@/components/ui/hanet-chip';
import { PageHeader } from '@/components/ui/page-header';
import { AppColors, AppRadii, AppSpacing, AppTouch, AppType } from '@/constants/design-tokens';
import { t } from '@/i18n';
import { describeAuthError, useSession } from '@/services/auth-service';
import { dropCached } from '@/services/cache';
import {
  RELATIONS,
  cleanFamilyCode,
  formatFamilyCode,
  previewFamilyInvite,
  redeemFamilyInvite,
  type InvitePreview,
  type Relation,
} from '@/services/family-service';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// HaNet Familias, the guardian's side (functions/family.js): instead of the
// institution's four words, the code their student made in Configuraciones.
// Opened from "Unirse a HaNet" and from Inicio Familias → Agregar estudiante.

const TERMS_URL = 'https://id.hanet.muxp.art/terminos';

function relationLabel(relation: Relation) {
  switch (relation) {
    case 'madre': return t('familyLink.madre');
    case 'padre': return t('familyLink.padre');
    case 'tutor': return t('familyLink.tutorA');
    default: return t('familyLink.apoderadoA');
  }
}

function Check({ checked, label, onPress }: { checked: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={({ pressed }) => [styles.check, pressed && styles.pressed]}
    >
      <View style={[styles.box, checked && styles.boxOn]}>
        {checked && <Ionicons name="checkmark" size={15} color={AppColors.textOnDark} />}
      </View>
      <ThemedText style={styles.checkText}>{label}</ThemedText>
    </Pressable>
  );
}

export default function FamilyLinkScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { signOut } = useSession();

  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [relation, setRelation] = useState<Relation | null>(null);
  const [adult, setAdult] = useState(false);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clean = cleanFamilyCode(code);
  const complete = clean.length === 9;
  const ready = !!preview && !!relation && (!preview.needsDeclaration || (adult && terms));

  const search = async () => {
    if (!complete || busy) return;
    setBusy(true);
    setError(null);
    try {
      setPreview(await previewFamilyInvite(clean));
    } catch (cause) {
      setError(describeAuthError(cause, t('familyLink.noPudimosRevisarElCodigo')));
    } finally {
      setBusy(false);
    }
  };

  const link = async () => {
    if (!ready || !relation || busy) return;
    setBusy(true);
    setError(null);
    try {
      await redeemFamilyInvite({ code: clean, relation, adult, terms });
      dropCached('family-wards');
      router.replace('/family');
    } catch (cause) {
      setError(describeAuthError(cause, t('familyLink.noPudimosVincularte')));
      setBusy(false);
    }
  };

  const back = () => {
    if (preview) {
      setPreview(null);
      setError(null);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/join-beta');
  };

  return (
    <FrostedScreen style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={withTopInset(styles.page, insets.top)} keyboardShouldPersistTaps="handled">
          <Pressable accessibilityRole="button" accessibilityLabel={t('familyLink.volver')} onPress={back} hitSlop={8} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
            <Ionicons name="chevron-back" size={20} color={AppColors.textPrimary} />
          </Pressable>

          {!preview ? (
            <>
              <PageHeader
                eyebrow={t('familyLink.hanetFamilias')}
                title={t('familyLink.codigoDeTuEstudiante')}
                intro={t('familyLink.pideseloATuEstudianteLo')}
              />
              <TextInput
                accessibilityLabel={t('familyLink.codigoDeTuEstudiante')}
                value={formatFamilyCode(clean)}
                onChangeText={text => { setCode(cleanFamilyCode(text)); setError(null); }}
                onSubmitEditing={() => void search()}
                autoCapitalize="characters"
                autoCorrect={false}
                autoComplete="off"
                spellCheck={false}
                autoFocus
                maxLength={11}
                selectionColor={AppColors.accent}
                editable={!busy}
                style={[styles.codeInput, !!error && styles.codeInputError]}
              />
              <ThemedText style={styles.hint}>{t('familyLink.nueveLetrasYNumerosSirve')}</ThemedText>
              {!!error && <ThemedText accessibilityLiveRegion="assertive" style={styles.error}>{error}</ThemedText>}
              <HanetButton label={busy ? t('familyLink.buscando') : t('familyLink.buscar')} variant="accent" disabled={!complete || busy} onPress={() => void search()} />
            </>
          ) : (
            <>
              <PageHeader eyebrow={t('familyLink.hanetFamilias')} title={t('familyLink.esTuEstudiante')} />
              <View style={styles.student}>
                <View style={styles.avatar}><Ionicons name="person" size={20} color={AppColors.textPrimary} /></View>
                <View style={styles.flex}>
                  <ThemedText style={styles.studentName}>{preview.student.name}</ThemedText>
                  <ThemedText style={styles.studentMeta}>
                    {[preview.student.courseId, preview.institutionName].filter(Boolean).join(' · ')}
                  </ThemedText>
                </View>
              </View>

              <ThemedText style={styles.section}>{t('familyLink.eresSu')}</ThemedText>
              <View style={styles.chips}>
                {RELATIONS.map(item => (
                  <HanetChip key={item} label={relationLabel(item)} selected={relation === item} onPress={() => setRelation(item)} />
                ))}
              </View>

              {preview.needsDeclaration && (
                <View style={styles.checks}>
                  <Check checked={adult} onPress={() => setAdult(value => !value)} label={t('familyLink.soyMayorDeEdadY')} />
                  <Check checked={terms} onPress={() => setTerms(value => !value)} label={t('familyLink.leiLosTerminosYCondiciones')} />
                  <Pressable accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(TERMS_URL)} hitSlop={6} style={({ pressed }) => pressed && styles.pressed}>
                    <ThemedText style={styles.link}>{t('familyLink.leerLosTerminos')}</ThemedText>
                  </Pressable>
                </View>
              )}

              <View style={styles.note}>
                <ThemedText style={styles.noteText}>{t('familyLink.siTieneMenosDe14')}</ThemedText>
              </View>

              {!!error && <ThemedText accessibilityLiveRegion="assertive" style={styles.error}>{error}</ThemedText>}
              <HanetButton label={busy ? t('familyLink.vinculando') : t('familyLink.vincular')} variant="accent" disabled={!ready || busy} onPress={() => void link()} />
              <HanetButton label={t('familyLink.noEsMiEstudiante')} variant="surface" disabled={busy} onPress={() => { setPreview(null); setCode(''); }} />
            </>
          )}

          <Pressable accessibilityRole="button" onPress={() => void signOut()} style={({ pressed }) => [styles.switchAccount, pressed && styles.pressed]}>
            <ThemedText style={styles.switchText}>{t('familyLink.usarOtraCuenta')}</ThemedText>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </FrostedScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AppColors.canvas },
  flex: { flex: 1 },
  page: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: AppSpacing.lg, paddingBottom: 60, gap: AppSpacing.lg },
  back: { width: AppTouch.minimum, height: AppTouch.minimum, borderRadius: AppRadii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.surface, marginTop: AppSpacing.sm },
  codeInput: {
    height: 64,
    borderRadius: AppRadii.lg,
    borderCurve: 'continuous',
    borderWidth: 2,
    borderColor: AppColors.surface,
    backgroundColor: AppColors.surface,
    textAlign: 'center',
    fontFamily: 'DMSans_700Bold',
    fontSize: 26,
    letterSpacing: 3,
    color: AppColors.textPrimary,
    outlineStyle: 'none' as never,
  },
  codeInputError: { borderColor: AppColors.accent },
  hint: { ...AppType.footnote, color: AppColors.textSecondary, textAlign: 'center' },
  error: { ...AppType.footnote, fontFamily: 'DMSans_700Bold', color: AppColors.errorText },
  student: { flexDirection: 'row', alignItems: 'center', gap: AppSpacing.md, padding: AppSpacing.lg, borderRadius: AppRadii.lg, borderCurve: 'continuous', backgroundColor: AppColors.surface },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.surfaceRaised },
  studentName: { ...AppType.headline, color: AppColors.textPrimary },
  studentMeta: { ...AppType.footnote, color: AppColors.textSecondary },
  section: { ...AppType.footnote, fontFamily: 'DMSans_700Bold', color: AppColors.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: AppSpacing.sm },
  checks: { gap: AppSpacing.md },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: AppSpacing.md, minHeight: AppTouch.minimum },
  box: { width: 22, height: 22, marginTop: 1, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.surfaceMuted },
  boxOn: { backgroundColor: AppColors.accent },
  checkText: { flex: 1, ...AppType.callout, color: AppColors.textPrimary },
  link: { ...AppType.footnote, fontFamily: 'DMSans_700Bold', color: AppColors.textSecondary, textDecorationLine: 'underline' },
  note: { padding: AppSpacing.lg, borderRadius: AppRadii.lg, borderCurve: 'continuous', backgroundColor: AppColors.surface },
  noteText: { ...AppType.footnote, color: AppColors.textSecondary },
  switchAccount: { minHeight: AppTouch.minimum, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: AppSpacing.lg },
  switchText: { ...AppType.footnote, color: AppColors.textSecondary, textDecorationLine: 'underline' },
  pressed: { opacity: 0.6 },
});
