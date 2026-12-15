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
])
  globalThis[key] = dom.window[key];
globalThis.FormData = dom.window.FormData;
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
const { parseTrainingListQuery, trainingListSearch } =
  await import("@/lib/training-list-query.ts");
const original = apiClient.defaults.adapter;
let root,
  client,
  container,
  router,
  requests,
  mode,
  release,
  optionRequests,
  optionFailure;
async function wait(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  }
  assert.ok(check(), "UI did not settle");
}
async function mount(url = "/training", responseMode = "data") {
  requests = [];
  optionRequests = [];
  optionFailure = false;
  release = undefined;
  mode = responseMode;
  apiClient.defaults.adapter = async (config) => {
    let data;
    if (config.url === "/auth/me")
      data = { id: f.c, name: "Clinician", role: "CLINICIAN" };
    else if (config.url === "/calculators")
      data = {
        items: [
          {
            id: f.c,
            name: "Clinical score",
            publicModelVersionId: null,
            publication: null,
            createdBy: f.c,
            updatedBy: f.c,
            createdAt: f.timestamp,
            updatedAt: f.timestamp,
          },
        ],
        total: 1,
        page: 1,
        pageSize: 100,
        totalPages: 1,
        counts: { all: 1, published: 0, unpublished: 1 },
      };
    else if (config.url.startsWith("/calculators/")) {
      optionRequests.push(config);
      if (optionFailure)
        throw new AxiosError(
          "Unavailable",
          "ERR_BAD_RESPONSE",
          config,
          undefined,
          { status: 503 },
        );
      const audit = {
        createdAt: f.timestamp,
        updatedAt: f.timestamp,
        createdBy: f.c,
        updatedBy: f.c,
      };
      const versions = [f.v, f.id].map((id, i) => ({
        id,
        calculatorId: f.c,
        version: i + 1,
        status: "READY",
        ...audit,
      }));
      if (!config.url.includes("/versions/"))
        data = {
          id: f.c,
          name: "Clinical score",
          publicModelVersionId: null,
          publication: null,
          versions,
          ...audit,
          assessmentSummary: { totalSubmitted: 0, totalWithFeedback: 0 },
        };
      else {
        const v = versions.find((v) => v.id === config.url.split("/").at(-1));
        data = {
          ...v,
          questions: [],
          decisionOptions: [],
          modelVersions: [
            {
              ...f.accepted,
              id: v.id === f.v ? f.m : f.c,
              version: v.version,
              calculatorVersionId: v.id,
              status: "READY",
            },
            { ...f.accepted, id: f.id, status: "DRAFT" },
          ],
          assessmentSummary: { totalSubmitted: 0, totalWithFeedback: 0 },
        };
      }
    } else {
      requests.push(config);
      if (mode === "error")
        throw new AxiosError(
          "Unavailable",
          "ERR_BAD_RESPONSE",
          config,
          undefined,
          { status: 503 },
        );
      if (mode === "loading")
        return new Promise((resolve) => {
          release = () =>
            resolve({ config, data: f.page, status: 200, headers: {} });
        });
      data = {
        ...f.page,
        page: config.params.page,
        pageSize: config.params.pageSize,
        total: 25,
        totalPages: Math.ceil(25 / config.params.pageSize),
        items:
          mode === "empty"
            ? []
            : ["QUEUED", "RUNNING", "SUCCEEDED", "FAILED", "CANCELLED"].map(
                (status, i) => ({
                  ...f.summary,
                  id: f.id.slice(0, -1) + i,
                  status,
                }),
              ),
      };
      if (mode === "empty") data = { ...data, total: 0, totalPages: 0 };
    }
    return { config, data, status: 200, headers: {} };
  };
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  router = createMemoryRouter(
    [
      { path: "/training", element: h(TrainingRunsPage) },
      { path: "/training/:id", element: h("p", null, "Training detail") },
    ],
    { initialEntries: [url] },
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
            user: { access_token: "token", profile: { sub: "clinician" } },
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
}
afterEach(async () => {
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
    (b) => b.textContent.trim() === text,
  );
async function click(el) {
  assert.ok(el);
  await act(async () => el.click());
}
async function select(id, label) {
  await click(document.getElementById(id));
  await wait(() =>
    [...document.querySelectorAll('[role="option"]')].some(
      (el) => el.textContent === label,
    ),
  );
  await click(
    [...document.querySelectorAll('[role="option"]')]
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
    ).set.call(el, value);
    el.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}
test("URL query roundtrips only supported API params and rejects invalid dates/page/sort", () => {
  const parsed = parseTrainingListQuery(
    new URLSearchParams(
      "status=RUNNING&page=2&pageSize=20&sortBy=status&sortOrder=asc&search=unused",
    ),
  );
  assert.equal(parsed.success, true);
  assert.equal(trainingListSearch(parsed.data).has("search"), false);
  for (const q of [
    "page=0",
    "from=2026-02-30",
    "from=2026-12-14&to=2026-12-01",
    "sortBy=name",
    "status=READY",
  ])
    assert.equal(parseTrainingListQuery(new URLSearchParams(q)).success, false);
});
test("table displays all five statuses, version links, run link and paginated totals", async () => {
  await mount();
  await wait(() => container.textContent.includes("Succeeded"));
  assert.equal(container.querySelector("h1").textContent, "Training runs");
  assert.equal(container.querySelectorAll("tbody tr").length, 5);
  assert.ok(container.textContent.includes("Clinical score"));
  const firstCells = container.querySelector("tbody tr").querySelectorAll("td");
  assert.equal(firstCells[2].textContent.trim(), "v1");
  assert.equal(firstCells[3].textContent.trim(), "v1");
  const badgeVariants = [
    "secondary",
    "default",
    "success",
    "destructive",
    "secondary",
  ];
  for (const [i, row] of [
    ...container.querySelectorAll("tbody tr"),
  ].entries()) {
    const cells = row.querySelectorAll("td");
    assert.equal(
      cells[4]
        .querySelector('[data-slot="badge"]')
        .getAttribute("data-variant"),
      badgeVariants[i],
    );
    assert.equal(cells[5].children.length, 1);
    assert.equal(cells[5].firstElementChild.tagName, "TIME");
    assert.equal(
      cells[5].firstElementChild.getAttribute("datetime"),
      f.timestamp,
    );
    assert.equal(
      cells[5].textContent.trim(),
      new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date(f.timestamp)),
    );
  }
  for (const label of ["Queued", "Running", "Succeeded", "Failed", "Cancelled"])
    assert.ok(container.textContent.includes(label));
  assert.ok(
    container.querySelector(`a[href="/training/${f.id.slice(0, -1)}0"]`),
  );
  assert.ok(container.textContent.includes("of 25 runs"));
  assert.ok(
    container.querySelector("table").classList.contains("min-w-[960px]"),
  );
  assert.equal(
    container.querySelector('[aria-label="Previous page"]').disabled,
    true,
  );
  await click(container.querySelector('[aria-label="Next page"]'));
  await wait(() => requests.at(-1).params.page === 2);
  assert.ok(router.state.location.search.includes("page=2"));
  await click(button("Created"));
  await wait(() => requests.at(-1).params.sortOrder === "asc");
  assert.equal(requests.at(-1).params.page, 1);
  await click(button("Status"));
  await wait(() => requests.at(-1).params.sortBy === "status");
  await select("training-page-size", "20");
  await wait(() => requests.at(-1).params.pageSize === 20);
});
test("filters apply server-side, reject reversed dates, reset and preserve URL history", async () => {
  await mount();
  await wait(() => container.textContent.includes("Succeeded"));
  await click(
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.trim().startsWith("Filters"),
    ),
  );
  await select("training-status", "Running");
  await select("training-calculator", "Clinical score");
  await input("training-from", "2026-12-14");
  await input("training-to", "2026-12-01");
  await click(button("Apply"));
  assert.ok(document.querySelector('[role="alert"]'));
  assert.equal(requests.length, 1);
  await input("training-to", "2026-12-14");
  await click(button("Apply"));
  await wait(() => requests.at(-1).params.status === "RUNNING");
  assert.equal(requests.at(-1).params.calculatorId, f.c);
  assert.equal(requests.at(-1).params.from, "2026-12-14");
  assert.ok(button("Filters (4)"));
  await click(button("Clear filters"));
  await wait(() => !requests.at(-1).params.status);
  await click(button("Filters"));
  assert.equal(document.getElementById("training-from").value, "");
  await click(button("Cancel"));
  await act(async () => router.navigate(-1));
  await wait(() => requests.at(-1).params.status === "RUNNING");
});
test("empty and filtered empty states, out of range and invalid query recovery", async () => {
  await mount("/training?status=FAILED", "empty");
  await wait(() => container.textContent.includes("No training runs match"));
  await click(button("Reset filters"));
  await wait(() => container.textContent.includes("No training runs yet"));
  await act(async () => router.navigate("/training?page=99"));
  await wait(() =>
    container.textContent.includes("This page is no longer available"),
  );
  await click(button("Go to last page"));
  await wait(() => requests.at(-1).params.page === 1);
  await act(async () => router.navigate("/training?page=0"));
  await wait(() =>
    container.textContent.includes("These training filters are invalid"),
  );
});
test("loading announces progress and errors offer retry without stale rows", async () => {
  await mount("/training", "loading");
  await wait(
    () =>
      container.textContent.includes("Loading training runs") &&
      typeof release === "function",
  );
  await act(async () => {
    release();
  });
  await wait(() => container.textContent.includes("Succeeded"));
  mode = "error";
  await act(async () => router.navigate("/training?page=2"));
  await wait(() =>
    container.textContent.includes("Training runs could not be loaded"),
  );
  assert.equal(container.querySelectorAll("tbody a").length, 0);
  mode = "data";
  await click(button("Retry"));
  await wait(() => container.textContent.includes("Succeeded"));
});

