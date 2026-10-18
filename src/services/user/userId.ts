import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const USER_ID_KEY = 'app-user-id';

let userId: Promise<string> | null = null;

async function loadOrCreate(): Promise<string> {
  try {
    const existing = await SecureStore.getItemAsync(USER_ID_KEY);
    if (existing) return existing;
    const created = Crypto.randomUUID();
    await SecureStore.setItemAsync(USER_ID_KEY, created, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
    return created;
  } catch {
    // SecureStore unavailable (e.g. web) — fall back to an ID for this session only.
    return Crypto.randomUUID();
  }
}

/**
 * Anonymous, random user ID — there are no accounts. The backend counts the
 * free daily ayah per ID, and RevenueCat attaches purchases to the same ID,
 * so the backend can check whether this user is subscribed. Kept in the
 * keychain, so on iOS it survives reinstalling the app.
 */
export function getUserId(): Promise<string> {
  userId ??= loadOrCreate();
  return userId;
}
