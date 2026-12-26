import type {
  AtcGame,
  BullOffView,
  Catch40Game,
  CricketGame,
  DungeonGame,
  HiloGame,
  MinigolfGame,
  MissionGame,
  P121Game,
  ShanghaiGame,
  KillerGame,
  Bobs27Game,
  DefuseGame,
  SoccerGame,
  X01Game,
} from '../schema/game-ws.js'

/** Fields the engine adds to every game's view (see SessionEngine.getSnapshot). */
export type EngineViewField = 'currentVisitDarts' | 'totalDarts' | 'totalVisits'

/** What x01Game.view() returns; withBullOff adds `bullOff` (and may set phase to 'bulloff'). */
export type X01View = Omit<X01Game, EngineViewField | 'bullOff'>

/** What a game wrapped by withBullOff adds to its view. */
export type BullOffViewField = { bullOff: BullOffView | null }

/** What x01Module.view() (X01 with the bull off) returns. */
export type X01ModuleView = X01View & BullOffViewField

/** What atcModule.view() returns. */
export type AtcView = Omit<AtcGame, EngineViewField>

/** What catch40Game.view() returns; withBullOff adds `bullOff` (and may set phase to 'bulloff'). */
export type Catch40View = Omit<Catch40Game, EngineViewField | 'bullOff'>

/** What catch40Module.view() (Catch 40 with the bull off) returns. */
export type Catch40ModuleView = Catch40View & BullOffViewField

/** What p121Game.view() returns; withBullOff adds `bullOff` (and may set phase to 'bulloff'). */
export type P121View = Omit<P121Game, EngineViewField | 'bullOff'>

/** What p121Module.view() (121 with the bull off) returns. */
export type P121ModuleView = P121View & BullOffViewField

/** What minigolfModule.view() returns. */
export type MinigolfView = Omit<MinigolfGame, EngineViewField>

/** What hiloGame.view() returns; withBullOff adds `bullOff` (and may set phase to 'bulloff'). */
export type HiloView = Omit<HiloGame, EngineViewField | 'bullOff'>

/** What hiloModule.view() (Higher Lower with the bull off) returns. */
export type HiloModuleView = HiloView & BullOffViewField

/** What shanghaiGame.view() returns; withBullOff adds `bullOff` (and may set phase to 'bulloff'). */
export type ShanghaiView = Omit<ShanghaiGame, EngineViewField | 'bullOff'>

/** What shanghaiModule.view() (Shanghai with the bull off) returns. */
export type ShanghaiModuleView = ShanghaiView & BullOffViewField

/** What killerGame.view() returns; withBullOff adds `bullOff` (and may set phase to 'bulloff'). */
export type KillerView = Omit<KillerGame, EngineViewField | 'bullOff'>

/** What killerModule.view() (Killer with the bull off) returns. */
export type KillerModuleView = KillerView & BullOffViewField

/** What bobs27Game.view() returns; withBullOff adds `bullOff` (and may set phase to 'bulloff'). */
export type Bobs27View = Omit<Bobs27Game, EngineViewField | 'bullOff'>

/** What bobs27Module.view() (Bob's 27 with the bull off) returns. */
export type Bobs27ModuleView = Bobs27View & BullOffViewField

/** What soccerGame.view() returns; withBullOff adds `bullOff` (and may set phase to 'bulloff'). */
export type SoccerView = Omit<SoccerGame, EngineViewField | 'bullOff'>

/** What soccerModule.view() (Dart Soccer with the bull off) returns. */
export type SoccerModuleView = SoccerView & BullOffViewField

/** What cricketGame.view() returns; withBullOff adds `bullOff` (and may set phase to 'bulloff'). */
export type CricketView = Omit<CricketGame, EngineViewField | 'bullOff'>

/** What cricketModule.view() (Cricket with the bull off) returns. */
export type CricketModuleView = CricketView & BullOffViewField

/** What missionModule.view() returns. */
export type MissionView = Omit<MissionGame, EngineViewField>

/** What defuseModule.view() returns. */
export type DefuseView = Omit<DefuseGame, EngineViewField>

/** What dungeonModule.view() returns. */
export type DungeonView = Omit<DungeonGame, EngineViewField>