test("filter popover cancels drafts and Reset only applies after Apply", async () => {
  await mount("/training?status=RUNNING");
  await wait(() => container.textContent.includes("Succeeded"));
  await click(button("Filters (1)"));
  await select("training-status", "Failed");
  await click(button("Cancel"));
  assert.equal(requests.length, 1);
  assert.ok(router.state.location.search.includes("RUNNING"));
  await click(button("Filters (1)"));
  assert.ok(
    document.getElementById("training-status").textContent.includes("Running"),
  );
  await click(button("Reset"));
  assert.equal(requests.length, 1);
  await click(button("Apply"));
  await wait(() => !requests.at(-1).params.status);
  assert.ok(button("Filters"));
});

test("questionnaire/base model filters load dependent options and apply the actual model ID", async () => {
  await mount();
  await wait(() => container.textContent.includes("Succeeded"));
  await click(button("Filters"));
  assert.equal(
    document.getElementById("training-questionnaire").disabled,
    true,
  );
  assert.equal(document.getElementById("training-base-model").disabled, true);
  await select("training-calculator", "Clinical score");
  await wait(() => !document.getElementById("training-questionnaire").disabled);
  await select("training-questionnaire", "v1");
  await wait(() => !document.getElementById("training-base-model").disabled);
  await select("training-base-model", "v1");
  await click(button("Apply"));
  await wait(() => requests.at(-1).params.baseModelVersionId === f.m);
  assert.equal(requests.at(-1).params.calculatorVersionId, f.v);
  assert.equal(requests.at(-1).params.calculatorId, f.c);
  assert.equal(requests.at(-1).params.page, 1);
  await click(button("Filters (3)"));
  await select("training-questionnaire", "v2");
  assert.ok(
    document.getElementById("training-base-model").textContent.includes("All"),
  );
  await wait(() => !document.getElementById("training-base-model").disabled);
  await select("training-base-model", "v2");
  await select("training-calculator", "All calculators");
  assert.ok(
    document
      .getElementById("training-questionnaire")
      .textContent.includes("All"),
  );
  assert.ok(
    document.getElementById("training-base-model").textContent.includes("All"),
  );
  assert.equal(document.getElementById("training-base-model").disabled, true);
  await click(button("Cancel"));
  assert.equal(requests.at(-1).params.baseModelVersionId, f.m);
  assert.ok(
    optionRequests.some(
      (r) => r.url === "/calculators/" + f.c + "/versions/" + f.v,
    ),
  );
});
test("deep-linked model filters retain values and failed dependent options can be retried", async () => {
  await mount(
    "/training?calculatorId=" +
      f.c +
      "&calculatorVersionId=" +
      f.v +
      "&baseModelVersionId=" +
      f.m,
  );
  await wait(() => container.textContent.includes("Succeeded"));
  optionFailure = true;
  await click(button("Filters (3)"));
  await wait(() =>
    document.body.textContent.includes(
      "Some filter options could not be loaded",
    ),
  );
  assert.ok(
    document
      .getElementById("training-base-model")
      .textContent.includes("Selected base model"),
  );
  optionFailure = false;
  await click(button("Retry options"));
  await wait(() =>
    document.getElementById("training-base-model").textContent.includes("v1"),
  );
  await click(button("Apply"));
  assert.equal(requests.at(-1).params.baseModelVersionId, f.m);
});
