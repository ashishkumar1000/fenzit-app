/**
 * useCustomers edge contracts on the shared store:
 *
 *  - a late failure from a request superseded by clear() (logout) must not
 *    repopulate the store with the previous session's error;
 *  - upsertCustomer defaults missing derived fields and replaces an existing
 *    row in place (moving it to the top, never duplicating).
 */
jest.mock("../../services", () => ({
  customerService: { listAll: jest.fn(), create: jest.fn() },
}));

import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { clearCustomers, upsertCustomer, useCustomers } from "./useCustomers";
import { customerService } from "../../services";

const listAll = customerService.listAll as jest.Mock;

let probe: ReturnType<typeof useCustomers> | null = null;
function Probe() {
  probe = useCustomers();
  return null;
}

let renderer: ReactTestRenderer | null = null;

async function mount() {
  await act(async () => {
    renderer = create(<Probe />);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  clearCustomers();
  jest.clearAllMocks();
});

afterEach(() => {
  if (renderer) {
    act(() => renderer!.unmount());
    renderer = null;
  }
  probe = null;
});

describe("useCustomers edge paths", () => {
  it("ignores a late failure after clearCustomers", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    try {
      let rejectOld!: (err: Error) => void;
      listAll.mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectOld = reject;
          })
      );
      await mount();
      expect(listAll).toHaveBeenCalledTimes(1);

      act(() => {
        clearCustomers();
      });
      await act(async () => {
        await Promise.resolve();
      });
      // clearCustomers returns the store to its unloaded state; the mounted
      // probe must not start a second request behind the logout boundary.
      expect(listAll).toHaveBeenCalledTimes(1);

      await act(async () => {
        rejectOld(new Error("old session failed"));
        await Promise.resolve();
      });
      expect(warnSpy).toHaveBeenCalled();
      expect(probe?.customers).toEqual([]);
      expect(probe?.error).toBeNull();
      expect(probe?.hasLoaded).toBe(false);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("upsertCustomer defaults omitted derived fields and replaces by id", async () => {
    // Keep the mount auto-load pending; upsert is the direct-write path.
    listAll.mockImplementation(() => new Promise(() => {}));
    await mount();
    expect(listAll).toHaveBeenCalledTimes(1);

    act(() => {
      upsertCustomer({
        id: "c-1",
        name: "Existing",
        countryCode: "+91",
        phoneNumber: "9000000001",
        address: null,
        city: null,
        jobCount: 1,
        lastJobDate: "2026-09-01T10:00:00Z",
      });
    });
    expect(probe?.customers.map((c) => c.id)).toEqual(["c-1"]);

    act(() => {
      upsertCustomer({
        id: "c-2",
        name: "Fresh",
        countryCode: "+91",
        phoneNumber: "9000000002",
        address: null,
        city: null,
      });
    });
    expect(probe?.customers.map((c) => c.id)).toEqual(["c-2", "c-1"]);
    expect(probe?.customers[0]).toMatchObject({
      id: "c-2",
      jobCount: 0,
      lastJobDate: null,
    });

    act(() => {
      upsertCustomer({
        id: "c-1",
        name: "Existing Renamed",
        countryCode: "+91",
        phoneNumber: "9000000001",
        address: "12 MG Road",
        city: "Pune",
        jobCount: 5,
        lastJobDate: "2026-09-20T10:00:00Z",
      });
    });
    expect(probe?.customers.map((c) => c.id)).toEqual(["c-1", "c-2"]);
    expect(probe?.customers).toHaveLength(2);
    expect(probe?.customers[0]).toMatchObject({
      name: "Existing Renamed",
      jobCount: 5,
      lastJobDate: "2026-09-20T10:00:00Z",
    });
    act(() => {
      clearCustomers();
    });
  });
});
