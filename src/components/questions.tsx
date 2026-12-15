"use client";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Question } from "@/lib/game";
function Card({
  q,
  index,
  onChange,
  onDelete,
  disabled,
}: {
  q: Question;
  index: number;
  onChange: (q: Question) => void;
  onDelete: () => void;
  disabled: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({ id: q.id, disabled });
  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="question-card"
    >
      <div className="section-line">
        <span>
          <button
            type="button"
            className="drag tool"
            aria-label={`Move question ${index + 1}`}
            {...attributes}
            {...listeners}
            disabled={disabled}
          >
            ⠿
          </button>
          <span className="eyebrow">
            QUESTION {String(index + 1).padStart(2, "0")}
          </span>
        </span>
        <button
          type="button"
          className="tool"
          aria-label={`Remove question ${index + 1}`}
          disabled={disabled}
          onClick={onDelete}
        >
          ×
        </button>
      </div>
      <textarea
        aria-label={`Question ${index + 1}`}
        value={q.content}
        disabled={disabled}
        maxLength={2000}
        placeholder="What would you like to explore together?"
        onChange={(e) => onChange({ ...q, content: e.target.value })}
      />
      <input
        aria-label={`Question ${index + 1} category`}
        className="tag-input"
        value={q.type ?? ""}
        disabled={disabled}
        maxLength={80}
        placeholder="+ Add a category (optional)"
        onChange={(e) => onChange({ ...q, type: e.target.value })}
      />
    </article>
  );
}
export function Questions({
  questions,
  setQuestions,
  disabled = false,
}: {
  questions: Question[];
  setQuestions: (q: Question[]) => void;
  disabled?: boolean;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  function reorder(e: DragEndEvent) {
    if (e.over && e.active.id !== e.over.id)
      setQuestions(
        arrayMove(
          questions,
          questions.findIndex((q) => q.id === e.active.id),
          questions.findIndex((q) => q.id === e.over!.id),
        ).map((q, i) => ({ ...q, order: i })),
      );
  }
  return (
    <>
      <DndContext
        id="questions-dnd"
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={reorder}
      >
        <SortableContext
          items={questions.map((q) => q.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="question-list">
            {questions.map((q, i) => (
              <Card
                key={q.id}
                q={q}
                index={i}
                disabled={disabled}
                onChange={(value) =>
                  setQuestions(
                    questions.map((x) => (x.id === q.id ? value : x)),
                  )
                }
                onDelete={() =>
                  setQuestions(
                    questions
                      .filter((x) => x.id !== q.id)
                      .map((x, j) => ({ ...x, order: j })),
                  )
                }
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
      <button
        type="button"
        className="add-question"
        disabled={disabled || questions.length >= 150}
        onClick={() =>
          setQuestions([
            ...questions,
            { id: crypto.randomUUID(), order: questions.length, content: "" },
          ])
        }
      >
        + Add a question
      </button>
    </>
  );
}
