"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAnnounce } from "@/components/LiveRegion";
import { MemoryCard } from "@/components/provenance/MemoryCard";
import { ProvenanceBadge } from "@/components/provenance/ProvenanceBadge";
import {
  getProcessingStateExplanation,
  getProcessingStateLabel,
} from "@/components/processing/processing-state";
import type { PhotographStatus } from "@/server/ai-processing/status";
import {
  addFamilyMemoryAction,
  answerQuestionAction,
  confirmEditedAction,
  confirmFamilyMemoryAction,
  confirmSuggestionAction,
  editSuggestionAction,
  rejectSuggestionAction,
  restoreSuggestionAction,
  skipQuestionAction,
} from "./actions";
import type { ReviewMemory, ReviewQuestion, ReviewSuggestion } from "./data";
import {
  SUCCESS_VISIBLE_MS,
  toClientFailure,
  withTimeout,
  type ReviewResult,
} from "./review-model";

interface Runner {
  busy: string | null;
  notice: string;
  /** Runs one server action with a 10 s limit. Local state changes only from the returned result. */
  run: (key: string, call: () => Promise<ReviewResult>) => Promise<ReviewResult>;
}

function useReviewRunner(): Runner {
  const announce = useAnnounce();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const run = useCallback<Runner["run"]>(
    async (key, call) => {
      setBusy(key);
      let result: ReviewResult;
      try {
        result = await withTimeout(call());
      } catch (e) {
        result = toClientFailure(e);
      }
      setBusy(null);
      if (result.ok) {
        setNotice(result.message);
        announce(result.message, "polite");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setNotice(""), SUCCESS_VISIBLE_MS);
      } else {
        announce(result.message, "assertive");
      }
      return result;
    },
    [announce],
  );

  return { busy, notice, run };
}

/** Per-item error text, shown beside the control the person used. */
function useItemAction(runner: Runner, key: string) {
  const [error, setError] = useState("");
  const go = async (call: () => Promise<ReviewResult>) => {
    setError("");
    const result = await runner.run(key, call);
    if (!result.ok) setError(result.message);
    return result;
  };
  return { error, go, pending: runner.busy === key, disabled: runner.busy !== null };
}

function ItemError({ id, message }: { id: string; message: string }) {
  return message ? (
    <p id={id} className="mt-3 rounded border border-marigold-orange px-3 py-2 text-sm text-warm-ivory">
      {message}
    </p>
  ) : null;
}

const textareaClass = "field mt-2 min-h-32";

