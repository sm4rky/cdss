import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import * as f from "./training-fixtures.mjs";
const dom = new JSDOM("<html><body></body></html>", {
  url: "http://localhost/",
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createElement: h, act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { QueryClient, QueryClientProvider } =
  await import("@tanstack/react-query");
const { AuthContext } = await import("react-oidc-context");
const { apiClient } = await import("@/api/api-client.ts");
const hooks = await import("@/hooks/use-training.ts");
const { calculatorManagementKeys } =
  await import("@/hooks/use-calculator-management.ts");
const original = apiClient.defaults.adapter;
let root, client, container, state, auth, requests, props, delayed;
function Harness(p) {
  state = {
    list: hooks.useTrainingRuns({ page: p.page ?? 1 }),
    detail: hooks.useTrainingRun(p.id),
    preview: hooks.useTrainingPreview(p.body, { enabled: p.enabled }),
    create: hooks.useCreateTrainingRun(),
    cancel: hooks.useCancelTrainingRun(f.id),
    accept: hooks.useAcceptTrainingRun(f.id),
  };
  return null;
}
const tree = () =>
  h(
    AuthContext.Provider,
    { value: auth },
    h(QueryClientProvider, { client }, h(Harness, props)),
  );
async function render() {
  await act(async () => {
    root.render(tree());
  });
}
async function wait(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  }
  assert.ok(check(), "Hook did not settle");
}
async function mount(role = "CLINICIAN", overrides = {}) {
  requests = [];
  delayed = false;
  props = { id: f.id, body: f.body, enabled: true, ...overrides };
  auth = {
    isLoading: false,
    isAuthenticated: role !== "anonymous",
    user:
      role === "anonymous"
        ? null
        : { access_token: "token", profile: { sub: "alice" } },
  };
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  apiClient.defaults.adapter = async (config) => {
    requests.push(config);
    let data;
    if (config.url === "/auth/me") data = { id: f.c, name: "Example", role };
    else if (config.url.endsWith("/preview")) {
      if (delayed)
        return new Promise((_resolve, reject) =>
          config.signal.addEventListener(
            "abort",
            () => reject(new Error("aborted")),
            { once: true },
          ),
        );
      data = f.preview;
    } else if (config.url.endsWith("/cancel"))
      data = { ...f.detail, status: "CANCELLED" };
    else if (config.url.endsWith("/accept")) data = f.accepted;
    else if (config.method === "post") data = f.created;
    else if (config.url === "/training-runs")
      data = { ...f.page, page: config.params.page };
    else data = f.detail;
    return { config, data, status: 200, statusText: "", headers: {} };
  };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await render();
}
afterEach(async () => {
  await act(async () => {
    root?.unmount();
    client?.clear();
  });
  container?.remove();
  apiClient.defaults.adapter = original;
});
test("keys normalize defaults and separate accounts, filters, sort and full preview config", () => {
  const k = hooks.trainingKeys;
  assert.deepEqual(
    k.list("a"),
    k.list("a", {
      page: 1,
      pageSize: 10,
      sortBy: "createdAt",
      sortOrder: "desc",
    }),
  );
  for (const params of [
    { page: 2 },
    { pageSize: 25 },
    { calculatorId: f.c },
    { calculatorVersionId: f.v },
    { baseModelVersionId: f.m },
    { status: "RUNNING" },
    { from: "2026-12-01" },
    { to: "2026-12-14" },
    { sortBy: "status" },
    { sortOrder: "asc" },
  ])
    assert.notDeepEqual(k.list("a"), k.list("a", params));
  assert.notDeepEqual(k.list("a"), k.list("b"));
  assert.notDeepEqual(k.detail("a", f.id), k.detail("b", f.id));
  for (const config of [
    { seed: 1 },
    { consensusThreshold: 1 },
    { splitPercentages: { TRAIN: 34, VALIDATION: 33, TEST: 33 } },
    {
      ordinal: {
        ...f.body.config.ordinal,
        decisionOptionIds: [
          ...f.body.config.ordinal.decisionOptionIds,
        ].reverse(),
      },
    },
  ])
    assert.notDeepEqual(
      k.preview("a", f.body),
      k.preview("a", { ...f.body, config: { ...f.body.config, ...config } }),
    );
});
test("loads clinician reads and canTrain=false; pages and configs have separate caches", async () => {
  await mount();
  await wait(
    () =>
      state.list.isSuccess && state.detail.isSuccess && state.preview.isSuccess,
  );
  assert.equal(state.preview.data.canTrain, false);
  assert.deepEqual(state.detail.data.report, f.result.report);
  props = {
    ...props,
    page: 2,
    body: { ...f.body, config: { ...f.body.config, seed: 1 } },
  };
  await render();
  await wait(() => state.list.data?.page === 2 && state.preview.isSuccess);
  assert.equal(client.getQueryData(hooks.trainingKeys.list("alice")).page, 1);
  assert.ok(client.getQueryData(hooks.trainingKeys.preview("alice", f.body)));
  assert.equal(requests.filter((r) => r.url.endsWith("/preview")).length, 2);
});
for (const role of ["PUBLIC", "anonymous"])
  test(`${role} cannot fetch or mutate`, async () => {
    await mount(role);
    if (role === "PUBLIC")
      await wait(() => requests.some((r) => r.url === "/auth/me"));
    await act(async () => {
      await assert.rejects(state.create.mutateAsync(f.body));
      await assert.rejects(state.cancel.mutateAsync());
      await assert.rejects(state.accept.mutateAsync());
    });
    assert.equal(
      requests.some((r) => r.url.startsWith("/training-runs")),
      false,
    );
  });
test("preview is caller-controlled, null/invalid input and invalid detail ID do not fetch", async () => {
  await mount("CLINICIAN", { id: "bad", body: null });
  await wait(() => state.list.isSuccess);
  props = { ...props, body: { ...f.body, config: {} } };
  await render();
  assert.equal(
    requests.some((r) => r.url.endsWith("/preview") || r.url.endsWith("/bad")),
    false,
  );
  props = { ...props, body: f.body, enabled: false };
  await render();
  assert.equal(
    requests.some((r) => r.url.endsWith("/preview")),
    false,
  );
  props = { ...props, enabled: true };
  await render();
  await wait(() => state.preview.isSuccess);
});
test("changing preview config aborts the old request", async () => {
  await mount("CLINICIAN", { enabled: false });
  await wait(() => state.list.isSuccess);
  delayed = true;
  props = { ...props, enabled: true };
  await render();
  await wait(() => requests.some((r) => r.url.endsWith("/preview")));
  const first = requests.find((r) => r.url.endsWith("/preview"));
  delayed = false;
  props = {
    ...props,
    body: { ...f.body, config: { ...f.body.config, seed: 2 } },
  };
  await render();
  await wait(() => state.preview.isSuccess);
  assert.equal(first.signal.aborted, true);
});
test("mutations refresh training reads; accept invalidates the initiating account model lists", async () => {
  await mount();
  await wait(
    () =>
      state.list.isSuccess && state.detail.isSuccess && state.preview.isSuccess,
  );
  const key = calculatorManagementKeys.questionnaire("alice", f.c, f.v);
  client.setQueryData(key, { modelVersions: [] });
  const other = calculatorManagementKeys.questionnaire("bob", f.c, f.v);
  client.setQueryData(other, { modelVersions: [] });
  for (const mutate of [
    () => state.create.mutateAsync(f.body),
    () => state.cancel.mutateAsync(),
    () => state.accept.mutateAsync(),
  ]) {
    const before = requests.filter(
      (r) => r.url === "/training-runs" && r.method === "get",
    ).length;
    await act(async () => {
      await mutate();
    });
    assert.ok(
      requests.filter((r) => r.url === "/training-runs" && r.method === "get")
        .length > before,
    );
    assert.ok(state.detail.data.report);
  }
  assert.equal(client.getQueryState(key).isInvalidated, true);
  assert.equal(client.getQueryState(other).isInvalidated, false);
  assert.equal(requests.filter((r) => r.url.endsWith("/preview")).length, 1);
});

test("an in-flight accept invalidates the initiating subject after account changes", async () => {
  await mount();
  await wait(() => state.list.isSuccess && state.detail.isSuccess);
  const alice = calculatorManagementKeys.questionnaire("alice", f.c, f.v);
  const bob = calculatorManagementKeys.questionnaire("bob", f.c, f.v);
  client.setQueryData(alice, { modelVersions: [] });
  client.setQueryData(bob, { modelVersions: [] });
  const normal = apiClient.defaults.adapter;
  let release;
  apiClient.defaults.adapter = async (config) =>
    config.url.endsWith("/accept")
      ? new Promise((resolve) => {
          release = () => resolve(normal(config));
        })
      : normal(config);
  let pending;
  await act(async () => {
    pending = state.accept.mutateAsync();
  });
  await wait(() => !!release);
  auth = { ...auth, user: { ...auth.user, profile: { sub: "bob" } } };
  await render();
  await wait(() => state.list.isSuccess);
  await act(async () => {
    release();
    await pending;
  });
  assert.equal(client.getQueryState(alice).isInvalidated, true);
  assert.equal(client.getQueryState(bob).isInvalidated, false);
});
