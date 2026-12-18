/**
 * appModulesService + catalog vocabulary (SPEC-employee-app-visibility).
 * The seven fixed keys are the single source of truth; normalization accepts
 * only strict boolean values for known keys and falls back to the catalog
 * default for everything else, so a malformed payload can never hide or expose
 * a component by accident.
 */
jest.mock("../api/apiClient", () => ({
  apiClient: { get: jest.fn() },
}));

import { apiClient } from "../api/apiClient";
import {
  APP_MODULE_DEFAULT,
  APP_MODULE_KEYS,
  appModulesService,
  isAppModuleKey,
  normalizeModules,
} from "./appModules";

const get = apiClient.get as jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
});

describe("isAppModuleKey", () => {
  it("accepts every catalog key and rejects unknown/miscased values", () => {
    for (const key of APP_MODULE_KEYS) {
      expect(isAppModuleKey(key)).toBe(true);
    }
    for (const bad of ["", "unknown", "APPLY_LEAVE", "create-jobs", "0"]) {
      expect(isAppModuleKey(bad)).toBe(false);
    }
  });
});

describe("normalizeModules", () => {
  it("returns a fresh copy of the catalog defaults for null/undefined wire", () => {
    for (const wire of [null, undefined]) {
      const result = normalizeModules(wire);
      expect(result).toEqual(APP_MODULE_DEFAULT);
      expect(result).not.toBe(APP_MODULE_DEFAULT);
    }
  });

  it("honors strict true/false values for known keys and defaults the rest", () => {
    const result = normalizeModules({
      apply_leave: false,
      payslips: false,
      create_jobs: true,
      // Everything else omitted -> catalog default.
      unknown_key: true,
    });

    expect(result).toEqual({
      ...APP_MODULE_DEFAULT,
      apply_leave: false,
      payslips: false,
      create_jobs: true,
    });
  });

  it("ignores non-boolean values for known keys (no truthy coercion)", () => {
    const result = normalizeModules({
      apply_leave: "true",
      shift_location_policy: 1,
      my_month: null,
      leave_history: undefined,
      payslips: {},
      your_team: 0,
      create_jobs: "false",
    });

    expect(result).toEqual(APP_MODULE_DEFAULT);
    // Defaults themselves must stay unmutated.
    expect(APP_MODULE_DEFAULT.create_jobs).toBe(false);
  });
});

describe("appModulesService.getMine", () => {
  it("GETs /app-modules/me and normalizes the modules map", async () => {
    get.mockResolvedValueOnce({
      data: { modules: { create_jobs: true, payslips: false, junk: true } },
    });

    const result = await appModulesService.getMine();

    expect(get).toHaveBeenCalledWith("/app-modules/me");
    expect(result).toEqual({
      ...APP_MODULE_DEFAULT,
      create_jobs: true,
      payslips: false,
    });
  });

  it("falls back to defaults when the body or modules field is missing (older backend)", async () => {
    get.mockResolvedValueOnce({ data: {} });
    await expect(appModulesService.getMine()).resolves.toEqual(
      APP_MODULE_DEFAULT
    );

    get.mockResolvedValueOnce({ data: null });
    await expect(appModulesService.getMine()).resolves.toEqual(
      APP_MODULE_DEFAULT
    );

    get.mockResolvedValueOnce({ data: { modules: null } });
    await expect(appModulesService.getMine()).resolves.toEqual(
      APP_MODULE_DEFAULT
    );
  });

  it("propagates a failure unchanged so the store keeps its last snapshot", async () => {
    const err = { status: 500, code: "SERVER_ERROR", message: "boom" };
    get.mockRejectedValueOnce(err);

    await expect(appModulesService.getMine()).rejects.toBe(err);
  });
});
