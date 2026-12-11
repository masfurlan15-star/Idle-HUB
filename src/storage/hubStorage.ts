import type { HubState } from '../types/hub';

export const HUB_STORAGE_KEY = 'idle-hub:state:v1';

export function createSeedState(): HubState {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

  return {
    version: 1,
    activeView: 'deck',
    deckLayout: '2x1',
    soundMuted: false,
    autoEcoBackground: true,
    focusedSlotId: 'slot-1',
    activeTracker: null,
    games: [
      {
        id: 'pokeidle',
        name: 'PokeIdle',
        url: 'https://pokeidle.net/',
        category: 'Monster Taming',
        adapterId: 'pokeidle',
        accentColor: '#22d3ee',
        currencyLabel: 'Poké$',
        killUnitLabel: 'Batalhas',
        status: 'playing',
        favorite: true,
        notes: 'Farm principal de shinies e rotas de Kanto/Johto com duas contas.',
        accounts: [
          { id: 'poke-main', name: 'Matheus Main', tag: 'Main', server: 'Global' },
          { id: 'poke-alt', name: 'Shiny Hunter Alt', tag: 'Alt #1', server: 'Global' }
        ],
        knownHunts: [
          'Cerulean Cave B1F',
          'Victory Road (Kanto)',
          'Mt. Silver Summit',
          'Safari Zone Area 3'
        ]
      },
      {
        id: 'melvor-idle',
        name: 'Melvor Idle',
        url: 'https://melvoridle.com/',
        category: 'Skilling / MMO',
        adapterId: 'melvor',
        accentColor: '#10b981',
        currencyLabel: 'GP',
        killUnitLabel: 'Abates',
        status: 'playing',
        favorite: true,
        notes: 'Progressão de Slayer e Dungeons com foco em lucro líquido após food/runas.',
        accounts: [
          { id: 'melvor-main', name: 'Standard Save', tag: 'Main' },
          { id: 'melvor-hc', name: 'Hardcore Iron', tag: 'HC' }
        ],
        knownHunts: [
          'Volcanic Cave (Dungeon)',
          'Dragons Den (Slayer)',
          'Shrouded Badlands',
          'Dark Waters (Ultima)'
        ]
      },
      {
        id: 'milkyway-idle',
        name: 'Milky Way Idle',
        url: 'https://www.milkywayidle.com/',
        category: 'Idle RPG',
        adapterId: 'milkyway',
        accentColor: '#8b5cf6',
        currencyLabel: 'Coins',
        killUnitLabel: 'Abates',
        status: 'playing',
        favorite: true,
        notes: 'Testando composições de combate vs custo de drinks/food no mercado.',
        accounts: [
          { id: 'mwi-main', name: 'Ranger Build', tag: 'Main' }
        ],
        knownHunts: [
          'Planet of the Eyes',
          'Infernal Abyss',
          'Bear with It',
          'Golem Cave'
        ]
      },
      {
        id: 'pokeclicker',
        name: 'PokeClicker',
        url: 'https://www.pokeclicker.com/',
        category: 'Monster Taming',
        adapterId: 'pokeclicker',
        accentColor: '#f59e0b',
        currencyLabel: 'Pokédollars',
        killUnitLabel: 'Abates',
        status: 'testing',
        favorite: false,
        notes: 'Testando rotas para farm rápido de Dungeon Tokens e Hatchery.',
        accounts: [
          { id: 'pclick-main', name: 'Hoenn Run', tag: 'Main' }
        ],
        knownHunts: [
          'Kanto Route 25',
          'Johto Route 45',
          'Hoenn Route 120',
          'Elite Four Lance'
        ]
      },
      {
        id: 'idlemmo',
        name: 'IdleMMO',
        url: 'https://web.idle-mmo.com/',
        category: 'Skilling / MMO',
        adapterId: 'idlemmo',
        accentColor: '#ec4899',
        currencyLabel: 'Gold',
        killUnitLabel: 'Hunts',
        status: 'testing',
        favorite: false,
        notes: 'Comparando hunts de energia vs rotação de World Boss.',
        accounts: [
          { id: 'immo-main', name: 'Vynex Knight', tag: 'Main' }
        ],
        knownHunts: [
          'Cursed Crypt',
          'Frostfang Peaks',
          'Obsidian Cavern'
        ]
      }
    ],
    deckSlots: [
      {
        id: 'slot-1',
        gameId: 'pokeidle',
        accountId: 'poke-main',
        mode: 'monitor',
        muted: false,
        pinned: true,
        reloadNonce: 0,
        powerMode: 'normal',
        zoom: 0.9,
        isolationMode: 'shared',
        connected: false
      },
      {
        id: 'slot-2',
        gameId: 'melvor-idle',
        accountId: 'melvor-main',
        mode: 'monitor',
        muted: false,
        pinned: false,
        reloadNonce: 0,
        powerMode: 'eco',
        zoom: 0.85,
        isolationMode: 'shared',
        connected: false
      },
      {
        id: 'slot-3',
        gameId: 'milkyway-idle',
        accountId: 'mwi-main',
        mode: 'monitor',
        muted: true,
        pinned: false,
        reloadNonce: 0,
        powerMode: 'eco',
        zoom: 0.85,
        isolationMode: 'shared',
        connected: false
      },
      {
        id: 'slot-4',
        gameId: 'pokeclicker',
        accountId: 'pclick-main',
        mode: 'monitor',
        muted: true,
        pinned: false,
        reloadNonce: 0,
        powerMode: 'eco',
        zoom: 0.85,
        isolationMode: 'shared',
        connected: false
      }
    ],
    sessions: [
      // PokeIdle
      {
        id: 'sess-poke-1',
        gameId: 'pokeidle',
        accountId: 'poke-main',
        huntName: 'Cerulean Cave B1F',
        buildTag: 'Gengar Sweep',
        startedAt: hoursAgo(26),
        durationSec: 5400,
        xpGain: 318000,
        currencyGain: 78000,
        supplyCost: 12000,
        dropValue: 41000,
        kills: 980,
        rareDropsCount: 2,
        rareDropsNote: '1x Shiny Golbat, 1x Master Shard',
        notes: 'Excelente equilíbrio entre XP e drop raro.'
      },
      {
        id: 'sess-poke-2',
        gameId: 'pokeidle',
        accountId: 'poke-main',
        huntName: 'Cerulean Cave B1F',
        buildTag: 'Gengar Sweep',
        startedAt: hoursAgo(10),
        durationSec: 3600,
        xpGain: 215000,
        currencyGain: 54000,
        supplyCost: 8500,
        dropValue: 26000,
        kills: 660,
        rareDropsCount: 1,
        rareDropsNote: 'Rare Candy x3',
        notes: 'Consistência muito alta sem precisar micro-gerenciar.'
      },
      {
        id: 'sess-poke-3',
        gameId: 'pokeidle',
        accountId: 'poke-main',
        huntName: 'Mt. Silver Summit',
        buildTag: 'Tyranitar Tank',
        startedAt: hoursAgo(18),
        durationSec: 3600,
        xpGain: 268000,
        currencyGain: 39000,
        supplyCost: 24000,
        dropValue: 14000,
        kills: 490,
        rareDropsCount: 0,
        rareDropsNote: '',
        notes: 'Melhor XP bruto, porém consome muitas poções.'
      },
      {
        id: 'sess-poke-4',
        gameId: 'pokeidle',
        accountId: 'poke-alt',
        huntName: 'Victory Road (Kanto)',
        buildTag: 'Fast AoE',
        startedAt: hoursAgo(6),
        durationSec: 4500,
        xpGain: 196000,
        currencyGain: 92000,
        supplyCost: 7000,
        dropValue: 35000,
        kills: 1120,
        rareDropsCount: 2,
        rareDropsNote: '2x Evo Stone',
        notes: 'Rota mais rápida em abates/h e lucro limpo.'
      },
      // Melvor Idle
      {
        id: 'sess-melvor-1',
        gameId: 'melvor-idle',
        accountId: 'melvor-main',
        huntName: 'Volcanic Cave (Dungeon)',
        buildTag: 'Ancient Magicks',
        startedAt: hoursAgo(30),
        durationSec: 7200,
        xpGain: 580000,
        currencyGain: 1120000,
        supplyCost: 240000,
        dropValue: 490000,
        kills: 640,
        rareDropsCount: 3,
        rareDropsNote: 'Ancient Platelegs + Fire Cape',
        notes: 'Alto retorno de baús, custo moderado de runas.'
      },
      {
        id: 'sess-melvor-2',
        gameId: 'melvor-idle',
        accountId: 'melvor-main',
        huntName: 'Dragons Den (Slayer)',
        buildTag: 'Melee Slayer',
        startedAt: hoursAgo(14),
        durationSec: 5400,
        xpGain: 510000,
        currencyGain: 680000,
        supplyCost: 110000,
        dropValue: 310000,
        kills: 710,
        rareDropsCount: 2,
        rareDropsNote: 'Dragon Bones + Slayer Coins',
        notes: 'Ótimo XP/h com baixo gasto de food.'
      },
      {
        id: 'sess-melvor-3',
        gameId: 'melvor-idle',
        accountId: 'melvor-main',
        huntName: 'Shrouded Badlands',
        buildTag: 'Ranged Crit',
        startedAt: hoursAgo(5),
        durationSec: 3600,
        xpGain: 392000,
        currencyGain: 290000,
        supplyCost: 195000,
        dropValue: 95000,
        kills: 340,
        rareDropsCount: 1,
        rareDropsNote: 'Fragment x4',
        notes: 'XP muito alto mas flechas encarecem a sessão.'
      },
      // Milky Way Idle
      {
        id: 'sess-mwi-1',
        gameId: 'milkyway-idle',
        accountId: 'mwi-main',
        huntName: 'Planet of the Eyes',
        buildTag: 'Ranged + Crit Tea',
        startedAt: hoursAgo(20),
        durationSec: 5400,
        xpGain: 420000,
        currencyGain: 780000,
        supplyCost: 210000,
        dropValue: 340000,
        kills: 615,
        rareDropsCount: 2,
        rareDropsNote: 'Eye Essence x2',
        notes: 'Excelente farm de coins líquidos.'
      },
      {
        id: 'sess-mwi-2',
        gameId: 'milkyway-idle',
        accountId: 'mwi-main',
        huntName: 'Infernal Abyss',
        buildTag: 'Ranged Sustain',
        startedAt: hoursAgo(8),
        durationSec: 3600,
        xpGain: 335000,
        currencyGain: 410000,
        supplyCost: 295000,
        dropValue: 170000,
        kills: 320,
        rareDropsCount: 1,
        rareDropsNote: 'Infernal Core',
        notes: 'XP forte, mas exige drinks caros.'
      },
      // PokeClicker
      {
        id: 'sess-pclick-1',
        gameId: 'pokeclicker',
        accountId: 'pclick-main',
        huntName: 'Hoenn Route 120',
        buildTag: 'Shiny Charm + Oak',
        startedAt: hoursAgo(12),
        durationSec: 3600,
        xpGain: 168000,
        currencyGain: 1240000,
        supplyCost: 0,
        dropValue: 180000,
        kills: 2420,
        rareDropsCount: 3,
        rareDropsNote: '3x Shinies capturados',
        notes: 'Excelente velocidade de kills/h.'
      },
      // IdleMMO
      {
        id: 'sess-immo-1',
        gameId: 'idlemmo',
        accountId: 'immo-main',
        huntName: 'Cursed Crypt',
        buildTag: 'Vampiric Blade',
        startedAt: hoursAgo(9),
        durationSec: 3600,
        xpGain: 210000,
        currencyGain: 98000,
        supplyCost: 15000,
        dropValue: 52000,
        kills: 540,
        rareDropsCount: 1,
        rareDropsNote: 'Cursed Ring',
        notes: 'Farm muito seguro sem morrer.'
      }
    ],
    alerts: [
      {
        id: 'alert-1',
        gameId: 'pokeidle',
        accountId: 'poke-main',
        title: 'Checar Mochila & Shiny Log',
        category: 'bag',
        intervalSec: 1800,
        remainingSec: 1120,
        running: true,
        soundEnabled: true,
        triggeredCount: 2
      },
      {
        id: 'alert-2',
        gameId: 'melvor-idle',
        accountId: 'melvor-main',
        title: 'Reabastecer Food / Runas da Dungeon',
        category: 'stamina',
        intervalSec: 3600,
        remainingSec: 2340,
        running: true,
        soundEnabled: true,
        triggeredCount: 1
      },
      {
        id: 'alert-3',
        gameId: 'idlemmo',
        accountId: 'immo-main',
        title: 'Spawn de World Boss',
        category: 'boss',
        intervalSec: 2700,
        remainingSec: 840,
        running: false,
        soundEnabled: true,
        triggeredCount: 0
      }
    ],
    routines: [
      { id: 'rt-1', gameId: 'pokeidle', title: 'Coletar recompensa diária e girar roleta', completed: true, resetLabel: '00:00 UTC' },
      { id: 'rt-2', gameId: 'pokeidle', title: 'Comparar XP/h da rota atual vs Cerulean Cave', completed: false, resetLabel: 'Diário' },
      { id: 'rt-3', gameId: 'melvor-idle', title: 'Colher Farming Patches e trocar tarefa Slayer', completed: false, resetLabel: 'A cada 4h' },
      { id: 'rt-4', gameId: 'milkyway-idle', title: 'Revisar ofertas de loot e repor teas no mercado', completed: false, resetLabel: 'Diário' }
    ],
    resources: [
      {
        id: 'res-1',
        gameId: 'pokeidle',
        title: 'PokeIdle Wiki & Drop Tables',
        url: 'https://pokeidle.net/',
        kind: 'wiki',
        notes: 'Consulta rápida de rotas e taxas de shiny'
      },
      {
        id: 'res-2',
        gameId: 'melvor-idle',
        title: 'Melvor Idle Official Wiki',
        url: 'https://wiki.melvoridle.com/',
        kind: 'wiki',
        notes: 'Guias de Dungeons, Slayer e Combat Simulator'
      },
      {
        id: 'res-3',
        gameId: 'milkyway-idle',
        title: 'Milky Way Idle Market & Wiki',
        url: 'https://milkywayidle.wiki.gg/',
        kind: 'calculator',
        notes: 'Tabela de drops, monstros e fórmulas de combate'
      },
      {
        id: 'res-4',
        gameId: 'pokeclicker',
        title: 'PokeClicker Wiki',
        url: 'https://wiki.pokeclicker.com/',
        kind: 'guide',
        notes: 'Rotas ótimas por região e eficiência de ovos'
      }
    ]
  };
}

