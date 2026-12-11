import type { PersonalProfile, RecoveryProfile } from './profile';

export const walletIdPattern = /^[A-Za-z0-9_-]{21}[AQgw]$/;
export const activationPinPattern = /^[0-9]{8}$/;
export const generationChunkSize = 5;
export const generationBatchSize = 100;

export type PinStatus = 'notIssued' | 'issued' | 'consumed';
export type CardState = 'unactivated' | 'disabled' | 'activated';
export type WalletMode = 'personal' | 'lost';
export type PublicCard =
  | { state: Exclude<CardState, 'activated'> }
  | { state: 'activated'; mode?: undefined }
  | { state: 'activated'; mode: 'personal'; profile: Partial<PersonalProfile> }
  | { state: 'activated'; mode: 'lost'; profile?: Partial<Pick<RecoveryProfile, 'recoveryPhone' | 'recoveryWhatsapp' | 'rewardMessage'> & Pick<PersonalProfile, 'publicEmail'>> };
export const activationStates = ['ready', 'pendingPin', 'unavailable', 'disabled', 'claimed', 'missing', 'activated'] as const;
export type ActivationState = typeof activationStates[number];

export type OwnedWallet = {
  publicId: string;
  activatedAt: string | null;
  isEnabled: boolean;
  mode: WalletMode;
  modeVersion: number;
  profilePublished: boolean;
};
export type OwnedWalletPage = { wallets: OwnedWallet[]; total?: number; nextCursor: string | null };

export interface AdminWallet {
  orderId?: string;
  publicId: string;
  lifecycleStatus: 'unactivated' | 'activated';
  isEnabled: boolean;
  mode: 'personal' | 'lost';
  batchId: string | null;
  batchLabel: string;
  createdAt: string;
  activatedAt: string | null;
  pinStatus: PinStatus;
  pinVersion: number;
}

export type WalletStats = Record<'total' | 'activated' | 'unactivated' | 'personal' | 'lost' | 'disabled' | 'pinsIssued', number>;
export type WalletPage = { wallets: AdminWallet[]; nextCursor: string | null };
