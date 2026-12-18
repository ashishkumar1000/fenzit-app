/**
 * syncSessionFromServer maps `access.isOwner` (plan 28-20): only a boolean,
 * and only when the person has a company. Everything else is null (never
 * tracked).
 */
jest.mock("../../services", () => ({
  usersApi: { getAccess: jest.fn() },
  runAllResets: jest.fn(),
}));
jest.mock("./useAuth", () => ({
  getSession: jest.fn(),
  updateSessionIfChanged: jest.fn(),
}));

import { usersApi } from "../../services";
import { getSession, updateSessionIfChanged } from "./useAuth";
import { syncSessionFromServer } from "./sessionSync";

const getAccess = usersApi.getAccess as jest.Mock;
const update = updateSessionIfChanged as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  (getSession as jest.Mock).mockReturnValue({
    role: "viewer",
    tenantId: "t1",
    platformAdmin: false,
    isOwner: null,
  });
  update.mockReturnValue(true);
});

async function sentIsOwner(answer: Record<string, unknown>) {
  getAccess.mockResolvedValue({
    id: "u",
    role: "viewer",
    tenant: { id: "t1" },
    platformAdmin: false,
    ...answer,
  });
  await syncSessionFromServer();
  return update.mock.calls[0][0].isOwner;
}

describe("sessionSync isOwner", () => {
  it("passes true through", async () => {
    expect(await sentIsOwner({ isOwner: true })).toBe(true);
  });
  it("passes false through", async () => {
    expect(await sentIsOwner({ isOwner: false })).toBe(false);
  });
  it.each([
    ["missing", undefined],
    ["null", null],
    ["string 'false'", "false"],
    ["number 0", 0],
    ["number 1", 1],
  ])("%s becomes null", async (_n, v) => {
    expect(await sentIsOwner({ isOwner: v })).toBeNull();
  });
  it("is null without a tenant even when the server says false", async () => {
    expect(await sentIsOwner({ tenant: null, isOwner: false })).toBeNull();
  });
  it("is null for an unknown role's no-access answer without a tenant", async () => {
    expect(
      await sentIsOwner({ tenant: null, role: "owner", isOwner: true })
    ).toBeNull();
  });
});
