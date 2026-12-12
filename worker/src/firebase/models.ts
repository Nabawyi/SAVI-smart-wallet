import type { PersonalProfile, Platform, RecoveryProfile } from '../../../shared/profile';
import type { WalletMode } from '../../../shared/wallets';

import type { Channel, Delivery, OrderContact, OrderCounts } from '../../../shared/orders';

export interface OrderDocument extends OrderContact {
  review?: { pending: boolean; related: string[]; reason: string; decidedBy?: string; decision?: string };
  easyOrders?: {
    storeId: string; externalId: string; status: string; revision: string; orderedAt: string;
    alternatePhone: string; governorate: string; city: string; address: string;
    total: number | null; shipping: number | null; payment: string;
    items: { lineId: string; productId: string; variantId: string; sku: string; name: string; variant: string; quantity: number; walletRequired?: boolean }[];
  };
  id: string;
  delivery: Delivery;
  walletIds: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
  counts: OrderCounts;
  filterKeys: string[];
}

export type FirestoreTimestamp = string;

export interface UserDocument {
  uid: string;
  accountEmail: string;
  fullName: string;
  professionalTitle: string;
  bio: string;
  phone: string;
  whatsapp: string;
  publicEmail: string;
  website?: string;
  socialLinks: { platform?: Platform; label: string; url: string; visible?: boolean }[];
  hiddenPersonalContacts?: PersonalProfile['hiddenPersonalContacts'];
  hiddenRecoveryContacts?: RecoveryProfile['hiddenRecoveryContacts'];
  personalVersion?: number;
  recoveryVersion?: number;
  recoveryName: string;
  recoveryPhone: string;
  recoveryWhatsapp: string;
  rewardEnabled: boolean;
  rewardMessage: string;
  preferredLanguage: 'en' | 'ar';
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface WalletDocument {
  publicId: string;
  ownerUid: string | null;
  lifecycleStatus: 'unactivated' | 'activated';
  isEnabled: boolean;
  mode: WalletMode;
  publishedMode?: WalletMode | null;
  sharedLostProfile?: boolean;
  modeVersion?: number;
  batchId: string | null;
  batchLabel?: string;
  pinStatus?: 'notIssued' | 'issued' | 'consumed';
  pinVersion?: number;
  orderId?: string | null;
  sentVersion?: number | null;
  sentChannel?: Channel | null;
  sentBy?: string | null;
  sentAt?: string | null;
  createdAt: FirestoreTimestamp;
  activatedAt: FirestoreTimestamp | null;
  updatedAt: FirestoreTimestamp;
}

export interface WalletGenerationDocument {
  administratorUid: string;
  batchId: string;
  batchLabel: string;
  walletIds: string[];
  createdAt: FirestoreTimestamp;
}

export interface ActivationSecretDocument {
  pinVerifier: string;
  consumed: boolean;
  generatedAt: FirestoreTimestamp;
  consumedAt: FirestoreTimestamp | null;
  failedAttempts: number;
  lockedUntil: FirestoreTimestamp | null;
}

export interface AdminDocument {
  uid: string;
  createdAt: FirestoreTimestamp;
}

export interface RateLimitDocument {
  count: number;
  windowStartedAt: FirestoreTimestamp;
  lockedUntil?: FirestoreTimestamp | null;
}
