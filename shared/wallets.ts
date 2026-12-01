export const walletIdPattern = /^[A-Za-z0-9_-]{21}[AQgw]$/;
export const activationPinPattern = /^[0-9]{8}$/;
export const generationChunkSize = 5;
export const generationBatchSize = 100;

export type PinStatus = 'notIssued' | 'issued' | 'consumed';
export type CardState = 'unactivated' | 'disabled' | 'activated';
export const activationStates = ['ready', 'pendingPin', 'unavailable', 'disabled', 'claimed', 'missing', 'activated'] as const;
export type ActivationState = typeof activationStates[number];

export type OwnedWallet = {
  publicId: string;
  activatedAt: string | null;
  isEnabled: boolean;
  mode: 'personal' | 'lost';
};
export type OwnedWalletPage = { wallets: OwnedWallet[]; total?: number; nextCursor: string | null };

export interface AdminWallet {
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

export type WalletStats = Record<'total' | 'activated' | 'unactivated' | 'lost' | 'disabled' | 'pinsIssued', number>;
export type WalletPage = { wallets: AdminWallet[]; nextCursor: string | null };
