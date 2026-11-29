import './index.css';

import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  InitResponse,
  LeaderboardEntry,
  ScoreResponse,
} from '../shared/api';
import { getDailyInfo } from '../shared/daily';
import { generateArena } from '../shared/game/arena';
import { clamp } from '../shared/game/math';
import {
  type GameState,
  type InputState,
  type RunSummary,
  createGame,
  createInput,
  getRunSummary,
  updateGame,
} from '../shared/game/simulation';
import { BriefingModal } from './ui/BriefingModal';
import { CRTOverlay } from './ui/CRTOverlay';
import { GameOverModal } from './ui/GameOverModal';
import { HUD } from './ui/HUD';
import { LeaderboardModal } from './ui/LeaderboardModal';
import { PauseMenu } from './ui/PauseMenu';
import { TouchControls } from './ui/TouchControls';
import type { GameView } from './ui/types';
import { createRenderer, type Renderer } from './render/renderer';
import { sound } from './audio/sound';

export const GameApp = () => {
  const [view, setView] = useState<GameView>('briefing');
  const [initData, setInitData] = useState<InitResponse | null>(null);
  const [crtEnabled, setCrtEnabled] = useState(true);
  const [audioMuted, setAudioMuted] = useState<boolean>(() => sound.isMuted());
  const [isTouchDevice] = useState(
    () =>
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      window.matchMedia('(pointer: coarse)').matches
  );

  // Portrait handling for mobile: we still ask the platform for a landscape
  // lock, but that request is refused inside Reddit's cross-origin iframe and
  // does not exist at all on iOS — so portrait has to stay playable. A short,
  // dismissible hint replaces the old blocking overlay and the run never pauses.
  const [isPortrait, setIsPortrait] = useState(false);
  const [isSmallScreen, setIsSmallScreen] = useState(false);
  const [portraitHintDismissed, setPortraitHintDismissed] = useState(false);
  const showPortraitHint =
    isTouchDevice &&
    view === 'playing' &&
    isPortrait &&
    isSmallScreen &&
    !portraitHintDismissed;

  useEffect(() => {
    if (!isTouchDevice) return;
    const sync = () => {
      setIsPortrait(window.matchMedia('(orientation: portrait)').matches);
      setIsSmallScreen(
        Math.min(window.innerWidth, window.innerHeight) <= 600
      );
    };
    sync();
    const mediaQuery = window.matchMedia('(orientation: portrait)');
    mediaQuery.addEventListener('change', sync);
    window.addEventListener('resize', sync);
    return () => {
      mediaQuery.removeEventListener('change', sync);
      window.removeEventListener('resize', sync);
    };
  }, [isTouchDevice]);

  // Ask for landscape synchronously from a user gesture where possible:
  // browsers only honour the lock inside a gesture or a fullscreen context, so
  // the deploy/resume click is the best chance we get.
  const attemptLandscapeLock = useCallback(() => {
    if (!isTouchDevice) return;
    try {
      const orientation = screen.orientation;
      const lock = orientation?.lock;
      if (typeof lock === 'function') {
        const request = lock.call(orientation, 'landscape');
        if (request && typeof request.catch === 'function') {
          void request.catch(() => {
            // Rejected inside the Reddit iframe; portrait stays playable.
          });
        }
      }
    } catch {
      // Orientation lock unsupported (iOS / embedded WebView).
    }
  }, [isTouchDevice]);

  useEffect(() => {
    if (!isTouchDevice || view !== 'playing') return;
    attemptLandscapeLock();
    return () => {
      try {
        screen.orientation.unlock();
      } catch {
        // Nothing was locked.
      }
    };
  }, [attemptLandscapeLock, isTouchDevice, view]);

  // The hint is informational only: hide it after a few seconds so it never
  // sits on top of the play area.
  useEffect(() => {
    if (!showPortraitHint) return;
    const timer = window.setTimeout(() => setPortraitHintDismissed(true), 6000);
    return () => window.clearTimeout(timer);
  }, [showPortraitHint]);

  const handleToggleAudio = useCallback(() => {
    const next = sound.toggleMute();
    setAudioMuted(next);
  }, []);

  // Active game simulation state
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<InputState>(createInput());
  const animFrameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const accumulatorRef = useRef<number>(0);
  const gameStateRef = useRef<GameState | null>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const dragStartPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const hasDraggedRef = useRef<boolean>(false);
  const isPointerLockedRef = useRef<boolean>(false);

  // Keep ref updated for the animation frame loop
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  // Initialize daily arena info from server or deterministic fallback
  useEffect(() => {
    let cancelled = false;
    const fetchInit = async () => {
      try {
        const res = await fetch('/api/init');
        if (!res.ok) {
          throw new Error(`Init failed (${res.status})`);
        }
        const data: InitResponse = await res.json();
        if (!cancelled) {
          setInitData(data);
        }
      } catch {
        // Fallback to local deterministic generator
        if (!cancelled) {
          const fallbackDaily = getDailyInfo(new Date());
          setInitData({
            type: 'init',
            daily: fallbackDaily,
            serverNow: new Date().toISOString(),
            username: 'OPERATOR',
            canSubmit: true,
            personalBest: null,
            rank: null,
            totalPlayers: 1,
            leaderboard: [
              {
                rank: 1,
                username: 'OPERATOR',
                score: 4200,
                isCurrentUser: true,
              },
            ],
          });
        }
      }
    };
    void fetchInit();
    return () => {
      cancelled = true;
    };
  }, []);

  // Start a new run
  const handleStartRun = useCallback(() => {
    const daily = initData?.daily ?? getDailyInfo(new Date());
    const arena = generateArena(daily.seed, daily.arenaName);
    const newGame = createGame(arena, daily.seed);
    inputRef.current = createInput();
    setGameState(newGame);
    gameStateRef.current = newGame;
    setRunSummary(null);
    accumulatorRef.current = 0;
    lastTimeRef.current = performance.now();
    attemptLandscapeLock();
    setView('playing');
  }, [attemptLandscapeLock, initData]);

  // Submit score to server if finished
  const submitScore = useCallback(
    async (summary: RunSummary) => {
      if (!initData) return;
      try {
        const response = await fetch('/api/score', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dayKey: initData.daily.dayKey,
            score: summary.score,
            kills: summary.kills,
            shotsFired: summary.shotsFired,
            shotsHit: summary.shotsHit,
            durationMs: summary.durationMs,
            outcome: summary.outcome,
          }),
        });

        if (response.ok) {
          const result: ScoreResponse = await response.json();
          setInitData((prev) =>
            prev
              ? {
                  ...prev,
                  personalBest: result.personalBest,
                  rank: result.rank,
                  totalPlayers: result.totalPlayers,
                  leaderboard: result.leaderboard,
                }
              : prev
          );
        }
      } catch {
        // Best effort submission; the run remains playable offline.
      }
    },
    [initData]
  );

  // Main simulation & render loop
  useEffect(() => {
    if (view !== 'playing') {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      return;
    }

    const fixedStep = 1 / 60;
    const loop = (timestamp: number) => {
      const frameDelta =
        lastTimeRef.current > 0
          ? Math.min(0.1, (timestamp - lastTimeRef.current) / 1000)
          : fixedStep;
      lastTimeRef.current = timestamp;

      const current = gameStateRef.current;
      if (current && current.status === 'playing') {
        accumulatorRef.current += frameDelta;
        let steps = 0;
        while (
          accumulatorRef.current >= fixedStep &&
          steps < 6 &&
          current.status === 'playing'
        ) {
          const prevCooldown = current.player.fireCooldown;
          const prevHealth = current.player.health;
          const prevEventsCount = current.events.length;
          const prevShotsHit = current.shotsHit;
          const prevKills = current.kills;

          updateGame(current, inputRef.current, fixedStep);
          inputRef.current.interact = false;
          accumulatorRef.current -= fixedStep;
          steps += 1;

          // Procedural Audio SFX Triggers
          if (prevCooldown <= 0 && current.player.fireCooldown > 0) {
            sound.playShoot();
          }
          if (current.player.health < prevHealth) {
            sound.playHurt();
          }
          if (current.events.length > prevEventsCount) {
            const newEvents = current.events.slice(prevEventsCount);
            for (const evt of newEvents) {
              if (evt.text === 'BLAST DOOR OPENED') sound.playDoorOpen();
              else if (evt.text === 'BLAST DOOR CLOSED') sound.playDoorClose();
              else if (evt.kind === 'kill') sound.playKill();
              else if (evt.kind === 'pickup') sound.playPickup();
              else if (evt.kind === 'reload') sound.playReload();
              else if (evt.kind === 'empty') sound.playEmpty();
              else if (evt.kind === 'victory') sound.playVictory();
              else if (evt.kind === 'defeat') sound.playDefeat();
            }
          } else if (current.shotsHit > prevShotsHit && current.kills === prevKills) {
            sound.playHit();
          }
        }

        const canvas = canvasRef.current;
        if (canvas) {
          const context = canvas.getContext('2d');
          if (context) {
            if (rendererRef.current === null) {
              rendererRef.current = createRenderer(canvas.width, canvas.height);
            }
            rendererRef.current.render(context, current);
          }
        }

        setGameState({ ...current });

        if (current.status !== 'playing') {
          if (current.status === 'victory') sound.playVictory();
          else sound.playDefeat();
          const summary = getRunSummary(current);
          setRunSummary(summary);
          void submitScore(summary);
          setView('gameover');
          return;
        }
      }

      animFrameRef.current = requestAnimationFrame(loop);
    };

    lastTimeRef.current = performance.now();
    animFrameRef.current = requestAnimationFrame(loop);

    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [view, submitScore]);

  // Keyboard controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      if (e.key === 'Escape') {
        if (document.pointerLockElement) {
          try {
            document.exitPointerLock?.();
          } catch {
            // Ignore error
          }
        }
        if (view === 'playing') {
          setView('paused');
        } else if (view === 'paused') {
          setView('playing');
        }
        return;
      }

      if (view !== 'playing') return;

      const input = inputRef.current;
      switch (e.key.toLowerCase()) {
        case 'w':
        case 'arrowup':
          input.forward = 1;
          break;
        case 's':
        case 'arrowdown':
          input.forward = -1;
          break;
        case 'a':
          input.strafe = -1;
          break;
        case 'd':
          input.strafe = 1;
          break;
        case 'arrowleft':
          input.turn = -1;
          break;
        case 'arrowright':
          input.turn = 1;
          break;
        case ' ':
          input.shoot = true;
          break;
        case 'r':
          input.reload = true;
          break;
        case 'e':
        case 'f':
          input.interact = true;
          break;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const input = inputRef.current;
      switch (e.key.toLowerCase()) {
        case 'w':
        case 'arrowup':
          if (input.forward > 0) input.forward = 0;
          break;
        case 's':
        case 'arrowdown':
          if (input.forward < 0) input.forward = 0;
          break;
        case 'a':
          if (input.strafe < 0) input.strafe = 0;
          break;
        case 'd':
          if (input.strafe > 0) input.strafe = 0;
          break;
        case 'arrowleft':
          if (input.turn < 0) input.turn = 0;
          break;
        case 'arrowright':
          if (input.turn > 0) input.turn = 0;
          break;
        case ' ':
          input.shoot = false;
          break;
        case 'r':
          input.reload = false;
          break;
        case 'e':
        case 'f':
          input.interact = false;
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [view]);

  // Listen for pointer lock changes and mouse movement during pointer lock
  useEffect(() => {
    const handleDocumentMouseMove = (e: MouseEvent) => {
      if (view === 'playing' && document.pointerLockElement === canvasRef.current) {
        inputRef.current.lookDelta += clamp(e.movementX * 0.003, -0.35, 0.35);
      }
    };

    const handlePointerLockChange = () => {
      isPointerLockedRef.current = document.pointerLockElement === canvasRef.current;
      if (!isPointerLockedRef.current) {
        inputRef.current.shoot = false;
        isDraggingRef.current = false;
        hasDraggedRef.current = false;
      }
    };

    document.addEventListener('mousemove', handleDocumentMouseMove);
    document.addEventListener('pointerlockchange', handlePointerLockChange);
    return () => {
      document.removeEventListener('mousemove', handleDocumentMouseMove);
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
    };
  }, [view]);

  // Viewport mouse interactions:
  // - In pointer lock mode: moving mouse looks around; left click fires gun.
  // - In drag fallback mode: dragging mouse aims/turns camera WITHOUT firing.
  //   A clean click (press & release without drag) fires a single shot.
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (view !== 'playing') {
        return;
      }

      // If already pointer locked, left click fires
      if (isPointerLockedRef.current) {
        if (e.button === 0) {
          inputRef.current.shoot = true;
        }
        return;
      }

      // If not pointer locked, request pointer lock on canvas click
      if (e.button === 0 && canvasRef.current && document.pointerLockElement !== canvasRef.current) {
        try {
          const promise = canvasRef.current.requestPointerLock?.() as unknown;
          if (promise && typeof (promise as Promise<void>).catch === 'function') {
            (promise as Promise<void>).catch(() => {
              // Ignore pointer lock rejection (e.g. synthetic event or iframe sandbox constraints)
            });
          }
        } catch {
          // Ignore pointer lock rejection
        }
      }

      // Start drag tracking for aim/turn
      if (e.button === 0 || e.button === 2) {
        isDraggingRef.current = true;
        hasDraggedRef.current = false;
        dragStartPosRef.current = { x: e.clientX, y: e.clientY };
      }
    },
    [view]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (view !== 'playing' || isPointerLockedRef.current) {
        return;
      }

      if (isDraggingRef.current) {
        const dist = Math.hypot(
          e.clientX - dragStartPosRef.current.x,
          e.clientY - dragStartPosRef.current.y
        );
        if (dist > 4) {
          hasDraggedRef.current = true;
          inputRef.current.lookDelta += clamp(e.movementX * 0.004, -0.35, 0.35);
        }
      }
    },
    [view]
  );

  const handleMouseUp = useCallback(
    (e: React.MouseEvent) => {
      if (isPointerLockedRef.current) {
        if (e.button === 0) {
          inputRef.current.shoot = false;
        }
        return;
      }

      if (isDraggingRef.current) {
        // If the mouse was released without dragging, register a single shot
        if (e.button === 0 && !hasDraggedRef.current) {
          inputRef.current.shoot = true;
          setTimeout(() => {
            inputRef.current.shoot = false;
          }, 40);
        }
        isDraggingRef.current = false;
        hasDraggedRef.current = false;
      }
    },
    []
  );

  const handleMouseLeave = useCallback(() => {
    if (!isPointerLockedRef.current) {
      isDraggingRef.current = false;
      hasDraggedRef.current = false;
      inputRef.current.shoot = false;
    }
  }, []);

  // Fallback daily data
  const currentDaily = initData?.daily ?? getDailyInfo(new Date());
  const currentLeaderboard: LeaderboardEntry[] = initData?.leaderboard ?? [];

  return (
    <div
      className={`hell-game-viewport ${isTouchDevice ? 'has-touch-controls' : ''}`}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
      onContextMenu={(e) => {
        if (view === 'playing') {
          e.preventDefault();
        }
      }}
    >
      {/* 2.5D Canvas Viewport */}
      <canvas
        ref={canvasRef}
        id="hell-canvas"
        className="hell-game-canvas"
        width={320}
        height={240}
      />

      {/* CRT Scanline Overlay */}
      <CRTOverlay enabled={crtEnabled} />

      {/* HUD during gameplay */}
      {view === 'playing' && gameState && (
        <>
          <HUD
            gameState={gameState}
            onPause={() => setView('paused')}
            onReload={() => {
              inputRef.current.reload = true;
              setTimeout(() => {
                inputRef.current.reload = false;
              }, 100);
            }}
            onInteract={() => {
              inputRef.current.interact = true;
            }}
            audioMuted={audioMuted}
            onToggleAudio={handleToggleAudio}
          />

          {isTouchDevice && (
            <TouchControls
              onMoveChange={(forward, strafe) => {
                inputRef.current.forward = forward;
                inputRef.current.strafe = strafe;
              }}
              onTurnDelta={(deltaAngle) => {
                inputRef.current.lookDelta += deltaAngle;
              }}
              onFireStart={() => {
                inputRef.current.shoot = true;
              }}
              onFireEnd={() => {
                inputRef.current.shoot = false;
              }}
              onReload={() => {
                inputRef.current.reload = true;
                setTimeout(() => {
                  inputRef.current.reload = false;
                }, 100);
              }}
              canOpenDoor={gameState.canOpenDoor}
              onInteract={() => {
                inputRef.current.interact = true;
              }}
              onPause={() => setView('paused')}
            />
          )}

          {/* Portrait hint: advisory only — the run keeps going */}
          {showPortraitHint && (
            <div className="hell-portrait-hint" role="status">
              <span className="hell-portrait-hint-icon" aria-hidden="true" />
              <span className="hell-portrait-hint-text">
                Rotate your phone for a wider view — you can keep playing
              </span>
              <button
                type="button"
                className="hell-portrait-hint-close"
                onClick={() => setPortraitHintDismissed(true)}
                aria-label="Dismiss rotate hint"
              >
                ✕
              </button>
            </div>
          )}
        </>
      )}

      {/* Briefing Modal */}
      {view === 'briefing' && (
        <BriefingModal
          daily={currentDaily}
          totalPlayers={initData?.totalPlayers ?? 0}
          personalBest={initData?.personalBest ?? null}
          onStart={handleStartRun}
          onViewLeaderboard={() => setView('leaderboard')}
        />
      )}

      {/* Pause Menu */}
      {view === 'paused' && (
        <PauseMenu
          onResume={() => {
            attemptLandscapeLock();
            setView('playing');
          }}
          onRestart={handleStartRun}
          onQuit={() => setView('briefing')}
          crtEnabled={crtEnabled}
          onToggleCrt={() => setCrtEnabled((prev) => !prev)}
          audioMuted={audioMuted}
          onToggleAudio={handleToggleAudio}
        />
      )}

      {/* Game Over Modal */}
      {view === 'gameover' && runSummary && (
        <GameOverModal
          summary={runSummary}
          personalBest={initData?.personalBest ?? null}
          rank={initData?.rank ?? null}
          totalPlayers={initData?.totalPlayers ?? 1}
          daily={currentDaily}
          onRestart={handleStartRun}
          onViewLeaderboard={() => setView('leaderboard')}
        />
      )}

      {/* Leaderboard Modal */}
      {view === 'leaderboard' && (
        <LeaderboardModal
          daily={currentDaily}
          leaderboard={currentLeaderboard}
          totalPlayers={initData?.totalPlayers ?? 0}
          currentUsername={initData?.username ?? null}
          onClose={() => setView('briefing')}
        />
      )}
    </div>
  );
};

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element');
}

createRoot(root).render(
  <StrictMode>
    <GameApp />
  </StrictMode>
);
