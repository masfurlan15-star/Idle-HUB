export type NavView = 'deck' | 'reports' | 'catalog' | 'alerts' | 'companion';

export type DeckLayoutMode = '1x1' | '2x1' | '2x2' | '3col' | 'focus' | 'list';

export type SlotPowerMode = 'normal' | 'eco' | 'ultra-eco' | 'hibernated';

export type SlotIsolationMode = 'shared' | 'isolated';

export type HuntObjective = 'balanced' | 'xp' | 'profit' | 'kills';

export type GameCategory =
  | 'Monster Taming'
  | 'Idle RPG'
  | 'Skilling / MMO'
  | 'Incremental'
  | 'Outro';

export interface GameAccount {
  id: string;
  name: string;
  tag: string;
  server?: string;
  notes?: string;
}

export interface GameAdapterCapabilities {
  supportsIframeEmbed: boolean;
  supportsIsolatedProfile: boolean;
  supportsSnapshotParser: boolean;
  telemetryFields: Array<'xp' | 'currency' | 'kills' | 'drops' | 'cost'>;
}

export interface GameAdapter {
  id: string;
  name: string;
  description: string;
  isBuiltIn: boolean;
  capabilities: GameAdapterCapabilities;
  defaultHuntSuggestions: string[];
  snapshotPlaceholder: string;
  parseTelemetrySnippet: (rawText: string) => Partial<TelemetrySnapshotInput> | null;
}

export interface GameDefinition {
  id: string;
  name: string;
  url: string;
  category: GameCategory;
  adapterId: string;
  accentColor: string;
  currencyLabel: string;
  killUnitLabel: string;
  status: 'playing' | 'testing' | 'paused';
  favorite: boolean;
  notes: string;
  accounts: GameAccount[];
  knownHunts: string[];
}

export interface DeckSlot {
  id: string;
  gameId: string;
  accountId: string;
  mode: 'embed' | 'monitor';
  muted: boolean;
  pinned: boolean;
  reloadNonce: number;
  currentUrl?: string;
  powerMode?: SlotPowerMode;
  zoom?: number;
  isolationMode?: SlotIsolationMode;
  connected?: boolean;
}

export interface TelemetrySnapshotInput {
  xpGain: number;
  currencyGain: number;
  supplyCost: number;
  dropValue: number;
  kills: number;
  rareDropsCount: number;
  rareDropsNote: string;
}

export interface HuntSession {
  id: string;
  gameId: string;
  accountId: string;
  huntName: string;
  buildTag: string;
  startedAt: string;
  durationSec: number;
  xpGain: number;
  currencyGain: number;
  supplyCost: number;
  dropValue: number;
  kills: number;
  rareDropsCount: number;
  rareDropsNote: string;
  notes: string;
}

export interface ActiveHuntTracker {
  id: string;
  gameId: string;
  accountId: string;
  huntName: string;
  buildTag: string;
  startedAtMs: number;
  accumulatedSec: number;
  running: boolean;
  initialXp: number;
  initialCurrency: number;
  initialKills: number;
}

export interface HuntSessionMetrics {
  hours: number;
  xpPerHour: number;
  grossCurrencyPerHour: number;
  costPerHour: number;
  netProfit: number;
  netProfitPerHour: number;
  killsPerHour: number;
  xpPerKill: number;
  dropsPerHour: number;
}

export interface HuntAggregate {
  huntName: string;
  gameId: string;
  sessionsCount: number;
  totalDurationSec: number;
  avgXpPerHour: number;
  avgGrossPerHour: number;
  avgCostPerHour: number;
  avgNetProfitPerHour: number;
  avgKillsPerHour: number;
  avgXpPerKill: number;
  avgDropsPerHour: number;
  bestXpPerHour: number;
  bestNetProfitPerHour: number;
  consistencyScore: number;
  lastPlayedAt: string;
  topBuildTag: string;
}

export interface HuntRecommendation {
  rank: number;
  aggregate: HuntAggregate;
  score: number;
  xpDeltaPctVsGameAvg: number;
  profitDeltaPctVsGameAvg: number;
  killsDeltaPctVsGameAvg: number;
  rationale: string;
}

export interface GameAlertTimer {
  id: string;
  gameId: string;
  accountId: string;
  title: string;
  category: 'boss' | 'stamina' | 'bag' | 'hunt-check' | 'event';
  intervalSec: number;
  remainingSec: number;
  running: boolean;
  soundEnabled: boolean;
  triggeredCount: number;
  lastTriggeredAt?: string;
}

export interface DailyRoutineItem {
  id: string;
  gameId: string;
  title: string;
  completed: boolean;
  resetLabel: string;
}

export interface GameResourceLink {
  id: string;
  gameId: string;
  title: string;
  url: string;
  kind: 'wiki' | 'calculator' | 'stream' | 'guide';
  notes: string;
}

export interface HubState {
  version: number;
  activeView: NavView;
  deckLayout: DeckLayoutMode;
  games: GameDefinition[];
  deckSlots: DeckSlot[];
  sessions: HuntSession[];
  activeTracker: ActiveHuntTracker | null;
  alerts: GameAlertTimer[];
  routines: DailyRoutineItem[];
  resources: GameResourceLink[];
  soundMuted: boolean;
  autoEcoBackground?: boolean;
  focusedSlotId?: string | null;
}
