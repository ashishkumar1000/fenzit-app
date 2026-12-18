/**
 * companyApi — owner company GST/business-type reads and the PATCH update.
 * `listBusinessTypes` unwraps `data.businessTypes` (the picker options);
 * `updateCompany` sends the partial body verbatim; failures propagate.
 */
jest.mock("../api/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    patch: jest.fn(),
  },
}));

import { apiClient } from "../api/apiClient";
import { companyApi } from "./company";

const get = apiClient.get as jest.Mock;
const patch = apiClient.patch as jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
});

describe("companyApi.listBusinessTypes", () => {
  it("GETs /business-types with the abort signal and unwraps the list", async () => {
    const list = [
      { code: "retail", label: "Retail" },
      { code: "services", label: "Services" },
    ];
    const controller = new AbortController();
    get.mockResolvedValueOnce({ data: { businessTypes: list } });

    await expect(
      companyApi.listBusinessTypes(controller.signal)
    ).resolves.toEqual(list);
    expect(get).toHaveBeenCalledWith("/business-types", {
      signal: controller.signal,
    });
  });

  it("propagates a failure unchanged", async () => {
    const err = { status: 500, code: "SERVER_ERROR", message: "boom" };
    get.mockRejectedValueOnce(err);

    await expect(companyApi.listBusinessTypes()).rejects.toBe(err);
  });
});

describe("companyApi.updateCompany", () => {
  it("PATCHes /company with the partial body and returns the updated details", async () => {
    const details = {
      id: "t1",
      companyName: "Fenzit Services",
      gstin: null,
      address: null,
      stateCode: "TN",
      upiVpa: null,
      businessTypes: [{ code: "retail", label: "Retail" }],
    };
    patch.mockResolvedValueOnce({ data: details });
    const body = { gstin: null, businessTypeCodes: ["retail"] };

    await expect(companyApi.updateCompany(body)).resolves.toBe(details);
    expect(patch).toHaveBeenCalledWith("/company", body);
  });

  it("propagates a 422 validation failure unchanged", async () => {
    const err = { status: 422, code: "VALIDATION_ERROR", message: "Bad GSTIN" };
    patch.mockRejectedValueOnce(err);

    await expect(companyApi.updateCompany({ gstin: "bad" })).rejects.toBe(err);
  });
});
