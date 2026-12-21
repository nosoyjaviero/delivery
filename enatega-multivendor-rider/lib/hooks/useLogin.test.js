/* global jest, beforeEach, expect, console */
import React from "react";
import { act, create } from "react-test-renderer";
import useLogin from "./useLogin";
import { AuthContext } from "../context/global/auth.context";
import { ApolloError } from "@apollo/client";

const mockLogin = jest.fn();
const mockSetUserId = jest.fn();
const mockSaveId = jest.fn();
const mockSetToken = jest.fn();
const mockReplace = jest.fn();
const mockFlash = jest.fn();

jest.mock("@apollo/client", () => {
  class ApolloError extends Error {}
  return { ApolloError, useMutation: () => [mockLogin], gql: jest.fn() };
});
jest.mock("expo-router", () => ({
  router: { replace: (...args) => mockReplace(...args) },
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (value) => value }),
}));
jest.mock("../context/global/auth.context", () => ({
  AuthContext: jest.requireActual("react").createContext({}),
}));
jest.mock("../context/global/user.context", () => ({
  useUserContext: () => ({ setUserId: mockSetUserId }),
}));
jest.mock("../context/global/rider-mode.context", () => ({
  useRiderMode: () => ({ riderIdKey: "rider-id" }),
}));
jest.mock("../services/secure-storage", () => ({
  setSecureItem: (...args) => mockSaveId(...args),
}));
jest.mock("../utils/methods/permission", () => ({
  getNotificationToken: async () => null,
}));
jest.mock("../ui/useable-components", () => ({
  FlashMessageComponent: (...args) => mockFlash(...args),
}));
jest.mock("../api/graphql/mutation/login", () => ({ RIDER_LOGIN: {} }));

let login;

function TestHook() {
  login = useLogin();
  return null;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSaveId.mockResolvedValue(undefined);
  mockSetToken.mockResolvedValue(undefined);
});

it("waits for the session to be saved and ignores repeated login presses", async () => {
  let finishSave;
  mockSetToken.mockImplementation(
    () =>
      new Promise((resolve) => {
        finishSave = resolve;
      }),
  );
  mockLogin.mockResolvedValue({
    data: { riderLogin: { token: "test-token", userId: "test-id" } },
  });

  let renderer;
  await act(async () => {
    renderer = create(
      <AuthContext.Provider value={{ setTokenAsync: mockSetToken }}>
        <TestHook />
      </AuthContext.Provider>,
    );
  });

  let first;
  await act(async () => {
    first = login.onLogin("Test", "password");
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(login.isLogging).toBe(true);
  expect(mockReplace).not.toHaveBeenCalled();
  await act(async () => {
    await login.onLogin("Test", "password");
  });
  expect(mockLogin).toHaveBeenCalledTimes(1);
  expect(mockLogin).toHaveBeenCalledWith(
    expect.objectContaining({ context: { headers: { "x-skip-user-auth": "true" } } }),
  );
  await act(async () => {
    finishSave();
    await first;
  });
  expect(mockSetUserId).toHaveBeenLastCalledWith("test-id");
  expect(mockReplace).toHaveBeenCalledTimes(1);
  expect(login.isLogging).toBe(false);
  await act(async () => {
    renderer.unmount();
  });
});

it("reports an incomplete login instead of opening the rider screen", async () => {
  mockLogin.mockResolvedValue({ data: { riderLogin: { userId: "test-id" } } });
  const errorLog = jest.spyOn(console, "error").mockImplementation(() => {});
  let renderer;
  await act(async () => {
    renderer = create(
      <AuthContext.Provider value={{ setTokenAsync: mockSetToken }}>
        <TestHook />
      </AuthContext.Provider>,
    );
  });

  await act(async () => {
    await login.onLogin("Test", "password");
  });
  expect(mockSetToken).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
  expect(mockFlash).toHaveBeenCalled();
  expect(login.isLogging).toBe(false);
  errorLog.mockRestore();
  await act(async () => {
    renderer.unmount();
  });
});

it("explains when a rider account has no configured profile", async () => {
  const error = new ApolloError("missing profile");
  error.graphQLErrors = [{ extensions: { code: "RIDER_PROFILE_MISSING" } }];
  mockLogin.mockRejectedValue(error);
  let renderer;
  await act(async () => {
    renderer = create(
      <AuthContext.Provider value={{ setTokenAsync: mockSetToken }}>
        <TestHook />
      </AuthContext.Provider>,
    );
  });
  await act(async () => {
    await login.onLogin("Test", "password");
  });
  expect(mockFlash).toHaveBeenCalledWith({
    message: "Your rider profile is not configured. Contact the administrator.",
  });
  expect(mockReplace).not.toHaveBeenCalled();
  await act(async () => {
    renderer.unmount();
  });
});
