import type { GameAdapter, GameCategory, GameDefinition, TelemetrySnapshotInput } from '../types/hub';

function parseCompactNumber(raw: string): number {
  const cleaned = raw.trim().replace(/,/g, '').toLowerCase();
  const match = cleaned.match(/^(-?\d+(?:\.\d+)?)([kmb])?$/);
  if (!match) return Number.NaN;
  const base = Number(match[1]);
  const suffix = match[2];
  if (suffix === 'k') return Math.round(base * 1_000);
  if (suffix === 'm') return Math.round(base * 1_000_000);
  if (suffix === 'b') return Math.round(base * 1_000_000_000);
  return Math.round(base);
}

/**
 * Parser genérico que aceita JSON ou pares chave=valor / texto de log
 * Ex.: "xp: 125k | gold: 48.5k | kills: 620 | cost: 8k | drops: 12k"
 */
export function parseGenericTelemetryText(rawText: string): Partial<TelemetrySnapshotInput> | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const result: Partial<TelemetrySnapshotInput> = {};
      if (typeof parsed.xpGain === 'number') result.xpGain = parsed.xpGain;
      else if (typeof parsed.xp === 'number') result.xpGain = parsed.xp;

      if (typeof parsed.currencyGain === 'number') result.currencyGain = parsed.currencyGain;
      else if (typeof parsed.gold === 'number') result.currencyGain = parsed.gold;
      else if (typeof parsed.coins === 'number') result.currencyGain = parsed.coins;

      if (typeof parsed.supplyCost === 'number') result.supplyCost = parsed.supplyCost;
      else if (typeof parsed.cost === 'number') result.supplyCost = parsed.cost;

      if (typeof parsed.dropValue === 'number') result.dropValue = parsed.dropValue;
      else if (typeof parsed.drops === 'number') result.dropValue = parsed.drops;

      if (typeof parsed.kills === 'number') result.kills = parsed.kills;
      if (typeof parsed.rareDropsCount === 'number') result.rareDropsCount = parsed.rareDropsCount;
      if (typeof parsed.rareDropsNote === 'string') result.rareDropsNote = parsed.rareDropsNote;

      return Object.keys(result).length > 0 ? result : null;
    } catch {
      return null;
    }
  }

  const result: Partial<TelemetrySnapshotInput> = {};
  const patterns: Array<{ key: keyof TelemetrySnapshotInput; regex: RegExp }> = [
    { key: 'xpGain', regex: /\b(?:xp|exp)\s*[:=]\s*([\d.,]+[kmb]?)/i },
    { key: 'currencyGain', regex: /\b(?:gold|gp|coin|coins|pokedollar|moeda|dinheiro|cash)\s*[:=]\s*([\d.,]+[kmb]?)/i },
    { key: 'supplyCost', regex: /\b(?:cost|custo|gasto|supply|supplies)\s*[:=]\s*([\d.,]+[kmb]?)/i },
    { key: 'dropValue', regex: /\b(?:dropvalue|loot|drops?|itens?)\s*[:=]\s*([\d.,]+[kmb]?)/i },
    { key: 'kills', regex: /\b(?:kills?|abates?|battles?|batalhas?|wins?|cycles?|ciclos?)\s*[:=]\s*([\d.,]+[kmb]?)/i },
    { key: 'rareDropsCount', regex: /\b(?:shinies|shiny|rares?|raros?)\s*[:=]\s*([\d.,]+[kmb]?)/i }
  ];

  for (const { key, regex } of patterns) {
    const match = trimmed.match(regex);
    if (match?.[1]) {
      const value = parseCompactNumber(match[1]);
      if (!Number.isNaN(value) && value >= 0) {
        (result as Record<string, number>)[key] = value;
      }
    }
  }

  return Object.keys(result).length > 0 ? result : null;
}

