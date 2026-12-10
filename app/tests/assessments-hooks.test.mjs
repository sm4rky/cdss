import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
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
const hooks = await import("@/hooks/use-assessments.ts");
const c = "66122e75-2bc8-4377-a782-df7600a11013",
  v = "55ec73ee-fd80-46c0-bb8a-6668cadf73b6",
  m = "ad665063-3fe5-4227-b883-f7072a6df8d0";
const timestamp = "2026-12-10T12:00:00.000Z";
const form = {
  calculatorId: c,
  calculatorName: "Example",
  calculatorVersionId: v,
  modelVersionId: m,
  questions: [],
};
const result = {
  calculatorId: c,
  calculatorVersionId: v,
  modelVersionId: m,
  score: "0",
  decision: { id: c, label: "Low" },
};
const feedback = {
  id: c,
  assessmentId: c,
  reviewerId: v,
  decisionOptionId: c,
  createdAt: timestamp,
  updatedAt: timestamp,
};
const original = apiClient.defaults.adapter;
let auth, role, requests, root, client, container, state, props, resolveWrite;
function Harness({ page = 1 }) {
  state = {
    form: hooks.useAssessmentForm(c),
    list: hooks.useAssessments({ page }),
    stats: hooks.useAssessmentStats({ calculatorId: c }),
    preview: hooks.usePreviewAssessment(c),
    submit: hooks.useSubmitAssessment(c),
    feedback: hooks.usePutMyFeedback(c),
  };
  return null;
}
function tree() {
  return h(
    AuthContext.Provider,
    { value: auth },
    h(QueryClientProvider, { client }, h(Harness, props)),
  );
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
async function mount(account = "CLINICIAN") {
  role = account;
  requests = [];
  props = { page: 1 };
  resolveWrite = undefined;
  auth = {
    isLoading: false,
    isAuthenticated: account !== "anonymous",
    user:
      account === "anonymous"
        ? null
        : { access_token: "token", profile: { sub: "alice" } },
    signinSilent: async () => null,
  };
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  apiClient.defaults.adapter = async (config) => {
    requests.push(config);
    let data;
    if (config.url === "/auth/me") data = { id: c, name: "Example", role };
    else if (config.url.endsWith("/assessment-form")) data = form;
    else if (config.url.endsWith("/feedback/me")) data = feedback;
    else if (config.method === "post")
      data = config.url.endsWith("/preview")
        ? result
        : { ...result, id: c, createdAt: timestamp };
    else if (config.url === "/assessments/stats")
      data = { totalSubmitted: 0, totalWithFeedback: 0, days: [] };
    else
      data = {
        items: [],
        total: 0,
        page: config.params.page,
        pageSize: 10,
        totalPages: 0,
      };
    return { data, config, status: 200, statusText: "", headers: {} };
  };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(tree()));
}
afterEach(async () => {
  await act(async () => {
    root?.unmount();
    client?.clear();
  });
  container?.remove();
  apiClient.defaults.adapter = original;
});
test("normalized account-scoped query keys include all filters without tokens", () => {
  assert.deepEqual(
    hooks.assessmentKeys.list("alice"),
    hooks.assessmentKeys.list("alice", {
      page: 1,
      pageSize: 10,
      sortBy: "createdAt",
      sortDirection: "desc",
    }),
  );
  assert.deepEqual(
    hooks.assessmentKeys.list("alice", { search: "  Example  " }),
    hooks.assessmentKeys.list("alice", { search: "Example" }),
  );
  assert.notDeepEqual(
    hooks.assessmentKeys.list("alice", { hasFeedback: "false" }),
    hooks.assessmentKeys.list("alice"),
  );
  assert.notDeepEqual(
    hooks.assessmentKeys.list("alice"),
    hooks.assessmentKeys.list("bob"),
  );
  assert.notDeepEqual(
    hooks.assessmentKeys.stats("alice", { calculatorId: c }),
    hooks.assessmentKeys.stats("alice", { modelVersionId: m }),
  );
});
for (const account of ["anonymous", "PUBLIC"])
  test(`${account} can execute but cannot query history/stats or write feedback`, async () => {
    await mount(account);
    await wait(() => state.form.isSuccess);
    assert.equal(
      requests.some(
        (r) => r.url === "/assessments" || r.url === "/assessments/stats",
      ),
      false,
    );
    await act(async () => {
      await state.preview.mutateAsync({ modelVersionId: m, answers: [] });
      await assert.rejects(state.feedback.mutateAsync({ decisionOptionId: c }));
    });
    const request = requests.find((r) => r.url.endsWith("/preview"));
    assert.equal(
      request.headers.get("Authorization"),
      account === "anonymous" ? undefined : "Bearer token",
    );
  });
test("clinician loads separate pages and feedback invalidates only initiating account", async () => {
  await mount();
  await wait(() => state.list.isSuccess && state.stats.isSuccess);
  const first = hooks.assessmentKeys.list("alice", { page: 1 });
  const second = hooks.assessmentKeys.list("alice", { page: 2 });
  props = { page: 2 };
  await act(async () => root.render(tree()));
  await wait(() => state.list.isSuccess && state.list.data.page === 2);
  assert.ok(client.getQueryData(first));
  assert.ok(client.getQueryData(second));
  client.setQueryData(hooks.assessmentKeys.stats("bob"), {
    totalSubmitted: 99,
    totalWithFeedback: 0,
    days: [],
  });
  const before = requests.filter((r) => r.url === "/assessments").length;
  await act(async () => {
    await state.feedback.mutateAsync({ decisionOptionId: c });
  });
  await wait(
    () => requests.filter((r) => r.url === "/assessments").length > before,
  );
  assert.equal(client.getQueryState(first).isInvalidated, true);
  assert.equal(
    client.getQueryState(hooks.assessmentKeys.stats("bob")).isInvalidated,
    false,
  );
});
test("in-flight submit invalidates the initiating account after auth changes", async () => {
  await mount();
  await wait(() => state.form.isSuccess && state.list.isSuccess);
  client.setQueryData(hooks.assessmentKeys.stats("bob"), {
    totalSubmitted: 9,
    totalWithFeedback: 0,
    days: [],
  });
  const adapter = apiClient.defaults.adapter;
  apiClient.defaults.adapter = (config) =>
    config.method === "post"
      ? new Promise((resolve) => {
          resolveWrite = () =>
            resolve({
              config,
              data: { ...result, id: c, createdAt: timestamp },
              status: 201,
              statusText: "",
              headers: {},
            });
        })
      : adapter(config);
  let pending;
  await act(async () => {
    pending = state.submit.mutateAsync({ modelVersionId: m, answers: [] });
  });
  await wait(() => !!resolveWrite);
  auth = {
    ...auth,
    user: { access_token: "bob-token", profile: { sub: "bob" } },
  };
  await act(async () => root.render(tree()));
  await wait(() => state.list.isSuccess);
  await act(async () => {
    resolveWrite();
    await pending;
  });
  assert.equal(
    client.getQueryState(hooks.assessmentKeys.list("alice", { page: 1 }))
      .isInvalidated,
    true,
  );
  assert.equal(
    client.getQueryState(hooks.assessmentKeys.stats("bob")).isInvalidated,
    false,
  );
});
