import { describe, expect, it } from 'vitest';
import {
  createSeedState,
  HUB_STORAGE_KEY,
  loadHubState,
  parseImportedBackup,
  saveHubState
} from './hubStorage';

describe('hubStorage', () => {
  it('salva e recarrega o estado completo via storage', () => {
    const map = new Map<string, string>();
    const fakeStorage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      }
    };

    const seed = createSeedState();
    seed.deckLayout = '2x2';
    expect(saveHubState(seed, fakeStorage)).toBe(true);
    expect(map.has(HUB_STORAGE_KEY)).toBe(true);

    const restored = loadHubState(fakeStorage);
    expect(restored.deckLayout).toBe('2x2');
    expect(restored.games.length).toBeGreaterThanOrEqual(5);
    expect(restored.sessions.length).toBeGreaterThan(0);
  });

  it('rejeita backups JSON corrompidos ou fora do contrato', () => {
    expect(parseImportedBackup('{invalido').error).toBeDefined();
    expect(parseImportedBackup('{"version":1,"games":[]}').error).toBeDefined();

    const validJson = JSON.stringify(createSeedState());
    const parsed = parseImportedBackup(validJson);
    expect(parsed.error).toBeUndefined();
    expect(parsed.state?.games.length).toBeGreaterThan(0);
  });
});
