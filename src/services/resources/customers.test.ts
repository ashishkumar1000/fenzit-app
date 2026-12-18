/**
 * The `/customers` resource wrappers: `apiClient` is mocked so the tests pin
 * the wire contract — method, path, body, and the `res.data` unwrap — with
 * no network. Mirrors the boundary `users.test.ts` uses for its wrappers.
 * The `update` contract (SPEC-edit-customer) is the load-bearing one: a diff
 * PATCH carrying explicit-null clears verbatim. Phone immutability is a
 * compile-time property (UpdateCustomerRequest structurally omits the phone
 * keys) plus a behavioral one pinned on the screen (read-only field, exact
 * patch payloads) — not re-testable here.
 */
jest.mock("./../api/apiClient", () => ({
  apiClient: {
    get: jest.fn().mockResolvedValue({ data: {} }),
    post: jest.fn().mockResolvedValue({ data: {} }),
    patch: jest.fn().mockResolvedValue({ data: {} }),
  },
}));

import { apiClient } from "../api/apiClient";
import { customerService } from "./customers";
import type { UpdateCustomerRequest } from "./customers";

const get = apiClient.get as jest.Mock;
const post = apiClient.post as jest.Mock;
const patch = apiClient.patch as jest.Mock;

const CREATED = {
  id: "cust-1",
  name: "Priya Sharma",
  countryCode: "+91",
  phoneNumber: "9876543210",
  address: null,
  city: null,
};

describe("customerService.create", () => {
  it("POSTs /customers with the payload and returns the created row", async () => {
    post.mockResolvedValueOnce({ data: CREATED });

    const result = await customerService.create({
      name: "Priya Sharma",
      countryCode: "+91",
      phoneNumber: "9876543210",
    });

    expect(post).toHaveBeenCalledWith("/customers", {
      name: "Priya Sharma",
      countryCode: "+91",
      phoneNumber: "9876543210",
    });
    expect(result).toEqual(CREATED);
  });
});

describe("customerService.getById", () => {
  it("GETs /customers/:id (cursor optional) and returns the payload", async () => {
    get.mockResolvedValueOnce({
      data: {
        ...CREATED,
        jobHistory: { data: [], nextCursor: null, hasMore: false },
      },
    });

    const result = await customerService.getById("cust-1");

    expect(get).toHaveBeenCalledWith("/customers/cust-1", {});
    expect(result.name).toBe("Priya Sharma");
  });

  it("passes the cursor and abort signal through", async () => {
    get.mockResolvedValueOnce({ data: {} });
    const controller = new AbortController();

    await customerService.getById("cust-1", "cursor-9", controller.signal);

    expect(get).toHaveBeenCalledWith("/customers/cust-1", {
      params: { cursor: "cursor-9" },
      signal: controller.signal,
    });
  });
});

describe("customerService.update (SPEC-edit-customer CAP-4)", () => {
  it("PATCHes /customers/:id with the diff body and returns the updated row", async () => {
    patch.mockResolvedValueOnce({ data: { ...CREATED, name: "Priya Reddy" } });
    const body: UpdateCustomerRequest = { name: "Priya Reddy" };

    const result = await customerService.update("cust-1", body);

    expect(patch).toHaveBeenCalledWith("/customers/cust-1", {
      name: "Priya Reddy",
    });
    expect(result.name).toBe("Priya Reddy");
  });

  it("sends explicit nulls verbatim — the wire semantics the diff builder relies on", async () => {
    patch.mockResolvedValueOnce({ data: {} });

    // A re-pin nulling the whole block + the CAP-5 explicit clear of the
    // user's own Flat text — the body must reach the wire untouched.
    await customerService.update("cust-1", {
      formattedAddress: null,
      pincode: null,
      latitude: null,
      longitude: null,
      placeId: null,
      addressDetails: null,
    });

    expect(patch).toHaveBeenCalledWith("/customers/cust-1", {
      formattedAddress: null,
      pincode: null,
      latitude: null,
      longitude: null,
      placeId: null,
      addressDetails: null,
    });
  });
});

