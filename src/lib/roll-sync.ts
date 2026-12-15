import type { SessionView } from "./game";
import { movementSignature } from "./board-animations";

export type RollSignal = {
  id: number;
  targetFace: number | null;
};

export type RollSyncState = {
  knownVersion: number;
  activeRollId: number | null;
  activeRollTargetFace: number | null;
  pendingSession: SessionView | null;
  seq: number;
  hasActiveBoard: boolean;
  lastMovementSig: string | null;
};

function hasBoardState(session: SessionView | null | undefined): boolean {
  return Boolean(
    session?.board_config &&
    session.game_state &&
    "positions" in session.game_state &&
    session.game_state.positions,
  );
}

export function createRollSyncState(
  initial?: SessionView | null,
): RollSyncState {
  return {
    knownVersion: initial?.version ?? 0,
    activeRollId: null,
    activeRollTargetFace: null,
    pendingSession: null,
    seq: 0,
    hasActiveBoard: hasBoardState(initial),
    lastMovementSig: movementSignature(initial?.game_state),
  };
}

export function beginLocalRoll(
  sync: RollSyncState,
  reducedMotion: boolean,
): { sync: RollSyncState; signal: RollSignal | null; diceRolling: boolean } {
  if (reducedMotion) {
    return { sync, signal: null, diceRolling: false };
  }
  const nextSeq = sync.seq + 1;
  const signal: RollSignal = { id: nextSeq, targetFace: null };
  return {
    sync: {
      ...sync,
      seq: nextSeq,
      activeRollId: nextSeq,
      activeRollTargetFace: null,
      pendingSession: null,
    },
    signal,
    diceRolling: true,
  };
}

export function completeLocalRoll(
  sync: RollSyncState,
  next: SessionView,
  reducedMotion: boolean,
): {
  sync: RollSyncState;
  commitSession: SessionView | null;
  signal: RollSignal | null;
  done: boolean;
} {
  const knownVersion = Math.max(sync.knownVersion, next.version);
  if (reducedMotion || sync.activeRollId === null) {
    return {
      sync: {
        ...sync,
        knownVersion,
        activeRollId: null,
        activeRollTargetFace: null,
        pendingSession: null,
        hasActiveBoard: sync.hasActiveBoard || hasBoardState(next),
        lastMovementSig: movementSignature(next.game_state),
      },
      commitSession: next,
      signal: null,
      done: true,
    };
  }

  const buffered =
    !sync.pendingSession || next.version > sync.pendingSession.version
      ? next
      : sync.pendingSession;
  const face = buffered.game_state?.lastRoll ?? 1;
  const signal: RollSignal | null =
    sync.activeRollTargetFace === null
      ? { id: sync.activeRollId, targetFace: face }
      : null;

  return {
    sync: {
      ...sync,
      knownVersion,
      activeRollTargetFace: sync.activeRollTargetFace ?? face,
      pendingSession: buffered,
    },
    commitSession: null,
    signal,
    done: false,
  };
}

export function failLocalRoll(sync: RollSyncState): {
  sync: RollSyncState;
  commitSession: SessionView | null;
} {
  const buffered = sync.pendingSession;
  if (buffered) {
    return {
      sync: {
        ...sync,
        knownVersion: Math.max(sync.knownVersion, buffered.version),
        activeRollId: null,
        activeRollTargetFace: null,
        pendingSession: null,
        hasActiveBoard: sync.hasActiveBoard || hasBoardState(buffered),
        lastMovementSig: movementSignature(buffered.game_state),
      },
      commitSession: buffered,
    };
  }
  return {
    sync: {
      ...sync,
      activeRollId: null,
      activeRollTargetFace: null,
      pendingSession: null,
    },
    commitSession: null,
  };
}

export function receiveRefresh(
  sync: RollSyncState,
  next: SessionView,
  reducedMotion: boolean,
): {
  sync: RollSyncState;
  commitSession: SessionView | null;
  signal: RollSignal | null;
  diceRolling: boolean | null;
} {
  if (next.version <= sync.knownVersion) {
    return { sync, commitSession: null, signal: null, diceRolling: null };
  }

  const knownVersion = next.version;

  if (sync.activeRollId !== null) {
    if (
      sync.activeRollTargetFace === null &&
      next.game_state?.movement &&
      next.game_state?.lastRoll
    ) {
      const targetFace = next.game_state.lastRoll;
      return {
        sync: {
          ...sync,
          knownVersion,
          activeRollTargetFace: targetFace,
          pendingSession: next,
        },
        commitSession: null,
        signal: { id: sync.activeRollId, targetFace },
        diceRolling: null,
      };
    }
    return {
      sync: {
        ...sync,
        knownVersion,
        pendingSession: next,
      },
      commitSession: null,
      signal: null,
      diceRolling: null,
    };
  }

  const nextSig = movementSignature(next.game_state);
  const isNewRoll = Boolean(
    next.game_state?.movement &&
    next.game_state?.lastRoll &&
    nextSig !== sync.lastMovementSig,
  );

  if (isNewRoll && !reducedMotion && sync.hasActiveBoard) {
    const nextSeq = sync.seq + 1;
    const targetFace = next.game_state!.lastRoll!;
    return {
      sync: {
        ...sync,
        seq: nextSeq,
        knownVersion,
        activeRollId: nextSeq,
        activeRollTargetFace: targetFace,
        pendingSession: next,
      },
      commitSession: null,
      signal: { id: nextSeq, targetFace },
      diceRolling: true,
    };
  }

  return {
    sync: {
      ...sync,
      knownVersion,
      hasActiveBoard: sync.hasActiveBoard || hasBoardState(next),
      lastMovementSig: nextSig,
    },
    commitSession: next,
    signal: null,
    diceRolling: null,
  };
}

export function landRoll(
  sync: RollSyncState,
  landedId: number,
): {
  sync: RollSyncState;
  commitSession: SessionView | null;
  handled: boolean;
} {
  if (sync.activeRollId === null || sync.activeRollId !== landedId) {
    return { sync, commitSession: null, handled: false };
  }
  const commitSession = sync.pendingSession;
  return {
    sync: {
      ...sync,
      knownVersion: commitSession
        ? Math.max(sync.knownVersion, commitSession.version)
        : sync.knownVersion,
      activeRollId: null,
      activeRollTargetFace: null,
      pendingSession: null,
      hasActiveBoard: commitSession
        ? sync.hasActiveBoard || hasBoardState(commitSession)
        : sync.hasActiveBoard,
      lastMovementSig: commitSession
        ? movementSignature(commitSession.game_state)
        : sync.lastMovementSig,
    },
    commitSession,
    handled: true,
  };
}

export function applyDirectUpdate(
  sync: RollSyncState,
  next: SessionView,
): RollSyncState {
  return {
    ...sync,
    knownVersion: Math.max(sync.knownVersion, next.version),
    hasActiveBoard: sync.hasActiveBoard || hasBoardState(next),
    lastMovementSig: movementSignature(next.game_state),
  };
}
