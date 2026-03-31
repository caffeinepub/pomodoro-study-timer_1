import { useCallback, useEffect, useRef, useState } from "react";

// --- Types ---
type Mode = "study" | "break" | "done";

interface Settings {
  studyMins: number;
  breakMins: number;
  totalSessions: number;
}

// --- Audio ---
function playAlarm() {
  try {
    const ctx = new (
      window.AudioContext || (window as any).webkitAudioContext
    )();
    const frequencies = [880, 660, 880, 1100];
    frequencies.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      osc.type = "sine";
      const start = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.3, start + 0.02);
      gain.gain.linearRampToValueAtTime(0, start + 0.15);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  } catch (_e) {
    // silently fail if audio context unavailable
  }
}

// --- URL helpers ---
function getUrlParams(): Partial<Settings> & { transparent?: boolean } {
  const p = new URLSearchParams(window.location.search);
  const result: Partial<Settings> & { transparent?: boolean } = {};
  if (p.get("study"))
    result.studyMins = Math.max(1, Number.parseInt(p.get("study")!, 10) || 90);
  if (p.get("break"))
    result.breakMins = Math.max(1, Number.parseInt(p.get("break")!, 10) || 10);
  if (p.get("sessions"))
    result.totalSessions = Math.max(
      1,
      Number.parseInt(p.get("sessions")!, 10) || 7,
    );
  if (p.get("transparent") === "1") result.transparent = true;
  return result;
}

function buildUrl(settings: Settings, transparent: boolean) {
  const p = new URLSearchParams();
  p.set("study", String(settings.studyMins));
  p.set("break", String(settings.breakMins));
  p.set("sessions", String(settings.totalSessions));
  if (transparent) p.set("transparent", "1");
  return `${window.location.origin}${window.location.pathname}?${p.toString()}`;
}

function updateUrl(settings: Settings, transparent: boolean) {
  window.history.replaceState({}, "", buildUrl(settings, transparent));
}

const LS_KEY = "pomodoro_settings";

function loadSettings(): Settings {
  const defaults: Settings = { studyMins: 90, breakMins: 10, totalSessions: 7 };
  try {
    const saved = localStorage.getItem(LS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return { ...defaults, ...parsed };
    }
  } catch (_) {}
  return defaults;
}

function saveSettings(s: Settings) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(s));
  } catch (_) {}
}

