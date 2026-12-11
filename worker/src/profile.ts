import {
  emptyPersonal, emptyRecovery, normalizeContactEmail, normalizeProfilePhone, normalizeProfileText, normalizeProfileUrl,
  normalizeSocialUrl, platforms, profileLimits, profileReadiness, addedDuplicateSocialLinks, personalContactFields, recoveryContactFields,
} from '../../shared/profile';
import type { DashboardView, PersonalProfile, Platform, ProfileSection, ProfileView, RecoveryProfile, SocialLink } from '../../shared/profile';
import { requireWalletOwner } from './authorization';
import type { OwnedWallet } from '../../shared/wallets';
import type { Firestore, Write } from './firebase/client';
import type { UserDocument } from './firebase/models';
import { ApiError } from './http';
import { ownedWalletSummary, validateOwnedDocuments } from './ownedWallets';
import { profileWriteKey } from './security/rateLimits';
import { boundedInteger, exactObject, invalid, readJson, walletIdentifier } from './validation';

const personalFields = [...Object.keys(emptyPersonal), 'hiddenPersonalContacts'];
const recoveryFields = [...Object.keys(emptyRecovery), 'hiddenRecoveryContacts'];
const windowMs = 60_000;
const saveLimit = 12;

function parseLink(value: unknown, legacy = false): SocialLink | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Partial<SocialLink>;
  if (!legacy && (Object.keys(row).some((key) => !['platform', 'label', 'url', 'visible'].includes(key))
    || (row.visible !== undefined && typeof row.visible !== 'boolean'))) return null;
  const platform = legacy ? row.platform ?? 'custom' : row.platform;
  if (!platforms.includes(platform as Platform)) return null;
  const label = normalizeProfileText(row.label, profileLimits.label);
  const url = normalizeSocialUrl(row.url, platform as Platform, legacy);
  const hidden = row.visible !== undefined && row.visible !== true;
  return label && url ? { platform: platform as Platform, label, url, ...(hidden && { visible: false }) } : null;
}

function parseHiddenContacts<T extends string>(value: unknown, allowed: readonly T[], legacy: boolean): T[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > allowed.length || value.some((field) => !allowed.includes(field))) {
    return legacy ? [...allowed] : invalid();
  }
  return [...new Set(value)];
}

export function parsePersonal(value: Record<string, unknown>, legacy: boolean): PersonalProfile {
  const clean = {
    fullName: normalizeProfileText(value.fullName, profileLimits.fullName),
    professionalTitle: normalizeProfileText(value.professionalTitle, profileLimits.professionalTitle),
    bio: normalizeProfileText(value.bio, profileLimits.bio, true),
    phone: normalizeProfilePhone(value.phone),
    whatsapp: normalizeProfilePhone(value.whatsapp),
    publicEmail: normalizeContactEmail(value.publicEmail),
    website: normalizeProfileUrl(value.website),
  };
  const links = value.socialLinks;
  if (!legacy && (!clean.fullName || Object.values(clean).some((field) => field === null)
    || !Array.isArray(links) || links.length > profileLimits.socialLinks)) return invalid();
  const socialLinks = (Array.isArray(links) ? links.slice(0, profileLimits.socialLinks) : []).flatMap((row) => {
    const link = parseLink(row, legacy);
    if (!link && !legacy) return invalid();
    return link ? [link] : [];
  });
  const hiddenPersonalContacts = parseHiddenContacts(value.hiddenPersonalContacts, personalContactFields, legacy);
  return {
    fullName: clean.fullName ?? '', professionalTitle: clean.professionalTitle ?? '', bio: clean.bio ?? '',
    phone: clean.phone ?? '', whatsapp: clean.whatsapp ?? '', publicEmail: clean.publicEmail ?? '',
    website: clean.website ?? '', socialLinks, ...(hiddenPersonalContacts && { hiddenPersonalContacts }),
  };
}

export function parseRecovery(value: Record<string, unknown>, legacy: boolean): RecoveryProfile {
  const recoveryPhone = normalizeProfilePhone(value.recoveryPhone);
  const recoveryWhatsapp = normalizeProfilePhone(value.recoveryWhatsapp);
  const rewardMessage = normalizeProfileText(value.rewardMessage, profileLimits.rewardMessage, true);
  if (!legacy && (recoveryPhone === null || recoveryWhatsapp === null || rewardMessage === null)) return invalid();
  const hiddenRecoveryContacts = parseHiddenContacts(value.hiddenRecoveryContacts, recoveryContactFields, legacy);
  return { recoveryPhone: recoveryPhone ?? '', recoveryWhatsapp: recoveryWhatsapp ?? '', rewardMessage: rewardMessage ?? '',
    ...(hiddenRecoveryContacts && { hiddenRecoveryContacts }) };
}

