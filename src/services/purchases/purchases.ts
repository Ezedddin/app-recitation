import { Platform } from 'react-native';
import Purchases from 'react-native-purchases';
import RevenueCatUI, { PAYWALL_RESULT } from 'react-native-purchases-ui';

import { getUserId } from '@/services/user/userId';

/** Must match the entitlement identifier in the RevenueCat dashboard and REVENUECAT_ENTITLEMENT on the server. */
export const PREMIUM_ENTITLEMENT = 'premium';

// RevenueCat's public SDK keys (safe to ship in the app, unlike the server's secret key).
const API_KEY = Platform.select({
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
});

export class PurchasesUnavailableError extends Error {
  constructor() {
    super('Subscriptions are not available in this version of the app.');
    this.name = 'PurchasesUnavailableError';
  }
}

let configured: Promise<boolean> | null = null;

/** Configures RevenueCat with our anonymous user ID; resolves false when no API key is set (local development). */
export function initPurchases(): Promise<boolean> {
  configured ??= (async () => {
    if (!API_KEY) return false;
    Purchases.configure({ apiKey: API_KEY, appUserID: await getUserId() });
    return true;
  })().catch(() => false);
  return configured;
}

export async function isPremium(): Promise<boolean> {
  if (!(await initPurchases())) return false;
  const customerInfo = await Purchases.getCustomerInfo();
  return customerInfo.entitlements.active[PREMIUM_ENTITLEMENT] !== undefined;
}

/**
 * Shows the RevenueCat paywall (designed in the RevenueCat dashboard, with
 * a restore button built in). Resolves true when the user is subscribed
 * afterwards.
 */
export async function presentPaywall(): Promise<boolean> {
  if (!(await initPurchases())) throw new PurchasesUnavailableError();
  const result = await RevenueCatUI.presentPaywallIfNeeded({ requiredEntitlementIdentifier: PREMIUM_ENTITLEMENT });
  return (
    result === PAYWALL_RESULT.PURCHASED ||
    result === PAYWALL_RESULT.RESTORED ||
    result === PAYWALL_RESULT.NOT_PRESENTED // already subscribed
  );
}

/** RevenueCat's Customer Center: manage, cancel or restore the subscription. */
export async function presentSubscriptionManagement(): Promise<void> {
  if (!(await initPurchases())) throw new PurchasesUnavailableError();
  await RevenueCatUI.presentCustomerCenter();
}