// --- Main App ---
export default function App() {
  const urlParams = getUrlParams();
  const lsSettings = loadSettings();

  const [settings, setSettings] = useState<Settings>({
    studyMins: urlParams.studyMins ?? lsSettings.studyMins,
    breakMins: urlParams.breakMins ?? lsSettings.breakMins,
    totalSessions: urlParams.totalSessions ?? lsSettings.totalSessions,
  });

  const [mode, setMode] = useState<Mode>("study");
  const [timeLeft, setTimeLeft] = useState(settings.studyMins * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [currentSession, setCurrentSession] = useState(1);
  const [showSettings, setShowSettings] = useState(false);
  const [bgTransparent, setBgTransparent] = useState(
    urlParams.transparent ?? false,
  );
  const [copied, setCopied] = useState(false);

  const [draftStudy, setDraftStudy] = useState(String(settings.studyMins));
  const [draftBreak, setDraftBreak] = useState(String(settings.breakMins));
  const [draftSessions, setDraftSessions] = useState(
    String(settings.totalSessions),
  );

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const currentSessionRef = useRef(currentSession);
  currentSessionRef.current = currentSession;

  useEffect(() => {
    if (bgTransparent) {
      document.body.classList.add("transparent-bg");
    } else {
      document.body.classList.remove("transparent-bg");
    }
    updateUrl(settings, bgTransparent);
  }, [bgTransparent, settings]);

  useEffect(() => {
    updateUrl(settings, bgTransparent);
  }, [settings, bgTransparent]);

  const stopTimer = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const handleTimerEnd = useCallback(() => {
    stopTimer();
    playAlarm();
    setIsRunning(false);

    const currentMode = modeRef.current;
    const s = settingsRef.current;
    const sess = currentSessionRef.current;

    if (currentMode === "study") {
      setMode("break");
      setTimeLeft(s.breakMins * 60);
      setIsRunning(true);
    } else if (currentMode === "break") {
      const nextSession = sess + 1;
      if (nextSession > s.totalSessions) {
        setMode("done");
        setTimeLeft(0);
      } else {
        setCurrentSession(nextSession);
        setMode("study");
        setTimeLeft(s.studyMins * 60);
        setIsRunning(true);
      }
    }
  }, [stopTimer]);

  useEffect(() => {
    if (isRunning && mode !== "done") {
      intervalRef.current = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            handleTimerEnd();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      stopTimer();
    }
    return stopTimer;
  }, [isRunning, mode, handleTimerEnd, stopTimer]);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const handleStartPause = () => {
    if (mode === "done") return;
    setIsRunning((r) => !r);
  };

  const handleReset = () => {
    stopTimer();
    setIsRunning(false);
    setMode("study");
    setCurrentSession(1);
    setTimeLeft(settings.studyMins * 60);
  };

  const handleSaveSettings = () => {
    const studyMins = Math.max(1, Number.parseInt(draftStudy, 10) || 25);
    const breakMins = Math.max(1, Number.parseInt(draftBreak, 10) || 5);
    const totalSessions = Math.max(1, Number.parseInt(draftSessions, 10) || 7);
    const newSettings = { studyMins, breakMins, totalSessions };
    setSettings(newSettings);
    saveSettings(newSettings);
    updateUrl(newSettings, bgTransparent);
    setShowSettings(false);
    stopTimer();
    setIsRunning(false);
    setMode("study");
    setCurrentSession(1);
    setTimeLeft(studyMins * 60);
  };

  const handleCopyLink = async () => {
    const url = buildUrl(settings, bgTransparent);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (_) {}
  };

  const handleToggleTransparent = () => {
    setBgTransparent((t) => !t);
  };

  const handleOpenSettings = () => {
    setDraftStudy(String(settings.studyMins));
    setDraftBreak(String(settings.breakMins));
    setDraftSessions(String(settings.totalSessions));
    setShowSettings((s) => !s);
  };

  const handleModalKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setShowSettings(false);
  };

  const handleModalBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) setShowSettings(false);
  };

  const innerBg =
    mode === "study"
      ? "oklch(0.32 0.11 155)"
      : mode === "break"
        ? "oklch(0.38 0.12 40)"
        : "oklch(0.28 0.08 260)";

  const outerBg =
    mode === "study"
      ? "oklch(0.38 0.12 155)"
      : mode === "break"
        ? "oklch(0.45 0.14 40)"
        : "oklch(0.35 0.09 260)";

  const glowClass =
    mode === "study"
      ? "pomo-glow-study"
      : mode === "break"
        ? "pomo-glow-break"
        : "pomo-glow-done";

  const labelText =
    mode === "study" ? "STUDY" : mode === "break" ? "BREAK" : "DONE!";

  const labelColor =
    mode === "study"
      ? "oklch(0.85 0.15 155)"
      : mode === "break"
        ? "oklch(0.88 0.14 60)"
        : "oklch(0.82 0.12 260)";

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "'Inter', sans-serif",
        background: bgTransparent ? "transparent" : "oklch(0.88 0.01 240)",
        overflow: "hidden",
      }}
    >
      {/* Outer card — rectangular cuboid */}
      <div
        data-ocid="pomo.card"
        className={`pomo-card-transition ${glowClass}`}
        style={{
          width: 420,
          height: 280,
          borderRadius: 22,
          background: outerBg,
          padding: 12,
          position: "relative",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Icon buttons row */}
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 6,
            marginBottom: 4,
          }}
        >
          <button
            type="button"
            data-ocid="pomo.open_modal_button"
            onClick={handleOpenSettings}
            title="Settings"
            style={{
              background: "oklch(1 0 0 / 0.12)",
              border: "none",
              borderRadius: 8,
              width: 30,
              height: 30,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 14,
              transition: "background 0.2s",
            }}
          >
            ⚙️
          </button>
          <button
            type="button"
            data-ocid="pomo.toggle"
            onClick={handleToggleTransparent}
            title={bgTransparent ? "Show background" : "Transparent background"}
            style={{
              background: bgTransparent
                ? "oklch(1 0 0 / 0.28)"
                : "oklch(1 0 0 / 0.12)",
              border: "none",
              borderRadius: 8,
              width: 30,
              height: 30,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 14,
              transition: "background 0.2s",
            }}
          >
            🌑
          </button>
          <button
            type="button"
            data-ocid="pomo.secondary_button"
            onClick={handleCopyLink}
            title="Copy share link"
            style={{
              background: copied
                ? "oklch(0.7 0.2 155 / 0.5)"
                : "oklch(1 0 0 / 0.12)",
              border: "none",
              borderRadius: 8,
              width: 30,
              height: 30,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 14,
              transition: "background 0.2s",
            }}
          >
            {copied ? "✓" : "🔗"}
          </button>
        </div>

        {/* Inner panel */}
        <div
          className="pomo-panel-transition"
          style={{
            flex: 1,
            borderRadius: 14,
            background: innerBg,
            boxShadow: "inset 0 2px 8px oklch(0 0 0 / 0.3)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 24px 14px",
          }}
        >
          {/* Mode label */}
          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
              letterSpacing: "0.22em",
              textTransform: "uppercase",
              color: labelColor,
              transition: "color 0.6s ease",
            }}
          >
            {labelText}
          </div>

          {/* Timer — plain large text, no ring */}
          <div
            style={{
              textAlign: "center",
            }}
          >
            <div
              style={{
                fontSize: 72,
                fontWeight: 800,
                color: "oklch(0.98 0 0)",
                lineHeight: 1,
                letterSpacing: "-0.03em",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {mode === "done" ? "00:00" : formatTime(timeLeft)}
            </div>

            {/* Session text — below timer, large and bold */}
            <div
              style={{
                marginTop: 10,
                fontSize: 22,
                fontWeight: 800,
                color: labelColor,
                letterSpacing: "0.06em",
                transition: "color 0.6s ease",
                textTransform: "uppercase",
              }}
            >
              {mode === "done"
                ? `All ${settings.totalSessions} sessions complete!`
                : `Session ${currentSession} / ${settings.totalSessions}`}
            </div>
          </div>

          {/* Buttons */}
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button
              type="button"
              data-ocid="pomo.primary_button"
              onClick={handleStartPause}
              disabled={mode === "done"}
              style={{
                background:
                  mode === "done" ? "oklch(0.5 0 0 / 0.4)" : "oklch(0.98 0 0)",
                color:
                  mode === "done"
                    ? "oklch(0.7 0 0)"
                    : mode === "study"
                      ? "oklch(0.30 0.10 155)"
                      : mode === "break"
                        ? "oklch(0.35 0.12 40)"
                        : "oklch(0.30 0.08 260)",
                border: "none",
                borderRadius: 10,
                padding: "8px 28px",
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: "0.08em",
                cursor: mode === "done" ? "not-allowed" : "pointer",
                fontFamily: "'Inter', sans-serif",
                transition: "background 0.2s, transform 0.1s",
                boxShadow:
                  mode !== "done" ? "0 2px 8px oklch(0 0 0 / 0.2)" : "none",
              }}
            >
              {isRunning ? "PAUSE" : "START"}
            </button>
            <button
              type="button"
              data-ocid="pomo.delete_button"
              onClick={handleReset}
              style={{
                background: "oklch(0.28 0.06 155 / 0.7)",
                color: "oklch(0.82 0.10 155)",
                border: "1px solid oklch(0.45 0.10 155 / 0.4)",
                borderRadius: 10,
                padding: "8px 18px",
                fontSize: 13,
                fontWeight: 600,
                letterSpacing: "0.06em",
                cursor: "pointer",
                fontFamily: "'Inter', sans-serif",
                transition: "background 0.2s",
              }}
            >
              RESET
            </button>
          </div>
        </div>
      </div>

      {/* Settings modal */}
      {showSettings && (
        <dialog
          data-ocid="pomo.modal"
          aria-label="Timer Settings"
          open
          style={{
            position: "fixed",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "oklch(0 0 0 / 0.5)",
            zIndex: 100,
            backdropFilter: "blur(4px)",
          }}
          onClick={handleModalBackdropClick}
          onKeyDown={handleModalKeyDown}
        >
          <div
            style={{
              background: "oklch(0.22 0.04 155)",
              borderRadius: 18,
              padding: 28,
              width: 300,
              boxShadow: "0 20px 60px oklch(0 0 0 / 0.5)",
              border: "1px solid oklch(0.35 0.08 155 / 0.4)",
            }}
          >
            <h3
              style={{
                margin: "0 0 20px",
                fontSize: 16,
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: "oklch(0.85 0.15 155)",
              }}
            >
              Settings
            </h3>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <label
                style={{ display: "flex", flexDirection: "column", gap: 5 }}
              >
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: "oklch(0.72 0.08 155)",
                  }}
                >
                  Study Duration (minutes)
                </span>
                <input
                  data-ocid="pomo.input"
                  type="number"
                  min="1"
                  max="240"
                  value={draftStudy}
                  onChange={(e) => setDraftStudy(e.target.value)}
                  style={{
                    background: "oklch(0.28 0.05 155 / 0.6)",
                    border: "1px solid oklch(0.42 0.09 155 / 0.5)",
                    borderRadius: 8,
                    padding: "8px 12px",
                    fontSize: 15,
                    fontWeight: 600,
                    color: "oklch(0.96 0 0)",
                    fontFamily: "'Inter', sans-serif",
                    outline: "none",
                    width: "100%",
                    boxSizing: "border-box" as const,
                  }}
                />
              </label>

              <label
                style={{ display: "flex", flexDirection: "column", gap: 5 }}
              >
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: "oklch(0.72 0.08 155)",
                  }}
                >
                  Break Duration (minutes)
                </span>
                <input
                  data-ocid="pomo.input"
                  type="number"
                  min="1"
                  max="60"
                  value={draftBreak}
                  onChange={(e) => setDraftBreak(e.target.value)}
                  style={{
                    background: "oklch(0.28 0.05 155 / 0.6)",
                    border: "1px solid oklch(0.42 0.09 155 / 0.5)",
                    borderRadius: 8,
                    padding: "8px 12px",
                    fontSize: 15,
                    fontWeight: 600,
                    color: "oklch(0.96 0 0)",
                    fontFamily: "'Inter', sans-serif",
                    outline: "none",
                    width: "100%",
                    boxSizing: "border-box" as const,
                  }}
                />
              </label>

              <label
                style={{ display: "flex", flexDirection: "column", gap: 5 }}
              >
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: "oklch(0.72 0.08 155)",
                  }}
                >
                  Total Sessions
                </span>
                <input
                  data-ocid="pomo.input"
                  type="number"
                  min="1"
                  max="20"
                  value={draftSessions}
                  onChange={(e) => setDraftSessions(e.target.value)}
                  style={{
                    background: "oklch(0.28 0.05 155 / 0.6)",
                    border: "1px solid oklch(0.42 0.09 155 / 0.5)",
                    borderRadius: 8,
                    padding: "8px 12px",
                    fontSize: 15,
                    fontWeight: 600,
                    color: "oklch(0.96 0 0)",
                    fontFamily: "'Inter', sans-serif",
                    outline: "none",
                    width: "100%",
                    boxSizing: "border-box" as const,
                  }}
                />
              </label>
            </div>

            <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
              <button
                type="button"
                data-ocid="pomo.save_button"
                onClick={handleSaveSettings}
                style={{
                  flex: 1,
                  background: "oklch(0.75 0.22 155)",
                  color: "oklch(0.18 0.06 155)",
                  border: "none",
                  borderRadius: 10,
                  padding: "10px",
                  fontSize: 13,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  cursor: "pointer",
                  fontFamily: "'Inter', sans-serif",
                }}
              >
                Save
              </button>
              <button
                type="button"
                data-ocid="pomo.cancel_button"
                onClick={() => setShowSettings(false)}
                style={{
                  flex: 1,
                  background: "oklch(0.28 0.05 155 / 0.5)",
                  color: "oklch(0.72 0.08 155)",
                  border: "1px solid oklch(0.42 0.09 155 / 0.4)",
                  borderRadius: 10,
                  padding: "10px",
                  fontSize: 13,
                  fontWeight: 600,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  cursor: "pointer",
                  fontFamily: "'Inter', sans-serif",
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
