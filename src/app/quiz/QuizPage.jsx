import React, { useState, useEffect, useCallback, useRef } from "react";
import { useParams } from "react-router-dom";
import "./QuizPage.css";
import { fetchWithRetry } from "./quizApi";
import MessageModal from "./MessageModal";

const API_BASE_URL = process.env.REACT_APP_API_BASE_URL;

const JSON_HEADERS = { "Content-Type": "application/json" };

// Shown while a request is waiting to be retried (cleared when it settles)
const RETRY_NOTICE = "Connection is slow — retrying…";
// Time-up submissions are spread over this window so a whole class whose
// timers end together doesn't hit the server in the same instant
const TIME_UP_SUBMIT_JITTER_MS = 2000;

// sessionStorage can throw (privacy modes, disabled storage) - never let it break the exam
const readStoredRegistration = (key) => {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
};

const storeRegistration = (key, registrationId) => {
  try {
    window.sessionStorage.setItem(key, registrationId);
  } catch {
    // ignore - resume after refresh just won't be available
  }
};

const clearStoredRegistration = (key) => {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
};

const LIMIT_REACHED_MESSAGE =
  "You have reached the maximum number of attempts for this quiz.";

// Body class while an exam is running: hides the site header / footer so
// the exam gets the whole screen (see QuizPage.css, "FOCUS MODE")
const FOCUS_MODE_CLASS = "quiz-focus-mode";

// Leave fullscreen (if active) - never throws
const exitFullscreenSafely = () => {
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    }
  } catch {
    // ignore
  }
};

// Parse a JSON body without throwing on empty / non-JSON responses
const readJson = async (response) => {
  try {
    return await response.json();
  } catch {
    return {};
  }
};

