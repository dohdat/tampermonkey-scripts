import assert from "assert";
import { describe, it } from "mocha";
import {
  resolveTaskNotesSelectionAnchorRect,
  resolveTaskNotesToolbarPosition
} from "../src/ui/tasks/task-notes-toolbar-position.js";

describe("task notes toolbar position", () => {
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