function storedVersion(value: number | undefined) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function profileView(doc: Partial<UserDocument> | null, eligible: boolean): ProfileView {
  const personal = parsePersonal({ ...emptyPersonal, ...doc }, true);
  const recovery = parseRecovery({ ...emptyRecovery, ...doc }, true);
  return {
    personal, recovery, eligible,
    versions: { personal: storedVersion(doc?.personalVersion), recovery: storedVersion(doc?.recoveryVersion) },
    readiness: profileReadiness(personal, recovery),
  };
}

async function isEligible(db: Firestore, uid: string) {
  const owned = await db.listOwnedWallets(uid, 1);
  validateOwnedDocuments(owned, uid);
  return owned.length === 1;
}

export async function readProfile(db: Firestore, uid: string): Promise<ProfileView> {
  const [doc, eligible] = await Promise.all([db.read('users', uid), isEligible(db, uid)]);
  return profileView(doc, eligible);
}

export async function readDashboard(db: Firestore, uid: string): Promise<DashboardView> {
  const [doc, overview] = await Promise.all([db.read('users', uid), db.ownedWalletOverview(uid)]);
  validateOwnedDocuments(overview.documents, uid);
  return { ...profileView(doc, overview.counts.total > 0), counts: overview.counts,
    wallets: overview.documents.map(({ wallet }) => ownedWalletSummary(wallet)) };
}

export async function saveProfile(db: Firestore, uid: string, section: ProfileSection, request: Request): Promise<ProfileView & { publishedWallet?: OwnedWallet }> {
  const fields = section === 'personal' ? personalFields : recoveryFields;
  const { version: inputVersion, publication, ...input } = exactObject(await readJson(request), ['version', 'publication', ...fields], ['version']);
  const version = boundedInteger(inputVersion, 0, Number.MAX_SAFE_INTEGER - 1);
  if (!Object.keys(input).length) return invalid();
  const target = publication === undefined ? undefined : exactObject(publication, ['walletId', 'modeVersion'], ['walletId', 'modeVersion']);
  const id = target && walletIdentifier(target.walletId);
  const modeVersion = target && boundedInteger(target.modeVersion, 0, Number.MAX_SAFE_INTEGER - 1);
  if (!id && !(await isEligible(db, uid))) throw new ApiError('PROFILE_INELIGIBLE');
  const key = await profileWriteKey(uid);
  return db.transact(async (read, batch) => {
    const [doc, rate] = await batch([{ collection: 'users', id: uid }, { collection: 'rateLimits', id: key }]);
    const view = profileView(doc, true);
    if (view.versions[section] !== version) throw new ApiError('CONFLICT');
    const now = Date.now();
    const start = Date.parse(rate?.windowStartedAt ?? '');
    const sameWindow = Number.isFinite(start) && now < start + windowMs;
    if (rate && sameWindow && rate.count >= saveLimit) {
      throw new ApiError('RATE_LIMITED', Math.min(60, Math.ceil((start + windowMs - now) / 1000)));
    }
    let patch: Partial<UserDocument>;
    if (section === 'personal') {
      const personal = parsePersonal({ ...view.personal, ...input }, false);
      if (addedDuplicateSocialLinks(personal.socialLinks, view.personal.socialLinks).length) return invalid();
      patch = { ...personal, personalVersion: version + 1 };
    } else {
      const recovery = parseRecovery({ ...view.recovery, ...input }, false);
      patch = { ...recovery, rewardEnabled: Boolean(recovery.rewardMessage), recoveryVersion: version + 1 };
    }
    const result = profileView({ ...doc, ...patch }, true);
    const walletWrites: Write[] = [];
    let publishedWallet: OwnedWallet | undefined;
    if (id) {
      const wallet = await requireWalletOwner({ uid }, id, { read });
      const current = ownedWalletSummary(wallet);
      if (!current.isEnabled || (section === 'recovery' && wallet.mode !== 'lost')
        || current.modeVersion !== modeVersion) throw new ApiError('CONFLICT');
      if (section === 'recovery' && !result.readiness.recovery) return invalid();
      publishedWallet = current;
      if (!current.profilePublished) {
        const data = { publishedMode: current.mode, modeVersion: current.modeVersion + 1,
          ...(section === 'personal' && current.mode === 'lost' && { sharedLostProfile: true }) };
        walletWrites.push({ kind: 'patch', collection: 'wallets', id, data, serverTimes: ['updatedAt'] });
        publishedWallet = ownedWalletSummary({ ...wallet, ...data });
      }
    }
    return {
      writes: [
        ...walletWrites,
        doc ? { kind: 'patch', collection: 'users', id: uid, data: patch, serverTimes: ['updatedAt'] }
          : { kind: 'create', collection: 'users', id: uid, data: { uid, ...patch }, serverTimes: ['createdAt', 'updatedAt'] },
        { kind: rate ? 'patch' : 'create', collection: 'rateLimits', id: key, data: { count: rate && sameWindow ? rate.count + 1 : 1 },
          ...(!sameWindow && { serverTimes: ['windowStartedAt'] }) },
      ],
      result: { ...result, ...(publishedWallet && { publishedWallet }) },
    };
  });
}