const QuizPage = () => {
  const { quizId: urlQuizId } = useParams(); // Get quiz ID from URL params
  const quizIdToUse = urlQuizId || "default-quiz"; // Fallback if no ID provided
  const storageKey = `quiz_registration_${quizIdToUse}`;

  // Registration state
  const [isRegistered, setIsRegistered] = useState(false);
  const [registrationId, setRegistrationId] = useState(null);
  const [registrationData, setRegistrationData] = useState({
    name: "",
    email: "",
    phone: "",
    class: "",
    college: "",
    location: "",
  });
  const [registrationLoading, setRegistrationLoading] = useState(false);
  // True while a stored registration (from a refresh) is being resumed
  const [isResuming, setIsResuming] = useState(
    () => !!readStoredRegistration(storageKey),
  );
  const resumeCheckedRef = useRef(null);
  // True while a start requested after register ("new" / "returning") hasn't
  // succeeded yet, so the Start Quiz retry button also asks for a new attempt.
  // Never set by the on-mount resume: a refresh must not begin a new attempt.
  const startAsNewAttemptRef = useRef(false);

  // Tab switching detection
  const tabSwitchCountRef = useRef(0);
  const [showTabWarning, setShowTabWarning] = useState(false);

  // Quiz state
  const [activeQuizId, setActiveQuizId] = useState(null); // Store active quiz ID from backend
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [questionNumber, setQuestionNumber] = useState(0);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [quizStarted, setQuizStarted] = useState(false);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  // 1, 2, 3... from the server's QUESTION / RESULT payloads
  const [attemptNumber, setAttemptNumber] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // Inline, non-dismissible status line (only the "retrying" indicator)
  const [notice, setNotice] = useState(null);
  // Info / success message shown in a modal until closed
  // ({ message, variant, title }, e.g. welcome back or a 409 resync)
  const [infoMessage, setInfoMessage] = useState(null);
  // "Submit quiz?" confirmation modal
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  // The time-up modal was closed (an inline status line remains)
  const [timeUpModalDismissed, setTimeUpModalDismissed] = useState(false);
  // Scrolling area of the question screen (reset for every new question)
  const quizBodyRef = useRef(null);

  // Timer state - the server's remaining time is turned into an absolute end time
  const [timeRemaining, setTimeRemaining] = useState(0);
  const endTimeRef = useRef(null);
  // Set when the countdown reaches 0; the auto-submit follows after a random delay
  const [timeUp, setTimeUp] = useState(false);
  // True once the delayed time-up submit has fired (never schedule a second one)
  const timeUpSubmitFiredRef = useRef(false);

  // Result state
  const [result, setResult] = useState(null);

  // Guards against submitting the quiz twice (timer + button at the same moment)
  const isSubmittingRef = useRef(false);
  // Guards against sending the same answer twice (double-click on Next)
  const isAnsweringRef = useRef(false);

  // Format time as MM:SS
  const formatTime = (seconds) => {
    if (seconds === null || seconds === undefined || isNaN(seconds)) {
      return "10:00"; // Default fallback (0 must show as 00:00)
    }
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    // Ensure both minutes and seconds are always 2 digits
    const minsStr = mins.toString().padStart(2, "0");
    const secsStr = secs.toString().padStart(2, "0");
    return `${minsStr}:${secsStr}`;
  };

  // Get score message styling
  const getScoreStyle = (level) => {
    switch (level) {
      case "excellent":
        return "score-excellent";
      case "good":
        return "score-good";
      case "average":
        return "score-average";
      case "below_average":
        return "score-below-average";
      case "poor":
        return "score-poor";
      default:
        return "";
    }
  };

  // Handle registration input change
  const handleRegistrationChange = (e) => {
    const { name, value } = e.target;
    setRegistrationData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // Show an info message in a modal (stays until the candidate closes it)
  const showNotice = useCallback((message, variant = "info", title = "") => {
    setInfoMessage({ message, variant, title });
  }, []);

  // "Retrying" notice stays up until the request settles
  const showRetryNotice = useCallback(() => {
    setNotice(RETRY_NOTICE);
  }, []);

  // Remove the retry notice, but keep any other notice
  const clearRetryNotice = useCallback(() => {
    setNotice((prev) => (prev === RETRY_NOTICE ? null : prev));
  }, []);

  // Sync the local countdown with the server's remaining time (seconds)
  const syncTimer = useCallback((seconds) => {
    const secs = Number(seconds);
    if (!Number.isFinite(secs)) return;
    const safeSecs = Math.max(0, Math.round(secs));
    endTimeRef.current = Date.now() + safeSecs * 1000;
    setTimeRemaining(safeSecs);
  }, []);

  // Keep the attempt number from any payload that carries one
  const applyAttemptNumber = useCallback((data) => {
    const n = Number(data && data.attemptNumber);
    if (Number.isFinite(n) && n > 0) setAttemptNumber(n);
  }, []);

  // Apply a QUESTION payload (from start or a 409 resync)
  const applyQuestion = useCallback(
    (data) => {
      if (data.quiz_id) setActiveQuizId(data.quiz_id);
      applyAttemptNumber(data);
      setCurrentQuestion(data.question);
      setQuestionNumber(data.questionNumber);
      setTotalQuestions(data.totalQuestions);
      syncTimer(data.timeRemaining);
    },
    [syncTimer, applyAttemptNumber],
  );

  // Apply a RESULT payload (finished === true) so the result screen renders
  const showResult = useCallback(
    (data) => {
      applyAttemptNumber(data);
      setResult(data);
      setQuizSubmitted(true);
      setQuizStarted(true);
      setShowTabWarning(false);
    },
    [applyAttemptNumber],
  );

  // Start (or resume) the attempt for a registration.
  // A running attempt is always resumed. For a finished one the server starts
  // a new attempt when newAttempt is true, otherwise it returns the latest RESULT.
  // Resolves with the payload on success, null otherwise.
  const startQuiz = useCallback(
    async (regId, { newAttempt = false } = {}) => {
      if (!regId) {
        setError("Registration not found. Please register again.");
        setIsRegistered(false);
        return null;
      }
      setLoading(true);
      setError(null);
      try {
        const response = await fetchWithRetry(
          `${API_BASE_URL}/api/quiz/start`,
          {
            method: "POST",
            headers: JSON_HEADERS,
            body: JSON.stringify(
              newAttempt
                ? { registrationId: regId, newAttempt: true }
                : { registrationId: regId },
            ),
          },
          { onRetry: showRetryNotice },
        );

        const data = await readJson(response);

        if (response.status === 404 || response.status === 409) {
          // 404: stored registration no longer exists
          // 409 (limit_reached): no attempts left
          // Either way - back to the form with the server's message
          startAsNewAttemptRef.current = false;
          clearStoredRegistration(storageKey);
          setRegistrationId(null);
          setIsRegistered(false);
          throw new Error(
            data.message ||
              (response.status === 404
                ? "Registration not found. Please register again."
                : LIMIT_REACHED_MESSAGE),
          );
        }

        if (!response.ok) {
          throw new Error(data.message || "Failed to start quiz");
        }

        startAsNewAttemptRef.current = false;
        if (data.finished) {
          showResult(data);
        } else {
          applyQuestion(
            Number.isFinite(Number(data.timeRemaining))
              ? data
              : { ...data, timeRemaining: data.durationSeconds || 600 },
          );
          setSelectedAnswer(null);
          setQuizStarted(true);
        }
        window.scrollTo(0, 0); // Scroll to top when quiz starts
        return data;
      } catch (err) {
        setError(err.message);
        console.error("Start quiz error:", err);
        return null;
      } finally {
        clearRetryNotice();
        setLoading(false);
      }
    },
    [storageKey, applyQuestion, showResult, showRetryNotice, clearRetryNotice],
  );

  // On mount: resume a registration stored in this browser tab (refresh / reopen)
  useEffect(() => {
    if (resumeCheckedRef.current === storageKey) return; // StrictMode double-invoke guard
    resumeCheckedRef.current = storageKey;

    const storedId = readStoredRegistration(storageKey);
    if (!storedId) {
      setIsResuming(false);
      return;
    }
    setIsResuming(true);
    setRegistrationId(storedId);
    setIsRegistered(true);
    // Never newAttempt here: resumes a running attempt, or shows the latest result
    startQuiz(storedId).finally(() => setIsResuming(false));
  }, [storageKey, startQuiz]);

  // Register for quiz
  const registerHandler = async (e) => {
    e.preventDefault();
    setRegistrationLoading(true);
    setError(null);

    try {
      const response = await fetchWithRetry(
        `${API_BASE_URL}/api/quiz-registration/register`,
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({
            quizId: quizIdToUse,
            ...registrationData,
          }),
        },
        { onRetry: showRetryNotice },
      );
      clearRetryNotice();

      const data = await readJson(response);

      if (response.status === 409) {
        // limit_reached, identity_conflict or any other conflict - don't start
        startAsNewAttemptRef.current = false;
        clearStoredRegistration(storageKey);
        setRegistrationId(null);
        throw new Error(
          data.message ||
            (data.status === "limit_reached"
              ? LIMIT_REACHED_MESSAGE
              : "Registration failed"),
        );
      }

      if (!response.ok) {
        // 400 validation error
        throw new Error(data.message || "Registration failed");
      }

      if (!data.registrationId) {
        throw new Error("Registration failed");
      }

      // "in_progress" (200): an attempt is running - resume it.
      // "new" (201) / "returning" (200): begin a new attempt. newAttempt is
      // harmless if an attempt is running (the server resumes it), so it is
      // the default for any other status too.
      const newAttempt = data.status !== "in_progress";
      storeRegistration(storageKey, data.registrationId);
      setRegistrationId(data.registrationId);
      setIsRegistered(true);
      startAsNewAttemptRef.current = newAttempt;
      // Auto-start (or resume) quiz after registration
      const started = await startQuiz(data.registrationId, { newAttempt });

      if (data.status === "returning" && started && !started.finished) {
        const previous = Number(data.attemptCount);
        const nextAttempt =
          Number(started.attemptNumber) ||
          (Number.isFinite(previous) ? previous + 1 : null);
        showNotice(
          nextAttempt
            ? `Welcome back! This is attempt #${nextAttempt}.`
            : "Welcome back!",
          "success",
          "Welcome back",
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      clearRetryNotice();
      setRegistrationLoading(false);
    }
  };

  // Start Quiz button on the instructions screen
  // (shown only when the automatic start failed - retries it the same way)
  const startQuizHandler = () => {
    startQuiz(registrationId || readStoredRegistration(storageKey), {
      newAttempt: startAsNewAttemptRef.current,
    });
  };

  // "Start a new attempt" on the result screen: reset everything and go back
  // to the (still filled-in) registration form. The new attempt itself begins
  // only after the candidate confirms their details (register -> "returning"
  // -> start with newAttempt).
  const startNewAttemptHandler = () => {
    exitFullscreenSafely();
    clearStoredRegistration(storageKey);

    // Refs
    startAsNewAttemptRef.current = false;
    tabSwitchCountRef.current = 0;
    endTimeRef.current = null;
    timeUpSubmitFiredRef.current = false;
    isSubmittingRef.current = false;
    isAnsweringRef.current = false;

    // Quiz / result / timer state (registrationData is kept on purpose)
    setRegistrationId(null);
    setIsRegistered(false);
    setShowTabWarning(false);
    setActiveQuizId(null);
    setCurrentQuestion(null);
    setQuestionNumber(0);
    setTotalQuestions(0);
    setSelectedAnswer(null);
    setQuizStarted(false);
    setQuizSubmitted(false);
    setAttemptNumber(null);
    setLoading(false);
    setError(null);
    setNotice(null);
    setInfoMessage(null);
    setConfirmSubmitOpen(false);
    setTimeUpModalDismissed(false);
    setTimeRemaining(0);
    setTimeUp(false);
    setResult(null);
    window.scrollTo(0, 0);
  };

  // Submit quiz without asking (used by the timer, tab-switch and after confirmation)
  const submitQuizNow = useCallback(
    async (reason = "manual") => {
      if (!activeQuizId) {
        setError("Quiz ID not found");
        return;
      }
      if (isSubmittingRef.current) return;
      isSubmittingRef.current = true;

      setLoading(true);
      setError(null);
      try {
        const response = await fetchWithRetry(
          `${API_BASE_URL}/api/quiz/submit-quiz/${activeQuizId}`,
          {
            method: "POST",
            headers: JSON_HEADERS,
          },
          { onRetry: showRetryNotice },
        );

        const data = await readJson(response);

        if (!response.ok) {
          throw new Error(data.message || "Failed to submit quiz");
        }

        // The server sets isTimeExpired itself
        showResult(data);
      } catch (err) {
        console.error(`Submit quiz (${reason}) error:`, err);
        setError(err.message);
        isSubmittingRef.current = false; // allow a retry with the Submit button
      } finally {
        clearRetryNotice();
        setLoading(false);
      }
    },
    [activeQuizId, showResult, showRetryNotice, clearRetryNotice],
  );

  // Manually submit quiz (Submit Quiz button)
  const submitQuizHandler = async () => {
    if (!activeQuizId) {
      setError("Quiz ID not found");
      return;
    }
    // Once time is up there is nothing to confirm - the button just retries
    // a time-up submission that failed
    if (timeUp) {
      await submitQuizNow("timeout");
      return;
    }
    // Ask first (modal, see renderModal) - Confirm calls confirmSubmitHandler
    setConfirmSubmitOpen(true);
  };

  // "Submit Quiz" in the confirmation modal
  const confirmSubmitHandler = async () => {
    setConfirmSubmitOpen(false);
    await submitQuizNow("manual");
  };

  // Submit answer
  const submitAnswerHandler = async () => {
    if (!activeQuizId) {
      setError("Quiz ID not found");
      return;
    }
    if (!selectedAnswer || !currentQuestion || timeUp) return;
    if (isAnsweringRef.current || isSubmittingRef.current) return;
    isAnsweringRef.current = true;

    setLoading(true);
    setError(null);
    try {
      // A retry after a lost response is safe: the server answers it with
      // 409 {current} (handled below) or the RESULT if it was the last question
      const response = await fetchWithRetry(
        `${API_BASE_URL}/api/quiz/submit-answer/${activeQuizId}`,
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({
            question_id: currentQuestion._id,
            selectedAnswer,
          }),
        },
        { onRetry: showRetryNotice },
      );

      const data = await readJson(response);

      // Out of sync (e.g. double-click / answered elsewhere) - jump to the server's current question
      if (response.status === 409 && data.current) {
        applyQuestion(data.current);
        setSelectedAnswer(null);
        showNotice(
          "That question was already answered - showing your current question.",
          "info",
          "Question already answered",
        );
        window.scrollTo(0, 0);
        return;
      }

      if (!response.ok) {
        throw new Error(data.message || "Failed to submit answer");
      }

      if (data.finished) {
        // All questions answered or time expired (also while timeUp is set -
        // the pending time-up submit is cancelled once quizSubmitted is true)
        showResult(data);
      } else {
        // Move to next question
        setCurrentQuestion(data.nextQuestion);
        setQuestionNumber(data.questionNumber);
        if (data.totalQuestions) setTotalQuestions(data.totalQuestions);
        syncTimer(data.timeRemaining);
        window.scrollTo(0, 0); // Scroll to top when moving to next question
      }

      setSelectedAnswer(null);
    } catch (err) {
      setError(err.message);
    } finally {
      clearRetryNotice();
      isAnsweringRef.current = false;
      setLoading(false);
    }
  };

  // Tab switching detection - Warning on 1st, Auto-submit on 2nd
  useEffect(() => {
    if (!quizStarted || quizSubmitted) return;

    let blurTimeoutId = null;
    let warningTimeoutId = null;

    const registerViolation = () => {
      tabSwitchCountRef.current += 1;

      if (tabSwitchCountRef.current === 1) {
        // First time - show warning
        setShowTabWarning(true);
        if (warningTimeoutId) clearTimeout(warningTimeoutId);
        warningTimeoutId = setTimeout(() => setShowTabWarning(false), 5000);
      } else {
        // Second time - auto submit immediately
        setShowTabWarning(false);
        submitQuizNow("tab-switch");
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        registerViolation();
      }
    };

    // Also detect window blur (screenshot tool or other app).
    // A blur that also hides the page is already counted by visibilitychange.
    const handleBlur = () => {
      if (blurTimeoutId) clearTimeout(blurTimeoutId);
      blurTimeoutId = setTimeout(() => {
        blurTimeoutId = null;
        if (!document.hidden) {
          registerViolation();
        }
      }, 200);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleBlur);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleBlur);
      if (blurTimeoutId) clearTimeout(blurTimeoutId);
      if (warningTimeoutId) clearTimeout(warningTimeoutId);
    };
  }, [quizStarted, quizSubmitted, submitQuizNow]);

  // Request fullscreen when quiz starts - makes it harder to switch apps
  useEffect(() => {
    if (!quizStarted || quizSubmitted) return;

    const requestFullscreen = () => {
      const elem = document.documentElement;
      if (elem.requestFullscreen) {
        elem.requestFullscreen().catch(() => {});
      } else if (elem.webkitRequestFullscreen) {
        elem.webkitRequestFullscreen().catch(() => {});
      } else if (elem.msRequestFullscreen) {
        elem.msRequestFullscreen().catch(() => {});
      }
    };

    // Request fullscreen after a short delay
    const timeoutId = setTimeout(requestFullscreen, 500);

    return () => {
      clearTimeout(timeoutId);
      // Exit fullscreen when quiz ends
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [quizStarted, quizSubmitted]);

  // Timer effect - one interval, computed from the absolute end time (no drift,
  // correct again as soon as a throttled background tab wakes up)
  useEffect(() => {
    if (!quizStarted || quizSubmitted) return;

    const tick = () => {
      if (endTimeRef.current === null) return;
      setTimeRemaining(
        Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000)),
      );
    };

    tick();
    const timerInterval = setInterval(tick, 500);

    return () => {
      clearInterval(timerInterval);
    };
  }, [quizStarted, quizSubmitted]);

  // Time's up - lock the question (timer 00:00, options and Next disabled)
  useEffect(() => {
    if (quizStarted && !quizSubmitted && timeRemaining === 0) {
      setTimeUp(true);
    }
  }, [quizStarted, quizSubmitted, timeRemaining]);

  // ...then auto-submit once, without a confirmation dialog, after a random
  // 0-2s delay so simultaneous time-ups are spread out. Safe because the server
  // decides expiry from the attempt's startTime and rejects late answers.
  // The cleanup cancels a pending submit (unmount, StrictMode re-run, result
  // already shown); timeUpSubmitFiredRef + isSubmittingRef make sure it fires
  // at most once and never races the Submit button / tab-switch submit.
  useEffect(() => {
    if (!timeUp || quizSubmitted || timeUpSubmitFiredRef.current) return;

    const delay = Math.floor(Math.random() * (TIME_UP_SUBMIT_JITTER_MS + 1));
    const timeoutId = setTimeout(() => {
      timeUpSubmitFiredRef.current = true;
      submitQuizNow("timeout");
    }, delay);

    return () => clearTimeout(timeoutId);
  }, [timeUp, quizSubmitted, submitQuizNow]);

  // Prevent text selection, right-click, keyboard shortcuts, and screenshots
  useEffect(() => {
    if (!quizStarted || quizSubmitted) return;

    const preventCopy = (e) => {
      e.preventDefault();
      return false;
    };

    const preventKeyDown = (e) => {
      // Prevent ALL Ctrl combinations except minimal essential ones
      if (e.ctrlKey) {
        e.preventDefault();
        return false;
      }
      // Prevent F1-F12 function keys
      if (e.key.startsWith("F") && e.key.length >= 2) {
        e.preventDefault();
        return false;
      }
      // BLOCK PRINT SCREEN AND ALL SCREENSHOT SHORTCUTS
      if (
        e.key === "PrintScreen" ||
        e.key === "PrtSc" ||
        e.key === "PrtScn" ||
        e.key === "Snapshot" ||
        (e.altKey && e.key === "PrintScreen") ||
        (e.ctrlKey && e.key === "PrintScreen") ||
        (e.winKey && e.key === "PrintScreen") ||
        (e.altKey && e.key === "Tab") ||
        (e.ctrlKey && e.altKey && e.key === "Delete")
      ) {
        e.preventDefault();
        // Silently block - no warning shown
        return false;
      }
      // Block Windows key
      if (e.key === "Meta" || e.key === "OS") {
        e.preventDefault();
        return false;
      }
    };

    // Block context menu
    const preventContextMenu = (e) => {
      e.preventDefault();
      return false;
    };

    // Block selection
    const preventSelection = (e) => {
      e.preventDefault();
      return false;
    };

    // Clear clipboard on focus loss
    const handleBlur = () => {
      // Silently clear clipboard when window loses focus
      if (navigator.clipboard) {
        navigator.clipboard.writeText("").catch(() => {});
      }
    };

    document.addEventListener("contextmenu", preventContextMenu);
    document.addEventListener("selectstart", preventSelection);
    document.addEventListener("copy", preventCopy);
    document.addEventListener("cut", preventCopy);
    document.addEventListener("paste", preventCopy);
    document.addEventListener("keydown", preventKeyDown);
    window.addEventListener("blur", handleBlur);

    // Add security classes to body
    document.body.classList.add(
      "quiz-no-select",
      "quiz-no-capture",
      "quiz-secure-mode",
    );

    return () => {
      document.removeEventListener("contextmenu", preventContextMenu);
      document.removeEventListener("selectstart", preventSelection);
      document.removeEventListener("copy", preventCopy);
      document.removeEventListener("cut", preventCopy);
      document.removeEventListener("paste", preventCopy);
      document.removeEventListener("keydown", preventKeyDown);
      window.removeEventListener("blur", handleBlur);
      document.body.classList.remove(
        "quiz-no-select",
        "quiz-no-capture",
        "quiz-secure-mode",
      );
    };
  }, [quizStarted, quizSubmitted]);

  // Focus mode: hide the site header / footer while the exam is running.
  // Removed again on the result screen, "Start a new attempt" and unmount.
  const examInProgress = quizStarted && !quizSubmitted;
  useEffect(() => {
    if (!examInProgress) return;
    document.body.classList.add(FOCUS_MODE_CLASS);
    return () => document.body.classList.remove(FOCUS_MODE_CLASS);
  }, [examInProgress]);

  // A new question starts at the top of the scrolling question area
  useEffect(() => {
    if (quizBodyRef.current) quizBodyRef.current.scrollTop = 0;
  }, [currentQuestion]);

  // Handle option selection
  const handleOptionSelect = (option) => {
    if (loading || timeUp) return;
    setSelectedAnswer(option);
  };

  // The one modal on screen (highest priority first). Modals never block
  // anything: the timer, auto-submit and anti-cheat checks keep running.
  const renderModal = () => {
    // Anti-cheat warning (its timing / counting lives in the effect above)
    if (showTabWarning) {
      return (
        <MessageModal
          key="tab-warning"
          variant="warning"
          title="Warning: Tab Switching Detected!"
          primaryLabel="I Understand"
          onClose={() => setShowTabWarning(false)}
        >
          <p>
            This is your <strong>first warning</strong>.
          </p>
          <p>
            If you switch tabs again, your quiz will be{" "}
            <strong>automatically submitted</strong>.
          </p>
          <p className="tab-warning-note">
            Please stay on this page until you complete the quiz.
          </p>
        </MessageModal>
      );
    }

    // Time's up replaces any other modal; the auto-submit runs regardless
    if (timeUp && !quizSubmitted && !timeUpModalDismissed) {
      return (
        <MessageModal
          key="time-up"
          variant={error ? "error" : "warning"}
          title="Time's up — submitting…"
          onClose={() => {
            setTimeUpModalDismissed(true);
            setError(null);
          }}
        >
          <p>Your answers are being submitted automatically.</p>
          {error && (
            <>
              <p>{error}</p>
              <p>
                Press <strong>Submit Quiz</strong> to try again.
              </p>
            </>
          )}
        </MessageModal>
      );
    }

    if (error) {
      return (
        <MessageModal
          key="error"
          variant="error"
          title={
            error === LIMIT_REACHED_MESSAGE
              ? "No attempts left"
              : "Something went wrong"
          }
          onClose={() => setError(null)}
        >
          <p>{error}</p>
        </MessageModal>
      );
    }

    if (confirmSubmitOpen && quizStarted && !quizSubmitted && !timeUp) {
      const answered = Math.max(0, (Number(questionNumber) || 1) - 1);
      const unanswered = Math.max(0, (Number(totalQuestions) || 0) - answered);
      return (
        <MessageModal
          key="confirm-submit"
          variant="warning"
          title="Submit quiz?"
          primaryLabel="Submit Quiz"
          onPrimary={confirmSubmitHandler}
          primaryDisabled={loading}
          secondaryLabel="Cancel"
          onClose={() => setConfirmSubmitOpen(false)}
        >
          <p>
            You have answered{" "}
            <strong>
              {answered} of {totalQuestions}
            </strong>{" "}
            questions.
          </p>
          {unanswered > 0 && (
            <p>
              {unanswered} question{unanswered === 1 ? "" : "s"} will be counted
              as unanswered.
            </p>
          )}
          {selectedAnswer && (
            <p>
              The option you selected on this question is not saved yet — press{" "}
              <strong>Cancel</strong>, then{" "}
              <strong>
                {questionNumber === totalQuestions ? "Finish Quiz" : "Next"}
              </strong>{" "}
              to save it.
            </p>
          )}
          <p>Are you sure you want to submit the quiz?</p>
        </MessageModal>
      );
    }

    if (infoMessage) {
      return (
        <MessageModal
          key="info"
          variant={infoMessage.variant}
          title={infoMessage.title || "Notice"}
          onClose={() => setInfoMessage(null)}
        >
          <p>{infoMessage.message}</p>
        </MessageModal>
      );
    }

    return null;
  };

  const modal = renderModal();

  // Small inline status line ("Connection is slow — retrying…")
  const retryStatus = notice && (
    <div className="quiz-notice quiz-retry-notice" role="status">
      {notice}
    </div>
  );

  // Render resume loading state (refresh with a stored registration)
  if (isResuming) {
    return (
      <div className="quiz-container">
        <div className="quiz-start-screen quiz-resume-screen" aria-busy="true">
          <div className="quiz-spinner" aria-hidden="true" />
          <h1>Resuming your quiz...</h1>
          <p className="registration-subtitle">Please wait a moment</p>
          {retryStatus}
        </div>
        {modal}
      </div>
    );
  }

  // Render registration form
  if (!isRegistered) {
    return (
      <div className="quiz-container">
        <div className="quiz-registration-screen">
          <h1>Quiz Registration</h1>
          <p className="registration-subtitle">
            Fill in your details to start the quiz
          </p>

          {retryStatus}

          <form onSubmit={registerHandler} className="registration-form">
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="name">Full Name *</label>
                <input
                  type="text"
                  id="name"
                  name="name"
                  autoComplete="name"
                  value={registrationData.name}
                  onChange={handleRegistrationChange}
                  placeholder="Enter your full name"
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="email">Email Address *</label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  autoComplete="email"
                  value={registrationData.email}
                  onChange={handleRegistrationChange}
                  placeholder="Enter your email"
                  required
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="phone">Phone Number *</label>
                <input
                  type="tel"
                  id="phone"
                  name="phone"
                  autoComplete="tel-national"
                  inputMode="numeric"
                  value={registrationData.phone}
                  onChange={handleRegistrationChange}
                  placeholder="Enter your phone number"
                  pattern="[0-9]{10}"
                  title="Please enter a valid 10-digit phone number"
                  aria-describedby="phone-hint"
                  required
                />
                <small id="phone-hint" className="form-field-hint">
                  Returning? Use the same mobile number as before to keep your
                  attempt history.
                </small>
              </div>

              <div className="form-group">
                <label htmlFor="class">Class/Year *</label>
                <input
                  type="text"
                  id="class"
                  name="class"
                  value={registrationData.class}
                  onChange={handleRegistrationChange}
                  placeholder="e.g., TY BSc, SY BCom, etc."
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="college">College Name *</label>
              <input
                type="text"
                id="college"
                name="college"
                value={registrationData.college}
                onChange={handleRegistrationChange}
                placeholder="Enter your college name"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="location">Location/City *</label>
              <input
                type="text"
                id="location"
                name="location"
                autoComplete="address-level2"
                value={registrationData.location}
                onChange={handleRegistrationChange}
                placeholder="Enter your city/location"
                required
              />
            </div>

            <div className="registration-info">
              <p>
                ⏱️ <strong>Quiz Duration:</strong> 10 minutes
              </p>
              <p>
                📝 <strong>Total Questions:</strong> 10
              </p>
              <p>
                ✅ <strong>Format:</strong> One question at a time
              </p>
            </div>

            <button
              type="submit"
              className="start-btn"
              disabled={registrationLoading}
            >
              {registrationLoading
                ? "Registering..."
                : "Register & Start Quiz →"}
            </button>
          </form>
        </div>
        {modal}
      </div>
    );
  }

  // Render start screen
  if (!quizStarted) {
    return (
      <div className="quiz-container">
        <div className="quiz-start-screen">
          <h1>Quiz Instructions</h1>
          <div className="instructions">
            <p>
              ⏱️ <strong>Duration:</strong> 10 minutes
            </p>
            <p>
              📝 <strong>Questions:</strong> {totalQuestions || 10} questions
            </p>
            <p>
              ✅ <strong>Format:</strong> One question at a time
            </p>
            <p>
              🚫 <strong>Rules:</strong>
            </p>
            <ul>
              <li>You cannot go back to previous questions</li>
              <li>Text selection and copying is disabled</li>
              <li>Quiz will auto-submit after 10 minutes</li>
            </ul>
          </div>
          {retryStatus}
          <button
            type="button"
            className="start-btn"
            onClick={startQuizHandler}
            disabled={loading}
          >
            {loading ? "Starting..." : "Start Quiz"}
          </button>
        </div>
        {modal}
      </div>
    );
  }

  // Render result screen
  if (quizSubmitted && result) {
    const resultAttempt = Number(result.attemptNumber) || attemptNumber;
    return (
      <div className="quiz-container">
        <div className="quiz-result-screen">
          <h1>Quiz Submitted!</h1>
          {resultAttempt > 1 && (
            <div className="result-attempt-label">Attempt {resultAttempt}</div>
          )}

          <div className={`score-card ${getScoreStyle(result.scoreLevel)}`}>
            <div className="score-circle">
              <span className="score">{result.score}</span>
              <span className="total">/ {result.totalQuestions}</span>
            </div>
            <div className="score-percentage">{result.percentage}%</div>
          </div>

          <div className="score-message-box">
            <p className="result-message">{result.scoreMessage}</p>
          </div>

          <div className="stats-grid">
            <div className="stat-item correct">
              <span className="stat-value">{result.correctCount}</span>
              <span className="stat-label">Correct</span>
            </div>
            <div className="stat-item wrong">
              <span className="stat-value">{result.wrongCount}</span>
              <span className="stat-label">Wrong</span>
            </div>
            <div className="stat-item unanswered">
              <span className="stat-value">{result.unansweredCount}</span>
              <span className="stat-label">Unanswered</span>
            </div>
            <div className="stat-item attempted">
              <span className="stat-value">{result.attemptedCount}</span>
              <span className="stat-label">Attempted</span>
            </div>
          </div>

          {result.isTimeExpired && (
            <div className="time-expired-notice">
              ⏰ Time's up! Quiz was auto-submitted.
            </div>
          )}

          <div className="submitted-at">
            Submitted at: {new Date(result.submittedAt).toLocaleString()}
          </div>

          <button
            type="button"
            className="new-attempt-btn"
            onClick={startNewAttemptHandler}
          >
            Start a new attempt
          </button>
        </div>
        {modal}
      </div>
    );
  }

  // Render quiz question
  const optionGroupName = `quiz-option-${currentQuestion?._id || questionNumber}`;
  return (
    <div className="quiz-container quiz-exam-screen">
      {/* Dynamic Watermark Overlay - Generic security watermark */}
      {quizStarted && !quizSubmitted && (
        <div className="quiz-watermark-overlay">
          {Array.from({ length: 20 }).map((_, i) => (
            <div key={i} className="watermark-text">
              SECURE QUIZ - {new Date().toLocaleDateString()}
            </div>
          ))}
        </div>
      )}

      <div className="quiz-header">
        <div className="quiz-info">
          <span
            className={`question-counter${
              attemptNumber > 1 ? " question-counter-with-attempt" : ""
            }`}
          >
            {attemptNumber > 1 && (
              <span className="attempt-label">
                Attempt {attemptNumber}
                <span className="attempt-sep"> · </span>
              </span>
            )}
            <span className="question-label">
              Question {questionNumber} of {totalQuestions}
            </span>
          </span>
        </div>
        <div
          className={`timer ${timeUp || timeRemaining < 60 ? "timer-warning" : ""}`}
          role="timer"
          aria-label="Time remaining"
        >
          <span className="timer-icon" aria-hidden="true">
            ⏱️
          </span>
          <span className="timer-value">
            {formatTime(timeUp ? 0 : timeRemaining)}
          </span>
        </div>
        <button
          type="button"
          className="submit-quiz-btn"
          onClick={submitQuizHandler}
          disabled={loading}
        >
          Submit Quiz
        </button>
      </div>

      <div className="quiz-body" ref={quizBodyRef}>
        <div className="quiz-body-inner">
          {timeUp && timeUpModalDismissed && (
            <div className="quiz-notice quiz-timeup-notice" role="status">
              Time's up — submitting…
            </div>
          )}
          {retryStatus}

          <div className="question-card">
            <h2 className="question-text" id="quiz-question-text">
              {currentQuestion?.statement}
            </h2>

            <div
              className="options-list"
              role="radiogroup"
              aria-labelledby="quiz-question-text"
            >
              {currentQuestion?.options.map((option, index) => {
                // Get the option value for comparison (handle both string and object options)
                const optionValue =
                  typeof option === "object"
                    ? option.option || option.text || option._id
                    : option;
                const isSelected =
                  selectedAnswer === optionValue ||
                  (typeof selectedAnswer === "object" &&
                    selectedAnswer !== null &&
                    (selectedAnswer.option ||
                      selectedAnswer.text ||
                      selectedAnswer._id) === optionValue);

                return (
                  <label
                    key={index}
                    className={`option-item ${isSelected ? "selected" : ""}${
                      timeUp ? " option-disabled" : ""
                    }`}
                  >
                    <input
                      type="radio"
                      className="option-input"
                      name={optionGroupName}
                      value={index}
                      checked={!!isSelected}
                      onChange={() => handleOptionSelect(optionValue)}
                      disabled={timeUp}
                    />
                    <span className="option-marker" aria-hidden="true" />
                    <span className="option-text">
                      {typeof option === "object"
                        ? option.text || option.option
                        : option}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="quiz-footer">
        <button
          type="button"
          className="next-btn"
          onClick={submitAnswerHandler}
          disabled={!selectedAnswer || loading || timeUp}
        >
          {loading
            ? "Submitting..."
            : questionNumber === totalQuestions
              ? "Finish Quiz"
              : "Next Question →"}
        </button>
      </div>
      {modal}
    </div>
  );
};

export default QuizPage;