export const BUILT_IN_ADAPTERS: GameAdapter[] = [
  {
    id: 'pokeidle',
    name: 'PokeIdle Adapter',
    description: 'Preset para PokeIdle (rotas, shinies, pokedólares, multi-contas isoladas e controle de hunts por rota).',
    isBuiltIn: true,
    capabilities: {
      supportsIframeEmbed: true,
      supportsIsolatedProfile: true,
      supportsSnapshotParser: true,
      telemetryFields: ['xp', 'currency', 'kills', 'drops', 'cost']
    },
    defaultHuntSuggestions: [
      'Cerulean Cave B1F',
      'Victory Road (Kanto)',
      'Mt. Silver Summit',
      'Route 228 Sandstorm',
      'Safari Zone Area 3'
    ],
    snapshotPlaceholder: 'xp: 185k | gold: 42k | kills: 640 | cost: 6k | drops: 18k | shiny: 1',
    parseTelemetrySnippet: parseGenericTelemetryText
  },
  {
    id: 'melvor',
    name: 'Melvor Idle Adapter',
    description: 'Preset para Melvor Idle (slayer, dungeons, combat/skilling, GP/h, consumo de food/runas e loot).',
    isBuiltIn: true,
    capabilities: {
      supportsIframeEmbed: false,
      supportsIsolatedProfile: true,
      supportsSnapshotParser: true,
      telemetryFields: ['xp', 'currency', 'kills', 'drops', 'cost']
    },
    defaultHuntSuggestions: [
      'Volcanic Cave (Dungeon)',
      'Dragons Den (Slayer)',
      'Shrouded Badlands',
      'Dark Waters (Ultima)',
      'Infernal Stronghold'
    ],
    snapshotPlaceholder: 'xp: 310k | gp: 680k | kills: 420 | cost: 95k | loot: 220k',
    parseTelemetrySnippet: parseGenericTelemetryText
  },
  {
    id: 'milkyway',
    name: 'Milky Way Idle Adapter',
    description: 'Preset para Milky Way Idle (combate em grupo/solo, planetas, mercado, custo de drinks/food e lucro líquido).',
    isBuiltIn: true,
    capabilities: {
      supportsIframeEmbed: false,
      supportsIsolatedProfile: true,
      supportsSnapshotParser: true,
      telemetryFields: ['xp', 'currency', 'kills', 'drops', 'cost']
    },
    defaultHuntSuggestions: [
      'Planet of the Eyes',
      'Infernal Abyss',
      'Bear with It',
      'Golem Cave',
      'Chimerical Den'
    ],
    snapshotPlaceholder: 'xp: 245k | coins: 510k | kills: 390 | cost: 130k | loot: 195k',
    parseTelemetrySnippet: parseGenericTelemetryText
  },
  {
    id: 'pokeclicker',
    name: 'PokeClicker Adapter',
    description: 'Preset para PokeClicker (rotas por região, gyms, dungeon tokens, shinies e hatch cycles).',
    isBuiltIn: true,
    capabilities: {
      supportsIframeEmbed: true,
      supportsIsolatedProfile: true,
      supportsSnapshotParser: true,
      telemetryFields: ['xp', 'currency', 'kills', 'drops']
    },
    defaultHuntSuggestions: [
      'Kanto Route 25',
      'Johto Route 45',
      'Hoenn Route 120',
      'Blue Gym Loop',
      'Elite Four Lance'
    ],
    snapshotPlaceholder: 'xp: 140k | coins: 920k | kills: 1850 | shiny: 2',
    parseTelemetrySnippet: parseGenericTelemetryText
  },
  {
    id: 'idlemmo',
    name: 'IdleMMO Adapter',
    description: 'Preset para IdleMMO (hunts de monstros, bosses mundiais, energia, gold/h e drops de mercado).',
    isBuiltIn: true,
    capabilities: {
      supportsIframeEmbed: false,
      supportsIsolatedProfile: true,
      supportsSnapshotParser: true,
      telemetryFields: ['xp', 'currency', 'kills', 'drops', 'cost']
    },
    defaultHuntSuggestions: [
      'Cursed Crypt',
      'Frostfang Peaks',
      'Obsidian Cavern',
      'Sunken Temple',
      'World Boss Rotation'
    ],
    snapshotPlaceholder: 'xp: 195k | gold: 84k | kills: 510 | cost: 14k | loot: 45k',
    parseTelemetrySnippet: parseGenericTelemetryText
  },
  {
    id: 'generic',
    name: 'Adaptador Genérico Universal',
    description: 'Funciona com qualquer jogo idle web/desktop via URL, perfis isolados, timers e parser universal de logs.',
    isBuiltIn: true,
    capabilities: {
      supportsIframeEmbed: true,
      supportsIsolatedProfile: true,
      supportsSnapshotParser: true,
      telemetryFields: ['xp', 'currency', 'kills', 'drops', 'cost']
    },
    defaultHuntSuggestions: ['Hunt Principal', 'Zona de Boss', 'Farm de Recurso'],
    snapshotPlaceholder: 'xp: 100k | gold: 50k | kills: 300 | cost: 5k | loot: 20k',
    parseTelemetrySnippet: parseGenericTelemetryText
  }
];

export function getAdapterById(adapterId: string): GameAdapter {
  return BUILT_IN_ADAPTERS.find((adapter) => adapter.id === adapterId) ?? BUILT_IN_ADAPTERS[BUILT_IN_ADAPTERS.length - 1];
}

export function validateGameUrl(rawUrl: string): { valid: boolean; normalizedUrl: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: '', error: 'Informe a URL do jogo.' };
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, normalizedUrl: '', error: 'Use apenas links http:// ou https://.' };
    }
    if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
      return { valid: false, normalizedUrl: '', error: 'Domínio inválido.' };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  } catch {
    return { valid: false, normalizedUrl: '', error: 'URL inválida.' };
  }
}

export interface CreateCustomGameInput {
  name: string;
  url: string;
  category: GameCategory;
  adapterId: string;
  accentColor: string;
  currencyLabel: string;
  killUnitLabel: string;
  status: 'playing' | 'testing' | 'paused';
  accountName: string;
  knownHuntsText: string;
  notes: string;
}

export function buildGameDefinition(input: CreateCustomGameInput): { game?: GameDefinition; error?: string } {
  const cleanName = input.name.trim();
  if (cleanName.length < 2) {
    return { error: 'O nome do jogo precisa ter pelo menos 2 caracteres.' };
  }

  const urlCheck = validateGameUrl(input.url);
  if (!urlCheck.valid) {
    return { error: urlCheck.error };
  }

  const adapter = getAdapterById(input.adapterId);
  const slug = cleanName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const id = `${slug || 'idle-game'}-${Date.now().toString(36)}`;
  const huntsFromInput = input.knownHuntsText
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean);

  return {
    game: {
      id,
      name: cleanName,
      url: urlCheck.normalizedUrl,
      category: input.category,
      adapterId: adapter.id,
      accentColor: input.accentColor || '#22d3ee',
      currencyLabel: input.currencyLabel.trim() || 'Gold',
      killUnitLabel: input.killUnitLabel.trim() || 'Kills',
      status: input.status,
      favorite: false,
      notes: input.notes.trim(),
      accounts: [
        {
          id: `${id}-main`,
          name: input.accountName.trim() || 'Conta Principal',
          tag: 'Main'
        }
      ],
      knownHunts: huntsFromInput.length > 0 ? huntsFromInput : [...adapter.defaultHuntSuggestions]
    }
  };
}
