/**
 * membersService — the company member list and per-member writes.
 * `setManager` must always include `managerId` (explicit null clears it — an
 * omitted key is a malformed request server-side); `setJobSettings` sends both
 * switches every time so the server never has to guess a default.
 */
jest.mock("../api/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    patch: jest.fn(),
  },
}));

import { apiClient } from "../api/apiClient";
import { membersService } from "./members";

const get = apiClient.get as jest.Mock;
const patch = apiClient.patch as jest.Mock;

const MEMBER = {
  userId: "u1",
  name: "Priya",
  countryCode: "+91",
  phoneNumber: "9876543210",
  employeeCode: "EMP-004",
  role: "employee",
  status: "active",
  createdAt: "2026-09-01T00:00:00Z",
  avatarUrl: null,
  canCreateJobs: true,
  jobApprovalRequired: false,
  managerId: "u2",
  managerName: "Owner",
  chain: [{ userId: "u2", name: "Owner" }],
  headcount: 0,
  directReports: 0,
};

beforeEach(() => {
  jest.resetAllMocks();
});

describe("membersService.listMembers", () => {
  it("GETs /members and returns the roster", async () => {
    get.mockResolvedValueOnce({ data: [MEMBER] });

    await expect(membersService.listMembers()).resolves.toEqual([MEMBER]);
    expect(get).toHaveBeenCalledWith("/members");
  });

  it("propagates a 403 failure unchanged", async () => {
    const err = { status: 403, code: "FORBIDDEN", message: "Admin only" };
    get.mockRejectedValueOnce(err);

    await expect(membersService.listMembers()).rejects.toBe(err);
  });
});

describe("membersService.setJobSettings", () => {
  it("PATCHes both switches to /members/:userId/job-settings and returns the stored values", async () => {
    const response = {
      userId: "u1",
      canCreateJobs: false,
      jobApprovalRequired: true,
    };
    patch.mockResolvedValueOnce({ data: response });

    await expect(
      membersService.setJobSettings("u1", {
        canCreateJobs: false,
        jobApprovalRequired: true,
      })
    ).resolves.toBe(response);
    expect(patch).toHaveBeenCalledWith("/members/u1/job-settings", {
      canCreateJobs: false,
      jobApprovalRequired: true,
    });
  });

  it("propagates a 400 NOT_AN_EMPLOYEE failure unchanged", async () => {
    const err = {
      status: 400,
      code: "NOT_AN_EMPLOYEE",
      message: "Not employee",
    };
    patch.mockRejectedValueOnce(err);

    await expect(
      membersService.setJobSettings("u1", {
        canCreateJobs: true,
        jobApprovalRequired: false,
      })
    ).rejects.toBe(err);
  });
});

describe("membersService.setManager", () => {
  it("PATCHes /members/:userId/manager with the manager id and returns the updated member", async () => {
    const updated = { ...MEMBER, managerId: "u2", managerName: "Owner" };
    patch.mockResolvedValueOnce({ data: updated });

    await expect(membersService.setManager("u1", "u2")).resolves.toBe(updated);
    expect(patch).toHaveBeenCalledWith("/members/u1/manager", {
      managerId: "u2",
    });
  });

  it("sends an explicit null managerId when clearing the reporting line (never omits the key)", async () => {
    const cleared = {
      ...MEMBER,
      managerId: null,
      managerName: null,
      chain: [],
    };
    patch.mockResolvedValueOnce({ data: cleared });

    await expect(membersService.setManager("u1", null)).resolves.toBe(cleared);
    expect(patch).toHaveBeenCalledWith("/members/u1/manager", {
      managerId: null,
    });
    const body = patch.mock.calls[0][1] as Record<string, unknown>;
    expect(body).toHaveProperty("managerId");
  });

  it("propagates a 409 HIERARCHY_CYCLE failure unchanged", async () => {
    const err = {
      status: 409,
      code: "HIERARCHY_CYCLE",
      message: "Would create a cycle",
    };
    patch.mockRejectedValueOnce(err);

    await expect(membersService.setManager("u1", "u2")).rejects.toBe(err);
  });
});
