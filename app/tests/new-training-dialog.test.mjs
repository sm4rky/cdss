import { afterEach, after, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { AxiosError } from "axios";
import * as f from "./training-fixtures.mjs";
const dom = new JSDOM("<html><body></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
for (const key of [
  "window",
  "document",
  "HTMLElement",
  "Element",
  "Node",
  "getComputedStyle",
  "FormData",
])
  globalThis[key] = dom.window[key];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(
  dom.window,
);
globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(
  dom.window,
);
const { createElement: h, act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { QueryClient, QueryClientProvider } =
  await import("@tanstack/react-query");
const { createMemoryRouter, RouterProvider } = await import("react-router-dom");
const { AuthContext } = await import("react-oidc-context");
const { TooltipProvider } = await import("@/components/ui/tooltip.tsx");
const { TrainingRunsPage } = await import("@/pages/training-runs-page.tsx");
const { apiClient } = await import("@/api/api-client.ts");
const { toast } = await import("sonner");
const { trainingDatasetDefaults, parseTrainingDataset } =
  await import("@/components/training/training-dataset-form.ts");
const original = apiClient.defaults.adapter;
let root,
  client,
  container,
  router,
  reads,
  previews,
  creates,
  previewMode,
  createMode,
  delayedPreviews,
  releaseCreate;
const decisions = f.result.report.ordinalDecisionOptionIds.map((id, i) => ({
  id,
  label: ["Low risk", "Intermediate risk", "High risk"][i],
  position: i + 1,
}));
const previewData = {
  ...f.preview,
  eligibleSampleCount: 18,
  consideredAssessmentCount: 20,
  excludedCounts: { tiedVotes: 1, belowConsensusThreshold: 1 },
  labelCounts: decisions.map((d) => ({ decisionOptionId: d.id, count: 6 })),
  splitCounts: { TRAIN: 11, VALIDATION: 4, TEST: 3 },
  canTrain: true,
  reasons: [],
};
const fail = (config, message) => {
  throw new AxiosError(message, "ERR_BAD_REQUEST", config, undefined, {
    status: 400,
    data: { message },
  });
};
const reply = (config, data, status = 200) => ({
  config,
  data,
  status,
  headers: {},
});
async function wait(check) {
  for (let i = 0; i < 250; i++) {
    if (check()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  }
  assert.ok(check(), "Dialog did not settle");
}
async function tick(ms) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}
async function mount() {
  reads = [];
  previews = [];
  creates = [];
  delayedPreviews = [];
  releaseCreate = undefined;
  previewMode = "success";
  createMode = "success";
  const audit = {
    createdAt: f.timestamp,
    updatedAt: f.timestamp,
    createdBy: f.c,
    updatedBy: f.c,
  };
  const versions = [
    { id: f.v, version: 1 },
    { id: f.id, version: 2 },
  ].map((v) => ({ ...v, calculatorId: f.c, status: "READY", ...audit }));
  apiClient.defaults.adapter = async (config) => {
    if (config.url === "/auth/me")
      return reply(config, { id: f.c, name: "Clinician", role: "CLINICIAN" });
    if (config.url === "/calculators")
      return reply(config, {
        items: [
          {
            id: f.c,
            name: "Clinical score",
            publicModelVersionId: null,
            publication: null,
            ...audit,
          },
        ],
        total: 1,
        page: 1,
        pageSize: 100,
        totalPages: 1,
        counts: { all: 1, published: 0, unpublished: 1 },
      });
    if (config.url === "/calculators/" + f.c)
      return reply(config, {
        id: f.c,
        name: "Clinical score",
        publicModelVersionId: null,
        publication: null,
        versions,
        ...audit,
        assessmentSummary: { totalSubmitted: 0, totalWithFeedback: 0 },
      });
    if (config.url.includes("/versions/")) {
      const v = versions.find((v) => v.id === config.url.split("/").at(-1));
      return reply(config, {
        ...v,
        questions: [],
        decisionOptions: decisions,
        modelVersions: [
          {
            ...f.accepted,
            id: v.id === f.v ? f.m : f.c,
            calculatorVersionId: v.id,
            version: v.version,
            status: "READY",
          },
          ...(v.id === f.v
            ? [
                {
                  ...f.accepted,
                  id: f.id,
                  calculatorVersionId: v.id,
                  version: 3,
                  status: "READY",
                },
              ]
            : []),
          { ...f.accepted, status: "DRAFT", version: 9 },
        ],
        assessmentSummary: { totalSubmitted: 0, totalWithFeedback: 0 },
      });
    }
    if (config.url === "/training-runs/preview") {
      const body = JSON.parse(config.data);
      previews.push({ config, body });
      if (previewMode === "error")
        return fail(config, "Preview temporarily unavailable");
      if (previewMode === "delay")
        return new Promise((resolve) =>
          delayedPreviews.push({ config, resolve }),
        );
      return reply(config, previewMode === "empty" ? f.preview : previewData);
    }
    if (config.method === "post") {
      creates.push(JSON.parse(config.data));
      if (createMode === "error")
        return fail(config, "Dataset changed; TEST must be nonempty.");
      if (createMode === "delay")
        return new Promise((resolve) => {
          releaseCreate = () => resolve(reply(config, f.created, 202));
        });
      return reply(config, f.created, 202);
    }
    reads.push(config);
    return reply(config, {
      ...f.page,
      items: [],
      total: 0,
      totalPages: 0,
      page: config.params.page,
      pageSize: config.params.pageSize,
    });
  };
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  router = createMemoryRouter(
    [{ path: "/training", element: h(TrainingRunsPage) }],
    { initialEntries: ["/training?status=RUNNING&page=1"] },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      h(
        AuthContext.Provider,
        {
          value: {
            isLoading: false,
            isAuthenticated: true,
            user: { access_token: "token", profile: { sub: "alice" } },
          },
        },
        h(
          QueryClientProvider,
          { client },
          h(TooltipProvider, null, h(RouterProvider, { router })),
        ),
      ),
    ),
  );
  await wait(() => reads.length > 0);
  await click(button("New training"));
}
afterEach(async () => {
  toast.dismiss();
  await act(async () => {
    root?.unmount();
    client?.clear();
    router?.dispose();
  });
  container?.remove();
  apiClient.defaults.adapter = original;
});
after(() => dom.window.close());
const button = (text) =>
  [...document.querySelectorAll("button")].find(
    (el) => el.textContent.trim() === text,
  );
const dialog = () => document.querySelector('[role="dialog"]');
async function click(el) {
  assert.ok(el);
  await act(async () => el.click());
}
async function select(id, label) {
  const trigger = document.getElementById(id);
  await click(trigger);
  const options = () => {
    const popup = document.getElementById(trigger.getAttribute("aria-controls"));
    return [...(popup?.querySelectorAll('[role="option"]') ?? [])];
  };
  await wait(() =>
    options().some(
      (el) => el.textContent === label,
    ),
  );
  await click(
    options()
      .filter((el) => el.textContent === label)
      .at(-1),
  );
}
async function input(id, value) {
  await act(async () => {
    const el = document.getElementById(id);
    Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    ).set.call(el, String(value));
    el.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}
async function chooseSource() {
  await select("new-training-calculator", "Clinical score");
  await wait(
    () => !document.getElementById("new-training-questionnaire").disabled,
  );
  await select("new-training-questionnaire", "v1");
  await wait(() => !document.getElementById("new-training-model").disabled);
  await select("new-training-model", "v1");
}
async function ready() {
  await chooseSource();
  await wait(() => !button("Start training").disabled);
}

test("request conversion uses the shared validator and percent conversion once", () => {
  const values = {
    ...trainingDatasetDefaults,
    calculatorVersionId: f.v,
    baseModelVersionId: f.m,
    sourceModelVersionIds: [f.m],
  };
  assert.equal(
    parseTrainingDataset(
      values,
      decisions.map((d) => d.id),
    ).data.config.consensusThreshold,
    0.75,
  );
  for (const changes of [{ TRAIN: 99 }, { seed: -1 }, { consensusPercent: 49 }])
    assert.equal(
      parseTrainingDataset(
        { ...values, ...changes },
        decisions.map((d) => d.id),
      ).success,
      false,
    );
});
test("dialog automatically checks samples with 70/15/15 defaults", async () => {
  await mount();
  assert.equal(button("Start training").disabled, true);
  assert.equal(previews.length, 0);
  assert.equal(document.getElementById("training-seed"), null);
  assert.ok(dialog().textContent.includes("Required clinician agreement (%)"));
  assert.ok(dialog().className.includes("overflow-y-auto"));
  assert.ok(dialog().className.includes("100dvh"));
  await ready();
  assert.deepEqual(previews.at(-1).body.config, {
    ...f.body.config,
    sourceModelVersionIds: [f.m],
    splitPercentages: { TRAIN: 70, VALIDATION: 15, TEST: 15 },
  });
  assert.deepEqual(previews.at(-1).body.config.ordinal, {
    businessOrderConfirmed: true,
    decisionOptionIds: decisions.map((d) => d.id),
  });
  assert.ok(dialog().textContent.includes("18 eligible samples"));
  assert.ok(dialog().textContent.includes("18"));
  assert.equal(dialog().querySelector("table"), null);
  assert.equal(dialog().querySelectorAll("h2").length, 1);
  assert.equal(dialog().querySelector("h2").textContent, "New training");
  assert.equal(dialog().querySelector('input[type="checkbox"]'), null);
  assert.equal(dialog().textContent.includes("Consensus is the share"), false);
  assert.equal(
    dialog().textContent.includes("Split percentages must add up"),
    false,
  );
  await input("training-TRAIN", 59);
  assert.equal(button("Start training").disabled, true);
  assert.ok(dialog().textContent.includes("Split percentages must sum to 100"));
  await tick(450);
  assert.equal(previews.length, 1);
  await input("training-TRAIN", 50);
  await input("training-VALIDATION", 25);
  await input("training-TEST", 25);
  await wait(() => previews.length === 2 && !button("Start training").disabled);
  assert.deepEqual(previews.at(-1).body.config.splitPercentages, {
    TRAIN: 50,
    VALIDATION: 25,
    TEST: 25,
  });
});
test("multiple source models and dates reach preview and create, and invalid dates fence submission", async () => {
  await mount();
  await ready();
  await select("new-training-source-models", "v3");
  const trigger = document.getElementById("new-training-source-models");
  if (trigger.getAttribute("aria-expanded") === "true") await click(trigger);
  await input("training-from", "2026-12-01");
  await input("training-to", "2026-12-17");
  await wait(
    () =>
      previews.at(-1).body.config.to === "2026-12-17" &&
      !button("Start training").disabled,
  );
  const config = previews.at(-1).body.config;
  assert.deepEqual(config.sourceModelVersionIds, [f.m, f.id]);
  assert.equal(config.from, "2026-12-01");
  assert.equal(previews.at(-1).body.baseModelVersionId, f.m);
  await select("new-training-model", "v3");
  await wait(
    () =>
      previews.at(-1).body.baseModelVersionId === f.id &&
      !button("Start training").disabled,
  );
  assert.deepEqual(previews.at(-1).body.config, config);
  await input("training-from", "2026-12-18");
  assert.equal(button("Start training").disabled, true);
  assert.ok(dialog().textContent.includes("From must be on or before To"));
  await input("training-from", "2026-12-01");
  await wait(() => !button("Start training").disabled);
  await click(button("Start training"));
  await wait(() => !dialog());
  assert.deepEqual(creates.at(-1).config, config);
  assert.equal(creates.at(-1).baseModelVersionId, f.id);
});

test("debounce fences old results and A to B to A changes until the current payload settles", async () => {
  await mount();
  await ready();
  await input("training-consensusPercent", 80);
  assert.equal(button("Start training").disabled, true);
  await input("training-consensusPercent", 75);
  assert.equal(button("Start training").disabled, true);
  await tick(100);
  assert.equal(previews.length, 1);
  assert.equal(button("Start training").disabled, true);
  await wait(() => previews.length === 2 && !button("Start training").disabled);
  previewMode = "delay";
  await input("training-consensusPercent", 80);
  await wait(() => delayedPreviews.length === 1);
  const old = delayedPreviews[0];
  previewMode = "success";
  await input("training-consensusPercent", 85);
  await input("training-consensusPercent", 90);
  assert.equal(old.config.signal.aborted, true);
  await wait(
    () =>
      previews.at(-1).body.config.consensusThreshold === 0.9 &&
      !button("Start training").disabled,
  );
  await act(async () =>
    old.resolve(
      reply(old.config, { ...previewData, eligibleSampleCount: 999 }),
    ),
  );
  assert.equal(dialog().textContent.includes("999"), false);
  assert.equal(previews.at(-1).body.config.consensusThreshold, 0.9);
});
test("changing questionnaire clears the model and old count before automatically checking new scope", async () => {
  await mount();
  await ready();
  await select("new-training-questionnaire", "v2");
  assert.equal(button("Start training").disabled, true);
  assert.ok(
    document
      .getElementById("new-training-model")
      .textContent.includes("Choose base model"),
  );
  assert.equal(dialog().textContent.includes("18 eligible samples"), false);
  await tick(450);
  assert.equal(previews.length, 1);
  await select("new-training-model", "v2");
  await wait(() => previews.length === 2 && !button("Start training").disabled);
  assert.equal(previews.at(-1).body.calculatorVersionId, f.id);
  assert.equal(previews.at(-1).body.baseModelVersionId, f.c);
});
test("empty datasets and preview errors never enable Start; retry keeps configuration", async () => {
  await mount();
  previewMode = "empty";
  await chooseSource();
  await wait(() =>
    dialog().textContent.includes("not enough samples to start training"),
  );
  assert.equal(button("Start training").disabled, true);
  assert.ok(dialog().textContent.includes("0 eligible samples"));
  previewMode = "error";
  await input("training-consensusPercent", 80);
  await wait(() =>
    dialog().textContent.includes("Preview temporarily unavailable"),
  );
  assert.equal(button("Start training").disabled, true);
  previewMode = "success";
  await click(button("Retry"));
  await wait(() => !button("Start training").disabled);
  assert.equal(
    document.getElementById("training-consensusPercent").value,
    "80",
  );
});
test("failed create preserves form; successful queued create is single, closes and refreshes filtered list", async () => {
  await mount();
  await ready();
  createMode = "error";
  await click(button("Start training"));
  await wait(() => dialog()?.textContent.includes("Dataset changed"));
  assert.equal(
    document.getElementById("training-consensusPercent").value,
    "75",
  );
  await wait(() => !button("Start training").disabled);
  createMode = "delay";
  const before = reads.length;
  const form = dialog().querySelector("form");
  await act(async () => {
    form.dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
    form.dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  await wait(() => !!releaseCreate);
  assert.equal(creates.length, 2);
  assert.equal(button("Queuing...").disabled, true);
  await act(async () => releaseCreate());
  await wait(() => !dialog());
  assert.ok(reads.length > before);
  assert.ok(reads.at(-1).params.status === "RUNNING");
  assert.equal(router.state.location.search, "?status=RUNNING&page=1");
  assert.ok(toast.getHistory().some((t) => t.title === "Training run queued"));
  await click(button("New training"));
  assert.ok(
    document
      .getElementById("new-training-calculator")
      .textContent.includes("Choose calculator"),
  );
});