function SuggestionItem({ suggestion, runner }: { suggestion: ReviewSuggestion; runner: Runner }) {
  const { error, go, pending, disabled } = useItemAction(runner, `s:${suggestion.id}`);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(suggestion.text);
  const errorId = `err-s-${suggestion.id}`;

  async function save() {
    const result = await go(() => editSuggestionAction(suggestion.id, draft));
    if (result.ok) setEditing(false);
  }

  if (suggestion.rejected) {
    return (
      <li>
        <MemoryCard text={suggestion.text} provenance="AI_GENERATED" />
        <p className="mt-2 text-sm text-muted-silver">Rejected. This suggestion is not part of the memorial.</p>
        <div className="mt-3">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={disabled}
            onClick={() => go(() => restoreSuggestionAction(suggestion.id))}
          >
            {pending ? "Restoring…" : "Restore suggestion"}
          </button>
        </div>
        <ItemError id={errorId} message={error} />
      </li>
    );
  }

  return (
    <li>
      <MemoryCard text={suggestion.text} provenance="AI_GENERATED" />
      {editing ? (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label htmlFor={`edit-${suggestion.id}`} className="block font-semibold">
            Your edit
          </label>
          <textarea
            id={`edit-${suggestion.id}`}
            className={textareaClass}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-describedby={error ? errorId : undefined}
            aria-invalid={error ? true : undefined}
          />
          <p className="mt-1 text-sm text-muted-silver">1 to 5000 characters. The original AI text is kept.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="submit" className="btn btn-primary" disabled={disabled}>
              {pending ? "Saving…" : "Save edit"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={disabled}
              onClick={() => {
                setEditing(false);
                setDraft(suggestion.text);
              }}
            >
              Cancel edit
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn btn-primary"
            disabled={disabled}
            onClick={() => go(() => confirmSuggestionAction(suggestion.id))}
          >
            {pending ? "Working…" : "Confirm memory"}
          </button>
          <button type="button" className="btn btn-secondary" disabled={disabled} onClick={() => setEditing(true)}>
            Edit
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={disabled}
            onClick={() => go(() => rejectSuggestionAction(suggestion.id))}
          >
            Reject
          </button>
        </div>
      )}
      <ItemError id={errorId} message={error} />
    </li>
  );
}

function MemoryItem({ memory, runner }: { memory: ReviewMemory; runner: Runner }) {
  const { error, go, pending, disabled } = useItemAction(runner, `m:${memory.id}`);
  const errorId = `err-m-${memory.id}`;
  const confirm = memory.provenance === "FAMILY_EDITED" ? confirmEditedAction : confirmFamilyMemoryAction;
  return (
    <li>
      <MemoryCard text={memory.text} provenance={memory.provenance} originalAiText={memory.originalAiText} />
      {memory.confirmed ? null : (
        <>
          <p className="mt-2 text-sm text-muted-silver">Awaiting your confirmation.</p>
          <div className="mt-3">
            <button
              type="button"
              className="btn btn-primary"
              disabled={disabled}
              onClick={() => go(() => confirm(memory.id))}
            >
              {pending ? "Working…" : "Confirm memory"}
            </button>
          </div>
        </>
      )}
      <ItemError id={errorId} message={error} />
    </li>
  );
}

function QuestionItem({ question, runner }: { question: ReviewQuestion; runner: Runner }) {
  const { error, go, pending, disabled } = useItemAction(runner, `q:${question.id}`);
  const [answer, setAnswer] = useState("");
  const id = `answer-${question.id}`;
  const errorId = `err-q-${question.id}`;

  async function save() {
    const result = await go(() => answerQuestionAction(question.id, answer));
    if (result.ok) setAnswer("");
  }

  return (
    <li className="rounded-lg border border-indigo-gray bg-muted-blue p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label htmlFor={id} className="block font-serif text-lg">
          {question.text}
        </label>
        {question.skipped ? <p className="mt-1 text-sm text-muted-silver">Skipped for now. You can answer any time.</p> : null}
        <textarea
          id={id}
          className={textareaClass}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          aria-describedby={error ? errorId : undefined}
          aria-invalid={error ? true : undefined}
        />
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="submit" className="btn btn-primary" disabled={disabled}>
            {pending ? "Saving…" : "Save answer"}
          </button>
          {question.skipped ? null : (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={disabled}
              onClick={() => go(() => skipQuestionAction(question.id))}
            >
              Skip question
            </button>
          )}
        </div>
      </form>
      <ItemError id={errorId} message={error} />
    </li>
  );
}

function AddStoryForm({
  memorialId,
  photographId,
  runner,
}: {
  memorialId: string;
  photographId: string;
  runner: Runner;
}) {
  const { error, go, pending, disabled } = useItemAction(runner, "add-story");
  const [text, setText] = useState("");

  async function save() {
    const result = await go(() => addFamilyMemoryAction(memorialId, photographId, text));
    if (result.ok) setText("");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label htmlFor="add-story" className="block font-semibold">
        Add my own story
      </label>
      <textarea
        id="add-story"
        className={textareaClass}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-describedby={error ? "err-add-story" : undefined}
        aria-invalid={error ? true : undefined}
      />
      <p className="mt-1 text-sm text-muted-silver">
        A name, a date, a place, or a story, 1 to 5000 characters. It stays marked as family-provided until you confirm it.
      </p>
      <div className="mt-3">
        <button type="submit" className="btn btn-primary" disabled={disabled}>
          {pending ? "Saving…" : "Save story"}
        </button>
      </div>
      <ItemError id="err-add-story" message={error} />
    </form>
  );
}

export interface ReviewPanelProps {
  memorialId: string;
  photographId: string;
  status: PhotographStatus;
  suggestions: ReviewSuggestion[];
  memories: ReviewMemory[];
  questions: ReviewQuestion[];
}

export function ReviewPanel({ memorialId, photographId, status, suggestions, memories, questions }: ReviewPanelProps) {
  const runner = useReviewRunner();
  const label = getProcessingStateLabel(status);
  const pending = suggestions.filter((s) => !s.rejected);
  const rejected = suggestions.filter((s) => s.rejected);
  const confirmedMemories = memories.filter((m) => m.confirmed);
  const waitingMemories = memories.filter((m) => !m.confirmed);

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <p>
          <span
            data-processing-label={label}
            className="inline-flex items-center rounded-full border border-indigo-gray px-3 py-0.5 font-semibold text-muted-silver"
          >
            {label}
          </span>
        </p>
        <p className="text-sm text-muted-silver">{getProcessingStateExplanation(label)}</p>
        {runner.notice ? (
          <p role="status" className="rounded border border-candle-gold px-3 py-2 text-warm-ivory">{runner.notice}</p>
        ) : null}
      </div>

      {status.description ? (
        <section aria-labelledby="description-heading" className="space-y-2">
          <h2 id="description-heading" className="text-xl">
            What we see in this photograph
          </h2>
          <ProvenanceBadge provenance="AI_GENERATED" />
          <p>{status.description}</p>
        </section>
      ) : null}

      <section aria-labelledby="suggestions-heading" className="space-y-4">
        <h2 id="suggestions-heading" className="text-xl">
          Suggested memories
        </h2>
        {pending.length === 0 ? (
          <p className="text-muted-silver">No suggestions are waiting. Add a story of your own below.</p>
        ) : (
          <ul className="space-y-6">
            {pending.map((s) => (
              <SuggestionItem key={s.id} suggestion={s} runner={runner} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="questions-heading" className="space-y-4">
        <h2 id="questions-heading" className="text-xl">
          Questions to help you remember
        </h2>
        {questions.length === 0 ? (
          <p className="text-muted-silver">There are no open questions for this photograph.</p>
        ) : (
          <ul className="space-y-4">
            {questions.map((q) => (
              <QuestionItem key={q.id} question={q} runner={runner} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="story-heading" className="space-y-4">
        <details open={pending.length === 0}>
          <summary className="quiet-summary">
            <h2 id="story-heading" className="text-xl">
              Add a story in your own words
            </h2>
          </summary>
          <div className="mt-4">
            <AddStoryForm memorialId={memorialId} photographId={photographId} runner={runner} />
          </div>
        </details>
      </section>

      {waitingMemories.length + confirmedMemories.length > 0 ? (
        <section aria-labelledby="memories-heading" className="space-y-4">
          <h2 id="memories-heading" className="text-xl">
            Memories from this photograph
          </h2>
          <ul className="space-y-6">
            {[...confirmedMemories, ...waitingMemories].map((m) => (
              <MemoryItem key={m.id} memory={m} runner={runner} />
            ))}
          </ul>
        </section>
      ) : null}

      {rejected.length > 0 ? (
        <section aria-labelledby="rejected-heading" className="space-y-4">
          <details>
            <summary className="quiet-summary">
              <h2 id="rejected-heading" className="text-xl">
                Rejected suggestions ({rejected.length})
              </h2>
            </summary>
            <ul className="mt-4 space-y-6">
              {rejected.map((s) => (
                <SuggestionItem key={s.id} suggestion={s} runner={runner} />
              ))}
            </ul>
          </details>
        </section>
      ) : null}
    </div>
  );
}
