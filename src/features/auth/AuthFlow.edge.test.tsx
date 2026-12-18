/**
 * AuthFlow edge paths not covered by the routing suite:
 *   - resend OTP: success resets the countdown, failure surfaces on step 2,
 *     a 429 restarts at Retry-After (or the default window), and `done`
 *     fires only when the request settles;
 *   - verify guards: an incomplete code never calls the API; a second tap
 *     while verifying is ignored; unexpected failures show the server copy;
 *   - company setup fallbacks: the belt-and-braces empty-name guard, the
 *     VALIDATION_ERROR copy and the unknown-error passthrough;
 *   - going back from OTP to step 1 keeps the entered number.
 */
import type ReactTestRenderer from "react-test-renderer";
import React from "react";
import { act, create } from "react-test-renderer";

jest.mock("../../services", () => ({
  authApi: {
    sendOtp: jest.fn(),
    verifyOtp: jest.fn(),
    setupCompany: jest.fn(),
  },
  setAuthToken: jest.fn(),
}));

jest.mock("./useAuth", () => ({
  useSessionExpired: jest.fn(() => false),
  clearSessionExpired: jest.fn(),
  isReturningUser: jest.fn(() => false),
}));

jest.mock("./screens/PhoneScreen", () => ({ PhoneScreen: () => null }));
jest.mock("./screens/OtpScreen", () => ({ OtpScreen: () => null }));
jest.mock("./screens/ProfileScreen", () => ({ ProfileScreen: () => null }));
jest.mock("./screens/NotOnTeamScreen", () => ({ NotOnTeamScreen: () => null }));

import AuthFlow from "./AuthFlow";
import { authApi } from "../../services";
import { PhoneScreen } from "./screens/PhoneScreen";
import { OtpScreen } from "./screens/OtpScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { RESEND_SECONDS } from "./constants";

const sendOtp = authApi.sendOtp as jest.Mock;
const verifyOtp = authApi.verifyOtp as jest.Mock;
const setupCompany = authApi.setupCompany as jest.Mock;

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let mounted: ReactTestRenderer.ReactTestRenderer[] = [];

async function renderFlow(onComplete = jest.fn()) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(<AuthFlow onComplete={onComplete} />);
  });
  mounted.push(renderer);
  return { renderer, onComplete };
}

async function enterPhone(renderer: ReactTestRenderer.ReactTestRenderer) {
  await act(async () => {
    renderer.root.findByType(PhoneScreen).props.onChangePhone("9876543210");
    await renderer.root.findByType(PhoneScreen).props.onContinue();
  });
}

async function renderAtOtp() {
  const ctx = await renderFlow();
  await enterPhone(ctx.renderer);
  return ctx;
}

async function renderAtProfile() {
  verifyOtp.mockResolvedValueOnce({
    token: "token-1",
    user: {
      userId: "u-1",
      tenantId: null,
      role: null,
      name: null,
      platformAdmin: false,
    },
  });
  const ctx = await renderAtOtp();
  const otp = ctx.renderer.root.findByType(OtpScreen);
  await act(async () => {
    otp.props.onChangeCode("1234");
  });
  await act(async () => {
    await otp.props.onVerify();
  });
  return ctx;
}

beforeEach(() => {
  jest.clearAllMocks();
  sendOtp.mockResolvedValue({ otp_session_id: "sess-1" });
});

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

describe("sendOtp failures and wait state", () => {
  it("passes an unexpected server error message through to the phone step", async () => {
    sendOtp.mockRejectedValueOnce({
      code: "UNKNOWN_CODE",
      message: "SMS provider is down.",
    });
    const { renderer } = await renderFlow();

    await act(async () => {
      renderer.root.findByType(PhoneScreen).props.onChangePhone("9876543210");
      await renderer.root.findByType(PhoneScreen).props.onContinue();
    });

    expect(renderer.root.findByType(PhoneScreen).props.serverError).toBe(
      "SMS provider is down."
    );
  });

  it("reports sending=true while the OTP request is in flight and clears it afterwards", async () => {
    const pending = deferred<{ otp_session_id: string }>();
    sendOtp.mockReturnValueOnce(pending.promise);
    const { renderer } = await renderFlow();
    const phone = renderer.root.findByType(PhoneScreen);

    let inFlight!: Promise<void>;
    await act(async () => {
      phone.props.onChangePhone("9876543210");
      inFlight = phone.props.onContinue();
    });
    expect(renderer.root.findByType(PhoneScreen).props.sending).toBe(true);

    await act(async () => {
      pending.resolve({ otp_session_id: "sess-1" });
      await inFlight;
    });
    expect(renderer.root.findAllByType(OtpScreen)).toHaveLength(1);
  });
});

