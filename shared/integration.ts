export interface IntegrationSettings {
  walletProducts: string;
  version: number;
  duplicateMinutes: number;
  addressHours: number;
  messageEn: string;
  messageAr: string;
}
export const integrationDefaults: IntegrationSettings = {
  walletProducts: '', version: 0, duplicateMinutes: 30, addressHours: 24, messageEn: '', messageAr: '',
};
export interface IntegrationStatus {
  settings: IntegrationSettings;
  webhookUrl: string;
  configured: boolean;
  statusUpdatesConfigured: boolean;
  deliveryConfigured: boolean;
  missing: string[];
  lastAccepted: string | null;
  lastFailed: string | null;
  events: { at: string; outcome: 'accepted' | 'failed' }[];
}
