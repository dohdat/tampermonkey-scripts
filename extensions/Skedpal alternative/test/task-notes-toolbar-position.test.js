import assert from "assert";
import { describe, it } from "mocha";
import {
  resolveTaskNotesInlineToolbarPosition,
  resolveTaskNotesSelectionAnchorRect,
  resolveTaskNotesToolbarPosition
} from "../src/ui/tasks/task-notes-toolbar-position.js";

describe("task notes toolbar position", () => {
  const inlineBounds = { left: 100, top: 200, right: 660, bottom: 520 };
  const inlineToolbar = { width: 150, height: 38 };

  it("opens the inline toolbar below and to the right of the selected text", () => {
    const selection = { left: 180, top: 285, right: 272, bottom: 305 };
    assert.deepStrictEqual(resolveTaskNotesInlineToolbarPosition(inlineBounds, selection, inlineToolbar), { left: 282, top: 321 });
  });

  it("opens the inline toolbar on the left when the selection is near the right edge", () => {
    const selection = { left: 505, top: 285, right: 620, bottom: 305 };
    assert.deepStrictEqual(resolveTaskNotesInlineToolbarPosition(inlineBounds, selection, inlineToolbar), { left: 345, top: 321 });
  });

  it("keeps the toolbar inside the bottom edge when the full gap will not fit", () => {
    const selection = { left: 180, top: 463, right: 272, bottom: 483 };
    assert.deepStrictEqual(resolveTaskNotesInlineToolbarPosition(inlineBounds, selection, inlineToolbar), { left: 282, top: 474 });
  });

  it("keeps the toolbar clear of a wide selection above or below it", () => {
    const selection = { left: 115, top: 352, right: 645, bottom: 408 };
    assert.deepStrictEqual(resolveTaskNotesInlineToolbarPosition(inlineBounds, selection, inlineToolbar), { left: 115, top: 424 });
    const nearBottom = { ...selection, top: 439, bottom: 495 };
    assert.deepStrictEqual(resolveTaskNotesInlineToolbarPosition(inlineBounds, nearBottom, inlineToolbar), { left: 115, top: 391 });
  });

  it("uses the selection range bounding rect when available", () => {
    const rect = resolveTaskNotesSelectionAnchorRect({
      rangeCount: 1,
      isCollapsed: false,
      getRangeAt() {
        return {
          getBoundingClientRect() {
            return {
              left: 120,
              top: 220,
              right: 180,
              bottom: 240,
              width: 60,
              height: 20
            };
          }
        };
      }
    });

    assert.deepStrictEqual(rect, {
      left: 120,
      top: 220,
      right: 180,
      bottom: 240,
      width: 60,
      height: 20
    });
  });

  it("merges selection client rects when the bounding rect is empty", () => {
    const rect = resolveTaskNotesSelectionAnchorRect({
      rangeCount: 1,
      isCollapsed: false,
      getRangeAt() {
        return {
          getBoundingClientRect() {
            return {
              left: 0,
              top: 0,
              right: 0,
              bottom: 0,
              width: 0,
              height: 0
            };
          },
          getClientRects() {
            return [
              { left: 120, top: 220, right: 160, bottom: 240, width: 40, height: 20 },
              { left: 160, top: 222, right: 198, bottom: 242, width: 38, height: 20 }
            ];
          }
        };
      }
    });

    assert.deepStrictEqual(rect, {
      left: 120,
      top: 220,
      right: 198,
      bottom: 242,
      width: 78,
      height: 22
    });
  });

  it("positions the toolbar above the selection when there is room", () => {
    const position = resolveTaskNotesToolbarPosition({
      containerRect: {
        left: 100,
        top: 200,
        right: 500,
        bottom: 420,
        width: 400,
        height: 220
      },
      selectionRect: {
        left: 180,
        top: 260,
        right: 260,
        bottom: 282,
        width: 80,
        height: 22
      },
      toolbarRect: {
        left: 0,
        top: 0,
        right: 280,
        bottom: 40,
        width: 280,
        height: 40
      }
    });

    assert.deepStrictEqual(position, {
      left: 8,
      top: 10
    });
  });

  it("snaps the toolbar fully above the editor when the selection is near the top edge", () => {
    const position = resolveTaskNotesToolbarPosition({
      containerRect: {
        left: 100,
        top: 200,
        right: 500,
        bottom: 420,
        width: 400,
        height: 220
      },
      selectionRect: {
        left: 108,
        top: 206,
        right: 148,
        bottom: 226,
        width: 40,
        height: 20
      },
      toolbarRect: {
        left: 0,
        top: 0,
        right: 280,
        bottom: 40,
        width: 280,
        height: 40
      }
    });

    assert.deepStrictEqual(position, {
      left: 8,
      top: -50
    });
  });
});
