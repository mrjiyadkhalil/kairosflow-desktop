function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Restore the saved session intention. An explicitly stored empty string
 * (subject/chapter) or null (taskId) is respected instead of falling back to
 * the previous session's fields in persistedTimerState.
 */
export function resolveInitialSessionIntention(stored, persistedTimerState = null) {
  const saved = isRecord(stored) ? stored : null;
  const hasSavedField = (key) => saved !== null && Object.prototype.hasOwnProperty.call(saved, key);
  const timer = isRecord(persistedTimerState)
    && (persistedTimerState.timerStatus === "running" || persistedTimerState.timerStatus === "paused")
    ? persistedTimerState
    : null;

  return {
    subject: typeof saved?.subject === "string"
      ? saved.subject
      : (typeof timer?.subject === "string" ? timer.subject : ""),
    chapter: typeof saved?.chapter === "string"
      ? saved.chapter
      : (typeof timer?.chapter === "string" ? timer.chapter : ""),
    taskId: typeof saved?.taskId === "string"
      ? (saved.taskId.trim() || null)
      : (hasSavedField("taskId")
          ? null
          : (typeof timer?.intentionTaskId === "string" && timer.intentionTaskId.trim()
              ? timer.intentionTaskId.trim()
              : null)),
    allowTabLeave: saved?.allowTabLeave === true,
  };
}

/**
 * Resolve the intention fields and linked incomplete task when starting a
 * focus session. An empty subject stays null instead of being refilled from
 * the linked task's title.
 */
export function resolveStartSessionIntention(intention, tasks = [], activeTaskId = null) {
  const source = isRecord(intention) ? intention : {};
  const taskList = Array.isArray(tasks) ? tasks : [];
  const findOpenTask = (id) => (
    typeof id === "string" && id.trim()
      ? taskList.find((task) => task && task.id === id && !task.completed) || null
      : null
  );
  const intentionTask = findOpenTask(source.taskId) || findOpenTask(activeTaskId);
  const subject = typeof source.subject === "string" ? source.subject.trim() : "";
  const chapter = typeof source.chapter === "string" ? source.chapter.trim() : "";

  return {
    intentionTask,
    subject: subject || null,
    chapter: chapter || null,
    allowTabLeave: source.allowTabLeave === true,
  };
}
