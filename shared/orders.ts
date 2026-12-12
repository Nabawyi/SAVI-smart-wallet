import type { PinStatus } from './wallets';

export const deliveryStates = ['preparing', 'shipped', 'delivered', 'cancelled', 'returned'] as const;
export const orderStates = ['needsReview', 'awaitingDelivery', 'awaitingPin', 'issued', 'sent', 'activated', 'cancelled', 'returned', 'disabled'] as const;
export type Delivery = typeof deliveryStates[number];
export type OrderState = typeof orderStates[number];
export type Channel = 'whatsapp' | 'email';
export type OrderContact = { reference: string; customer: string; phone: string; email: string; notes: string };
export const fulfillmentCategories = ['newOrder', 'needsReview', 'ready', 'awaiting', 'complete'] as const;
export type FulfillmentCategory = typeof fulfillmentCategories[number];
export type OrderRow = { category?: FulfillmentCategory; required?: number; activatedCount?: number; providerStatus?: string; id: string; reference: string; customer: string; phone: string; delivery: Delivery; walletCount: number;
  updatedAt: string; states: OrderState[] };
export type LinkedWallet = { id: string; state: OrderState; activated: boolean; enabled: boolean; pinStatus: PinStatus; pinVersion: number; sentChannel: Channel | null };
export type OrderDetails = OrderContact & { review?: { pending: boolean; related: string[]; reason: string }; imported?: { status: string; items: { name: string; variant: string; quantity: number; walletRequired?: boolean }[] }; id: string; delivery: Delivery; version: number; createdAt: string; updatedAt: string; wallets: LinkedWallet[] };
export type OrderCounts = Record<'awaitingDelivery' | 'awaitingPin' | 'sent' | 'activated', number>;
export type OrderSearch = { search: string; delivery: Delivery | ''; state: OrderState | ''; cursor?: string };
export const orderIdPattern = /^[a-f0-9]{32}$/;
export const maxOrderWallets = 20;

export function closedDelivery(status: Delivery) {
  return status === 'cancelled' || status === 'returned';
}