describe("customerService.list and listAll", () => {
  beforeEach(() => {
    get.mockReset();
  });

  const page = (
    rows: Array<{ id: string; name: string }>,
    nextCursor: string | null,
    hasMore: boolean
  ) => ({ data: rows, nextCursor, hasMore });

  it.each<[string, string | null]>([
    ["null", null],
    ["empty string", ""],
  ])(
    "listAll() stops when hasMore is true but nextCursor is %s",
    async (_label, nextCursor) => {
      get.mockResolvedValueOnce({
        data: page([{ id: "c1", name: "A" }], nextCursor, true),
      });

      await expect(customerService.listAll()).resolves.toEqual([
        { id: "c1", name: "A" },
      ]);
      expect(get).toHaveBeenCalledTimes(1);
    }
  );

  it("list() sends no params arg when cursor is absent and params when present", async () => {
    get.mockResolvedValueOnce({ data: page([], null, false) });
    await customerService.list();
    expect(get).toHaveBeenLastCalledWith("/customers", {});

    get.mockResolvedValueOnce({ data: page([], null, false) });
    await customerService.list("cursor-2");
    expect(get).toHaveBeenLastCalledWith("/customers", {
      params: { cursor: "cursor-2" },
    });
  });

  it("listAll() returns all rows from a single page when hasMore is false", async () => {
    get.mockResolvedValueOnce({
      data: page([{ id: "c1", name: "A" }], null, false),
    });

    await expect(customerService.listAll()).resolves.toEqual([
      { id: "c1", name: "A" },
    ]);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("listAll() follows nextCursor across pages and preserves order", async () => {
    get
      .mockResolvedValueOnce({
        data: page(
          [
            { id: "c1", name: "A" },
            { id: "c2", name: "B" },
          ],
          "cur-2",
          true
        ),
      })
      .mockResolvedValueOnce({
        data: page([{ id: "c3", name: "C" }], "cur-3", true),
      })
      .mockResolvedValueOnce({
        data: page([{ id: "c4", name: "D" }], null, false),
      });

    await expect(customerService.listAll()).resolves.toEqual([
      { id: "c1", name: "A" },
      { id: "c2", name: "B" },
      { id: "c3", name: "C" },
      { id: "c4", name: "D" },
    ]);
    expect(get).toHaveBeenNthCalledWith(1, "/customers", {});
    expect(get).toHaveBeenNthCalledWith(2, "/customers", {
      params: { cursor: "cur-2" },
    });
    expect(get).toHaveBeenNthCalledWith(3, "/customers", {
      params: { cursor: "cur-3" },
    });
  });

  it("listAll() stops when hasMore is true but nextCursor is null/empty", async () => {
    get.mockResolvedValueOnce({
      data: page([{ id: "c1", name: "A" }], null, true),
    });

    await expect(customerService.listAll()).resolves.toEqual([
      { id: "c1", name: "A" },
    ]);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("listAll() stops and warns when the server repeats the same cursor (guard against a wrong param name)", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    get
      .mockResolvedValueOnce({
        data: page([{ id: "c1", name: "A" }], "stuck", true),
      })
      .mockResolvedValueOnce({
        data: page([{ id: "c2", name: "B" }], "stuck", true),
      });

    try {
      const rows = await customerService.listAll();

      expect(rows.map((row) => row.id)).toEqual(["c1", "c2"]);
      expect(get).toHaveBeenCalledTimes(2);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining("nextCursor did not advance")
      );
    } finally {
      warn.mockRestore();
    }
  });

  it("listAll() caps runaway pagination at 20 pages and returns what it collected", async () => {
    let pageNo = 0;
    get.mockImplementation(async () => {
      pageNo += 1;
      return {
        data: page(
          [{ id: `c${pageNo}`, name: `Row ${pageNo}` }],
          `cur-${pageNo}`,
          true
        ),
      };
    });

    const rows = await customerService.listAll();

    expect(get).toHaveBeenCalledTimes(20);
    expect(rows).toHaveLength(20);
    expect(rows[0]).toEqual({ id: "c1", name: "Row 1" });
    expect(rows[19]).toEqual({ id: "c20", name: "Row 20" });
  });

  it("listAll() propagates a request failure rather than hiding it", async () => {
    const error = { status: 500, code: "SERVER_ERROR" };
    get.mockRejectedValueOnce(error);

    await expect(customerService.listAll()).rejects.toBe(error);
  });
});