export function isValidHubState(candidate: unknown): candidate is HubState {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Partial<HubState>;
  return (
    typeof obj.version === 'number' &&
    Array.isArray(obj.games) &&
    Array.isArray(obj.deckSlots) &&
    Array.isArray(obj.sessions) &&
    Array.isArray(obj.alerts) &&
    Array.isArray(obj.routines) &&
    Array.isArray(obj.resources)
  );
}

function hydrateHubState(raw: HubState): HubState {
  return {
    ...raw,
    autoEcoBackground: raw.autoEcoBackground ?? true,
    focusedSlotId: raw.focusedSlotId ?? raw.deckSlots[0]?.id ?? null,
    deckSlots: raw.deckSlots.map((slot) => ({
      ...slot,
      powerMode: slot.powerMode ?? 'eco',
      zoom: typeof slot.zoom === 'number' && Number.isFinite(slot.zoom) ? slot.zoom : 0.9,
      connected: false
    }))
  };
}

export function loadHubState(storage?: Pick<Storage, 'getItem'>): HubState {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!target) return createSeedState();
    const raw = target.getItem(HUB_STORAGE_KEY);
    if (!raw) return createSeedState();
    const parsed: unknown = JSON.parse(raw);
    if (!isValidHubState(parsed)) return createSeedState();
    return hydrateHubState(parsed);
  } catch {
    return createSeedState();
  }
}

export function saveHubState(state: HubState, storage?: Pick<Storage, 'setItem'>): boolean {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!target) return false;
    target.setItem(HUB_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function parseImportedBackup(rawJson: string): { state?: HubState; error?: string } {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!isValidHubState(parsed)) {
      return { error: 'Arquivo JSON não corresponde ao formato válido do Idle HUB.' };
    }
    if (parsed.games.length === 0) {
      return { error: 'O backup não contém nenhum jogo cadastrado.' };
    }
    return { state: hydrateHubState(parsed) };
  } catch {
    return { error: 'JSON inválido ou corrompido.' };
  }
}
