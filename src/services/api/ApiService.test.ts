/**
 * ApiService — the generic CRUD client every resource builds on.
 * Pins the wire contract (method, URL, body, params precedence, abort signal
 * passthrough), the resourcePath guard against empty ids (which would
 * otherwise silently hit the collection root), URL-encoding of unsafe ids, and
 * the createCancelSignal abort pair.
 */
jest.mock("./apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

import { apiClient } from "./apiClient";
import { ApiService, createCancelSignal } from "./ApiService";

const get = apiClient.get as jest.Mock;
const post = apiClient.post as jest.Mock;
const patch = apiClient.patch as jest.Mock;
const remove = apiClient.delete as jest.Mock;

interface Row {
  id: string;
  name: string;
}

const service = new ApiService<Row, { name: string }, { name?: string }>(
  "customers"
);

beforeEach(() => {
  jest.resetAllMocks();
});

describe("ApiService.list", () => {
  it("GETs the collection path and returns the response data", async () => {
    const rows: Row[] = [{ id: "c1", name: "Priya" }];
    get.mockResolvedValueOnce({ data: rows });

    await expect(service.list()).resolves.toBe(rows);
    expect(get).toHaveBeenCalledWith("customers", { params: undefined });
  });

  it("passes params and the axios config (abort signal) through", async () => {
    const controller = new AbortController();
    get.mockResolvedValueOnce({ data: [] });

    await service.list(
      { status: "active", ids: ["a", "b"] },
      { signal: controller.signal }
    );

    expect(get).toHaveBeenCalledWith("customers", {
      signal: controller.signal,
      params: { status: "active", ids: ["a", "b"] },
    });
  });

  it("falls back to config.params when no dedicated params argument is passed", async () => {
    get.mockResolvedValueOnce({ data: [] });

    await service.list(undefined, { params: { page: 2 } });

    expect(get).toHaveBeenCalledWith("customers", { params: { page: 2 } });
  });

  it("the dedicated params argument wins over config.params", async () => {
    get.mockResolvedValueOnce({ data: [] });

    await service.list({ status: "active" }, { params: { status: "old" } });

    expect(get).toHaveBeenCalledWith("customers", {
      params: { status: "active" },
    });
  });

  it("propagates a rejected request unchanged", async () => {
    const error = { status: 500, code: "SERVER_ERROR" };
    get.mockRejectedValueOnce(error);

    await expect(service.list()).rejects.toBe(error);
  });
});

describe("ApiService.getById", () => {
  it("GETs {path}/{id} and returns the row", async () => {
    const row = { id: "c1", name: "Priya" };
    get.mockResolvedValueOnce({ data: row });

    await expect(service.getById("c1")).resolves.toBe(row);
    expect(get).toHaveBeenCalledWith("customers/c1", undefined);
  });

  it("accepts a numeric id and percent-encodes unsafe characters exactly once", async () => {
    get.mockResolvedValueOnce({ data: { id: "42", name: "x" } });

    await service.getById(42);
    expect(get).toHaveBeenLastCalledWith("customers/42", undefined);

    get.mockResolvedValueOnce({ data: { id: "a/b c?d#e", name: "x" } });
    await service.getById("a/b c?d#e");
    expect(get).toHaveBeenLastCalledWith(
      "customers/a%2Fb%20c%3Fd%23e",
      undefined
    );
  });

  it("rejects empty and whitespace-only ids before sending any request", async () => {
    for (const bad of ["", "   ", "\t"]) {
      await expect(service.getById(bad)).rejects.toThrow(
        'ApiService: empty id passed for resource "customers"'
      );
    }
    expect(get).not.toHaveBeenCalled();
  });

  it("passes the axios config through and propagates failures", async () => {
    const controller = new AbortController();
    const error = { status: 404, code: "NOT_FOUND" };
    get.mockRejectedValueOnce(error);

    await expect(
      service.getById("missing", { signal: controller.signal })
    ).rejects.toBe(error);
    expect(get).toHaveBeenCalledWith("customers/missing", {
      signal: controller.signal,
    });
  });
});

describe("ApiService.create", () => {
  it("POSTs the payload to the collection path and returns the created row", async () => {
    const created = { id: "c9", name: "New" };
    post.mockResolvedValueOnce({ data: created });
    const controller = new AbortController();

    await expect(
      service.create({ name: "New" }, { signal: controller.signal })
    ).resolves.toBe(created);
    expect(post).toHaveBeenCalledWith(
      "customers",
      { name: "New" },
      { signal: controller.signal }
    );
  });

  it("propagates a 422 failure unchanged", async () => {
    const error = { status: 422, code: "VALIDATION_ERROR" };
    post.mockRejectedValueOnce(error);

    await expect(service.create({ name: "" })).rejects.toBe(error);
  });
});

describe("ApiService.update", () => {
  it("PATCHes {path}/{encoded-id} with the payload and returns the updated row", async () => {
    const updated = { id: "c/1", name: "Renamed" };
    patch.mockResolvedValueOnce({ data: updated });

    await expect(service.update("c/1", { name: "Renamed" })).resolves.toBe(
      updated
    );
    expect(patch).toHaveBeenCalledWith(
      "customers/c%2F1",
      { name: "Renamed" },
      undefined
    );
  });

  it("rejects an empty id before patching", async () => {
    await expect(service.update(" ", { name: "x" })).rejects.toThrow(
      "ApiService: empty id"
    );
    expect(patch).not.toHaveBeenCalled();
  });
});

describe("ApiService.remove", () => {
  it("DELETEs {path}/{encoded-id} with the config and resolves void", async () => {
    remove.mockResolvedValueOnce({ data: undefined });
    const controller = new AbortController();

    await expect(
      service.remove("c?1", { signal: controller.signal })
    ).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledWith("customers/c%3F1", {
      signal: controller.signal,
    });
  });

  it("rejects an empty id before deleting", async () => {
    await expect(service.remove("")).rejects.toThrow(
      'ApiService: empty id passed for resource "customers"'
    );
    expect(remove).not.toHaveBeenCalled();
  });
});

describe("createCancelSignal", () => {
  it("returns a live signal and cancel() aborts it", () => {
    const { signal, cancel } = createCancelSignal();

    expect(signal.aborted).toBe(false);
    cancel();
    expect(signal.aborted).toBe(true);
  });

  it("cancelling twice is idempotent", () => {
    const { signal, cancel } = createCancelSignal();

    cancel();
    cancel();
    expect(signal.aborted).toBe(true);
  });
});
