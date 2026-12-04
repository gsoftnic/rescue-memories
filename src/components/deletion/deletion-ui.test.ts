import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseDeletedKind } from "@/app/deletion/state";
import { MemoryCard } from "../provenance/MemoryCard";
import { ConfirmDialog } from "./ConfirmDialog";
import { DeleteControl } from "./DeleteControl";
import { IncompleteDeletionNotice } from "./IncompleteDeletionNotice";

const render = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe("IncompleteDeletionNotice", () => {
  it("renders nothing when there are no failures", () => {
    expect(render(createElement(IncompleteDeletionNotice, { failures: [] }))).toBe("");
  });

  it("says deletion is still in progress while retries remain", () => {
    const html = render(createElement(IncompleteDeletionNotice, { failures: [{ attempts: 2 }] }));
    expect(html).toContain('data-deletion-notice="retrying"');
    expect(html).toContain("still in progress");
  });

  it("says deletion is incomplete after the 5th failed retry", () => {
    const html = render(createElement(IncompleteDeletionNotice, { failures: [{ attempts: 5 }, { attempts: 1 }] }));
    expect(html).toContain('data-deletion-notice="incomplete"');
    expect(html).toContain("Deletion incomplete");
  });
});

describe("MemoryCard source removed", () => {
  it("shows the removed-source placeholder and keeps the provenance label", () => {
    const html = render(
      createElement(MemoryCard, { text: "She sang while cooking.", provenance: "FAMILY_CONFIRMED", sourceRemoved: true }),
    );
    expect(html).toContain("data-source-removed");
    expect(html).toContain("source photograph was removed");
    expect(html).toContain("She sang while cooking.");
    expect(html).not.toContain("View source photograph");
  });

  it("shows no placeholder for a memory with no source concern", () => {
    const html = render(createElement(MemoryCard, { text: "A story.", provenance: "FAMILY_PROVIDED" }));
    expect(html).not.toContain("data-source-removed");
  });
});

describe("ConfirmDialog", () => {
  it("is a modal dialog named by its title", () => {
    const html = render(
      // TypeScript requires `children` in props for this component's typing; the lint rule forbids it.
      // eslint-disable-next-line react/no-children-prop
      createElement(
        ConfirmDialog,
        { title: "Delete this Altar?", returnFocusRef: { current: null }, onCancel: () => {}, children: "body" },
      ),
    );
    const labelledBy = /aria-labelledby="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(labelledBy).toBeTruthy();
    expect(html).toContain(`<h2 id="${labelledBy}"`);
    expect(html).toContain("Delete this Altar?");
  });
});

describe("DeleteControl", () => {
  it("renders only the trigger until it is activated, so nothing is deleted by default", () => {
    const html = render(
      createElement(DeleteControl, {
        triggerLabel: "Delete Memorial",
        title: "Delete?",
        description: "x",
        confirmLabel: "Delete",
        action: async () => ({ status: "idle" as const }),
      }),
    );
    expect(html).toContain("Delete Memorial");
    expect(html).not.toContain('role="dialog"');
  });
});

describe("parseDeletedKind", () => {
  it("accepts known kinds and rejects anything else", () => {
    expect(parseDeletedKind("altar")).toBe("altar");
    expect(parseDeletedKind("<script>")).toBeNull();
    expect(parseDeletedKind(undefined)).toBeNull();
  });
});