describe("resend OTP", () => {
  it("clears the code, shows the resending posture, resets the rate limit and calls done on success", async () => {
    const { renderer } = await renderAtOtp();
    const otp = renderer.root.findByType(OtpScreen);
    await act(async () => {
      otp.props.onChangeCode("12");
    });

    const pending = deferred<{ otp_session_id: string }>();
    sendOtp.mockReturnValueOnce(pending.promise);
    const done = jest.fn();
    let resendPromise!: Promise<void>;
    await act(async () => {
      resendPromise = renderer.root.findByType(OtpScreen).props.onResend(done);
    });

    expect(renderer.root.findByType(OtpScreen).props.resending).toBe(true);
    expect(renderer.root.findByType(OtpScreen).props.code).toBe("");
    expect(done).not.toHaveBeenCalled();

    await act(async () => {
      pending.resolve({ otp_session_id: "sess-2" });
      await resendPromise;
    });

    const after = renderer.root.findByType(OtpScreen).props;
    expect(after.resending).toBe(false);
    expect(after.rateLimitSeconds).toBe(0);
    expect(after.error).toBe("");
    expect(done).toHaveBeenCalledTimes(1);
    expect(sendOtp).toHaveBeenCalledTimes(2);
  });

  it("surfaces a resend failure on the OTP step and still calls done", async () => {
    const { renderer } = await renderAtOtp();
    sendOtp.mockRejectedValueOnce({
      code: "OTP_SEND_FAILED",
      message: "raw",
    });
    const done = jest.fn();

    await act(async () => {
      await renderer.root.findByType(OtpScreen).props.onResend(done);
    });

    const props = renderer.root.findByType(OtpScreen).props;
    expect(props.error).toBe("Couldn\u2019t send the code. Please try again.");
    expect(props.resending).toBe(false);
    expect(props.rateLimitSeconds).toBe(0);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("a 429 restarts the countdown at the server's Retry-After value", async () => {
    const { renderer } = await renderAtOtp();
    sendOtp.mockRejectedValueOnce({
      code: "RATE_LIMIT_EXCEEDED",
      retryAfterSeconds: 240,
    });

    await act(async () => {
      await renderer.root.findByType(OtpScreen).props.onResend(jest.fn());
    });

    const props = renderer.root.findByType(OtpScreen).props;
    expect(props.error).toBe(
      "Too many attempts. Please wait a few minutes and try again."
    );
    expect(props.rateLimitSeconds).toBe(240);
  });

  it("a 429 without Retry-After falls back to the normal 90s window", async () => {
    const { renderer } = await renderAtOtp();
    sendOtp.mockRejectedValueOnce({ code: "RATE_LIMIT_EXCEEDED" });

    await act(async () => {
      await renderer.root.findByType(OtpScreen).props.onResend(jest.fn());
    });

    expect(renderer.root.findByType(OtpScreen).props.rateLimitSeconds).toBe(
      RESEND_SECONDS
    );
  });

  it("a later successful resend clears the rate-limit window back to zero", async () => {
    const { renderer } = await renderAtOtp();
    sendOtp.mockRejectedValueOnce({
      code: "RATE_LIMIT_EXCEEDED",
      retryAfterSeconds: 240,
    });
    await act(async () => {
      await renderer.root.findByType(OtpScreen).props.onResend(jest.fn());
    });
    expect(renderer.root.findByType(OtpScreen).props.rateLimitSeconds).toBe(
      240
    );

    sendOtp.mockResolvedValueOnce({ otp_session_id: "sess-3" });
    await act(async () => {
      await renderer.root.findByType(OtpScreen).props.onResend(jest.fn());
    });

    const props = renderer.root.findByType(OtpScreen).props;
    expect(props.rateLimitSeconds).toBe(0);
    expect(props.error).toBe("");
  });
});

describe("verifyOtp guards and failures", () => {
  it("an incomplete code never calls verifyOtp", async () => {
    const { renderer } = await renderAtOtp();
    const otp = renderer.root.findByType(OtpScreen);
    await act(async () => {
      otp.props.onChangeCode("123");
    });
    await act(async () => {
      await renderer.root.findByType(OtpScreen).props.onVerify();
    });

    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("a second verify while the first is in flight is ignored", async () => {
    const { renderer } = await renderAtOtp();
    const otp = renderer.root.findByType(OtpScreen);
    await act(async () => {
      otp.props.onChangeCode("1234");
    });
    const pending = deferred<never>();
    verifyOtp.mockReturnValueOnce(pending.promise);

    let first!: Promise<void>;
    await act(async () => {
      first = renderer.root.findByType(OtpScreen).props.onVerify();
    });
    expect(renderer.root.findByType(OtpScreen).props.verifying).toBe(true);

    await act(async () => {
      await renderer.root.findByType(OtpScreen).props.onVerify();
    });
    expect(verifyOtp).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.reject({ code: "INVALID_OTP" });
      await first;
    });
    expect(renderer.root.findByType(OtpScreen).props.verifying).toBe(false);
  });

  it("an unexpected verify failure shows the server message and clears the code", async () => {
    const { renderer } = await renderAtOtp();
    const otp = renderer.root.findByType(OtpScreen);
    await act(async () => {
      otp.props.onChangeCode("1234");
    });
    verifyOtp.mockRejectedValueOnce({
      code: "VALIDATION_ERROR",
      message: "Invalid request payload.",
    });

    await act(async () => {
      await renderer.root.findByType(OtpScreen).props.onVerify();
    });

    const props = renderer.root.findByType(OtpScreen).props;
    expect(props.error).toBe("Invalid request payload.");
    expect(props.code).toBe("");
    expect(props.verifying).toBe(false);
  });

  it("going back to change the number returns to step 1 with the number intact", async () => {
    const { renderer } = await renderAtOtp();

    await act(async () => {
      renderer.root.findByType(OtpScreen).props.onChangeNumber();
    });

    const phone = renderer.root.findByType(PhoneScreen);
    expect(phone.props.value).toBe("9876543210");
  });
});

describe("company setup fallbacks", () => {
  it("refuses to submit a blank owner name even if the screen's validation were bypassed", async () => {
    const { renderer, onComplete } = await renderAtProfile();
    const profile = renderer.root.findByType(ProfileScreen);
    await act(async () => {
      profile.props.onChange({
        businessName: "B",
        city: "Pune",
        stateCode: "MH",
      });
    });
    await act(async () => {
      await renderer.root.findByType(ProfileScreen).props.onFinish();
    });

    expect(setupCompany).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
    expect(renderer.root.findByType(ProfileScreen).props.serverError).toBe(
      "Enter your name."
    );
  });

  it("a VALIDATION_ERROR from setupCompany shows the state-specific copy", async () => {
    setupCompany.mockRejectedValueOnce({
      status: 400,
      code: "VALIDATION_ERROR",
      message: "raw dto text",
    });
    const { renderer } = await renderAtProfile();
    const profile = renderer.root.findByType(ProfileScreen);
    await act(async () => {
      profile.props.onChange({
        ownerName: "Asha",
        businessName: "B",
        city: "Pune",
        stateCode: "MH",
      });
    });
    await act(async () => {
      await renderer.root.findByType(ProfileScreen).props.onFinish();
    });

    expect(renderer.root.findByType(ProfileScreen).props.serverError).toBe(
      "Check your state — it looks wrong."
    );
  });

  it("an unknown setupCompany failure passes the server message through", async () => {
    setupCompany.mockRejectedValueOnce({
      status: 500,
      code: "INTERNAL",
      message: "Something went wrong on our side.",
    });
    const { renderer } = await renderAtProfile();
    const profile = renderer.root.findByType(ProfileScreen);
    await act(async () => {
      profile.props.onChange({
        ownerName: "Asha",
        businessName: "B",
        city: "Pune",
        stateCode: "MH",
      });
    });
    await act(async () => {
      await renderer.root.findByType(ProfileScreen).props.onFinish();
    });

    expect(renderer.root.findByType(ProfileScreen).props.serverError).toBe(
      "Something went wrong on our side."
    );
  });

  it("a transient setup failure can be retried and succeed", async () => {
    setupCompany.mockRejectedValueOnce({
      status: 500,
      code: "INTERNAL",
      message: "Try again.",
    });
    const { renderer, onComplete } = await renderAtProfile();
    const profile = renderer.root.findByType(ProfileScreen);
    await act(async () => {
      profile.props.onChange({
        ownerName: " Asha Rao ",
        businessName: "Rao Services",
        city: "Pune",
        stateCode: "KA",
      });
    });
    await act(async () => {
      await renderer.root.findByType(ProfileScreen).props.onFinish();
    });
    expect(onComplete).not.toHaveBeenCalled();
    expect(renderer.root.findByType(ProfileScreen).props.submitting).toBe(
      false
    );

    setupCompany.mockResolvedValueOnce({
      token: "token-2",
      tenant: { id: "t-new" },
    });
    await act(async () => {
      await renderer.root.findByType(ProfileScreen).props.onFinish();
    });

    expect(setupCompany).toHaveBeenCalledTimes(2);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls[0][0]).toMatchObject({
      role: "company_admin",
      tenantId: "t-new",
      name: "Asha Rao",
    });
  });
});
