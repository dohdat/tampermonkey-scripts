import assert from "assert";
import { beforeEach, describe, it } from "mocha";

const { state } = await import("../src/ui/state/page-state.js");
const {
  attachTemplateImages,
  copyTemplateImagesToTasks,
  removeAllTemplateImageAttachments,
  removeTemplateImageAttachment
} = await import("../src/ui/tasks/task-template-images.js");

describe("task template images", () => {
  beforeEach(() => {
    state.taskTemplatesCache = [];
  });

  it("attaches image records to a template", async () => {
    const savedImages = [];
    const savedTemplates = [];
    state.taskTemplatesCache = [{ id: "tpl-1", title: "Template", imageIds: [] }];

    const result = await attachTemplateImages(
      "tpl-1",
      "",
      [{ type: "image/png", name: "evidence.png" }],
      {
        createIdFn: () => "img-template-1",
        readImageFn: async () => "data:image/png;base64,template",
        saveTaskImageFn: async (record) => savedImages.push(record),
        saveTaskTemplateFn: async (template) => savedTemplates.push(template)
      }
    );

    assert.deepStrictEqual(result.updatedOwner.imageIds, ["img-template-1"]);
    assert.strictEqual(savedImages[0].taskId, "tpl-1");
    assert.strictEqual(savedImages[0].dataUrl, "data:image/png;base64,template");
    assert.deepStrictEqual(savedTemplates[0].imageIds, ["img-template-1"]);
    assert.deepStrictEqual(state.taskTemplatesCache[0].imageIds, ["img-template-1"]);
  });

  it("attaches image records to a template subtask", async () => {
    state.taskTemplatesCache = [
      {
        id: "tpl-1",
        title: "Template",
        subtasks: [{ id: "tpl-sub-1", title: "Subtask", imageIds: ["img-old"] }]
      }
    ];
    let savedTemplate = null;

    const result = await attachTemplateImages(
      "tpl-1",
      "tpl-sub-1",
      [{ type: "image/jpeg", name: "case.jpg" }],
      {
        createIdFn: () => "img-sub-1",
        readImageFn: async () => "data:image/jpeg;base64,sub",
        saveTaskImageFn: async () => {},
        saveTaskTemplateFn: async (template) => {
          savedTemplate = template;
        }
      }
    );

    assert.deepStrictEqual(result.updatedOwner.imageIds, ["img-old", "img-sub-1"]);
    assert.deepStrictEqual(savedTemplate.subtasks[0].imageIds, ["img-old", "img-sub-1"]);
  });

  it("skips template image attachment when the owner or image files are missing", async () => {
    const missing = await attachTemplateImages("missing", "", [{ type: "image/png" }], {
      readImageFn: async () => {
        throw new Error("should not read");
      }
    });
    assert.deepStrictEqual(missing.taskImages, []);

    state.taskTemplatesCache = [{ id: "tpl-1", title: "Template" }];
    const noImages = await attachTemplateImages("tpl-1", "", [{ type: "text/plain" }], {
      readImageFn: async () => {
        throw new Error("should not read");
      }
    });
    assert.deepStrictEqual(noImages.taskImages, []);

    const missingSubtask = await attachTemplateImages("tpl-1", "missing-subtask", [{ type: "image/png" }], {
      readImageFn: async () => {
        throw new Error("should not read");
      }
    });
    assert.deepStrictEqual(missingSubtask.taskImages, []);

    const noFileList = await attachTemplateImages("tpl-1", "", null, {
      readImageFn: async () => {
        throw new Error("should not read");
      }
    });
    assert.deepStrictEqual(noFileList.taskImages, []);
  });

  it("skips empty template image reads", async () => {
    state.taskTemplatesCache = [{ id: "tpl-1", title: "Template" }];
    const result = await attachTemplateImages("tpl-1", "", [{ type: "image/png" }], {
      readImageFn: async () => "",
      saveTaskImageFn: async () => {
        throw new Error("should not save image");
      },
      saveTaskTemplateFn: async () => {
        throw new Error("should not save template");
      }
    });
    assert.deepStrictEqual(result.taskImages, []);
  });

  it("uses fallback template image names", async () => {
    state.taskTemplatesCache = [{ id: "tpl-1", title: "Template" }];
    const result = await attachTemplateImages("tpl-1", "", [{ type: "image/png", name: "   " }], {
      createIdFn: () => "img-fallback-name",
      readImageFn: async () => "data:image/png;base64,fallback",
      saveTaskImageFn: async () => {},
      saveTaskTemplateFn: async () => {}
    });
    assert.ok(result.taskImages[0].name.startsWith("Template image"));
  });

  it("copies template images to generated tasks with fresh ids", async () => {
    const template = {
      id: "tpl-1",
      title: "Parent",
      imageIds: ["img-parent"],
      subtasks: [{ id: "tpl-sub-1", title: "Child", imageIds: ["img-child"] }]
    };
    const tasks = [
      { id: "task-parent", title: "Parent task" },
      { id: "task-child", title: "Child task" }
    ];
    const savedImages = [];
    let imageCounter = 0;

    await copyTemplateImagesToTasks(
      template,
      tasks,
      [
        { templateId: "tpl-1", taskId: "task-parent" },
        { templateId: "tpl-sub-1", taskId: "task-child" }
      ],
      {
        createIdFn: () => {
          imageCounter += 1;
          return `copied-img-${imageCounter}`;
        },
        getTaskImagesByTaskIdFn: async (taskId) => [
          {
            id: taskId === "tpl-1" ? "img-parent" : "img-child",
            taskId,
            type: "image/png",
            name: `${taskId}.png`,
            dataUrl: `data:image/png;base64,${taskId}`,
            createdAt: "2026-01-01T00:00:00.000Z"
          }
        ],
        saveTaskImageFn: async (record) => savedImages.push(record)
      }
    );

    assert.deepStrictEqual(tasks[0].imageIds, ["copied-img-1"]);
    assert.deepStrictEqual(tasks[1].imageIds, ["copied-img-2"]);
    assert.strictEqual(savedImages[0].taskId, "task-parent");
    assert.strictEqual(savedImages[1].taskId, "task-child");
    assert.notStrictEqual(savedImages[0].id, "img-parent");
    assert.notStrictEqual(savedImages[1].id, "img-child");
  });

  it("removes one image from a template attachment list", async () => {
    const deletedImages = [];
    let savedTemplate = null;
    state.taskTemplatesCache = [
      { id: "tpl-1", title: "Template", imageIds: ["img-1", "img-2"] }
    ];

    const result = await removeTemplateImageAttachment("tpl-1", "", "img-1", {
      deleteTaskImageFn: async (taskImageId) => deletedImages.push(taskImageId),
      getTaskImagesByTaskIdFn: async () => [
        { id: "img-2", taskId: "tpl-1", createdAt: "2026-01-01T00:00:00.000Z" }
      ],
      saveTaskTemplateFn: async (template) => {
        savedTemplate = template;
      }
    });

    assert.deepStrictEqual(savedTemplate.imageIds, ["img-2"]);
    assert.deepStrictEqual(deletedImages, ["img-1"]);
    assert.deepStrictEqual(result.updatedOwner.imageIds, ["img-2"]);
    assert.deepStrictEqual(result.taskImages.map((taskImage) => taskImage.id), ["img-2"]);
    assert.deepStrictEqual(state.taskTemplatesCache[0].imageIds, ["img-2"]);
  });

  it("removes all images from a template subtask attachment list", async () => {
    const deletedImages = [];
    let savedTemplate = null;
    state.taskTemplatesCache = [
      {
        id: "tpl-1",
        title: "Template",
        subtasks: [{ id: "tpl-sub-1", title: "Subtask", imageIds: ["img-1", "img-2"] }]
      }
    ];

    const result = await removeAllTemplateImageAttachments("tpl-1", "tpl-sub-1", {
      deleteTaskImageFn: async (taskImageId) => deletedImages.push(taskImageId),
      saveTaskTemplateFn: async (template) => {
        savedTemplate = template;
      }
    });

    assert.deepStrictEqual(savedTemplate.subtasks[0].imageIds, []);
    assert.deepStrictEqual(deletedImages, ["img-1", "img-2"]);
    assert.deepStrictEqual(result.updatedOwner.imageIds, []);
    assert.deepStrictEqual(result.taskImages, []);
    assert.deepStrictEqual(state.taskTemplatesCache[0].subtasks[0].imageIds, []);
  });

  it("skips template image removal when inputs are incomplete", async () => {
    assert.deepStrictEqual(
      (await removeTemplateImageAttachment("missing", "", "img-1")).taskImages,
      []
    );
    state.taskTemplatesCache = [{ id: "tpl-1", title: "Template", imageIds: [] }];
    assert.deepStrictEqual(
      (await removeTemplateImageAttachment("tpl-1", "", "", {
        deleteTaskImageFn: async () => {
          throw new Error("should not delete");
        }
      })).taskImages,
      []
    );
    assert.deepStrictEqual(
      (await removeAllTemplateImageAttachments("tpl-1", "", {
        deleteTaskImageFn: async () => {
          throw new Error("should not delete");
        }
      })).taskImages,
      []
    );
  });

  it("skips template image copies without usable mappings or image ids", async () => {
    const tasks = [{ id: "task-parent", title: "Parent task" }];
    const noMappings = await copyTemplateImagesToTasks({ id: "tpl-1" }, tasks, [], {
      getTaskImagesByTaskIdFn: async () => {
        throw new Error("should not query images");
      }
    });
    assert.strictEqual(noMappings, tasks);

    await copyTemplateImagesToTasks(
      { id: "tpl-1", imageIds: [] },
      tasks,
      [{ templateId: "tpl-1", taskId: "task-parent" }],
      {
        getTaskImagesByTaskIdFn: async () => {
          throw new Error("should not query images");
        }
      }
    );
    assert.strictEqual(tasks[0].imageIds, undefined);

    await copyTemplateImagesToTasks(
      { id: "tpl-1", imageIds: ["img-missing-source"] },
      tasks,
      [{ templateId: "tpl-1", taskId: "missing-task" }],
      {
        getTaskImagesByTaskIdFn: async () => {
          throw new Error("should not query images");
        }
      }
    );

    await copyTemplateImagesToTasks(
      { id: "tpl-1", imageIds: ["img-source"] },
      tasks,
      [{ templateId: "tpl-1", taskId: "task-parent" }],
      {
        getTaskImagesByTaskIdFn: async () => [],
        saveTaskImageFn: async () => {
          throw new Error("should not save images");
        }
      }
    );
    assert.strictEqual(tasks[0].imageIds, undefined);
  });
});
