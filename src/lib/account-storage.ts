import * as SecureStore from 'expo-secure-store';

// La connexion au compte se range dans le coffre du téléphone (Trousseau sur iPhone,
// Keystore sur Android), jamais avec les projets, pour deux raisons :
//   - elle ne doit pas partir dans la sauvegarde iCloud : deux téléphones avec la même
//     connexion se déconnecteraient l'un l'autre ;
//   - la bibliothèque la réécrit d'elle-même. Dans AsyncStorage, une écriture au mauvais
//     moment ferait perdre les projets sur iPhone (cf. `safe-storage.ts`).
//
// Certaines versions d'iOS refusent une valeur de plus de 2048 octets (doc Expo) : on coupe.

const CHUNK = 1500;
const OPTIONS: SecureStore.SecureStoreOptions = {
  // Lisible après le premier déverrouillage, et jamais transférée à un autre appareil.
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

const safeKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');
const part = (key: string, index: number) => `${safeKey(key)}.${index}`;

/**
 * Une case que le coffre ne sait plus ouvrir vaut une case vide : la personne se reconnecte.
 * Ça arrive sur Android, quand la sauvegarde du téléphone est revenue sans sa clé.
 */
const readCase = (name: string): Promise<string | null> =>
  SecureStore.getItemAsync(name, OPTIONS).catch(() => null);

async function partCount(key: string): Promise<number> {
  const count = Number(await readCase(safeKey(key)));
  return Number.isInteger(count) && count > 0 ? count : 0;
}

export const accountStorage = {
  async getItem(key: string): Promise<string | null> {
    const count = await partCount(key);
    if (!count) return null;
    let value = '';
    for (let index = 0; index < count; index += 1) {
      const piece = await readCase(part(key, index));
      // Coupé pendant l'écriture : mieux vaut se reconnecter qu'une moitié de connexion.
      if (piece === null) return null;
      value += piece;
    }
    // Échappé à l'écriture : une valeur coupée au milieu d'un emoji ne s'abîme pas.
    return decodeURIComponent(value);
  },

  async setItem(key: string, value: string): Promise<void> {
    const before = await partCount(key);
    const text = encodeURIComponent(value);
    const count = Math.max(1, Math.ceil(text.length / CHUNK));
    await SecureStore.deleteItemAsync(safeKey(key), OPTIONS);
    for (let index = 0; index < count; index += 1) {
      const piece = text.slice(index * CHUNK, (index + 1) * CHUNK);
      await SecureStore.setItemAsync(part(key, index), piece, OPTIONS);
    }
    for (let index = count; index < before; index += 1) {
      await SecureStore.deleteItemAsync(part(key, index), OPTIONS);
    }
    // Le nombre en dernier : tant qu'il manque, rien n'est lu.
    await SecureStore.setItemAsync(safeKey(key), String(count), OPTIONS);
  },

  async removeItem(key: string): Promise<void> {
    const count = await partCount(key);
    await SecureStore.deleteItemAsync(safeKey(key), OPTIONS);
    for (let index = 0; index < count; index += 1) {
      await SecureStore.deleteItemAsync(part(key, index), OPTIONS);
    }
  },
};
