import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient, setOnUnauthorized, setTokenGetter } from "@tadaima/api";

const onUnauthorized = vi.fn();
let token: string | null;

/** Petición que el servidor contesta con 401; `whileWaiting` corre cuando ya se envió. */
function rejectedRequest(whileWaiting: () => void = () => {}): Promise<unknown> {
  return apiClient.get("/products", {
    adapter: config => {
      whileWaiting();
      const response = { status: 401, statusText: "", data: { message: "Unauthenticated." }, headers: {}, config };
      return Promise.reject(new AxiosError("401", AxiosError.ERR_BAD_REQUEST, config, null, response));
    },
  });
}

beforeEach(() => {
  token = "t-admin";
  setTokenGetter(() => token);
  setOnUnauthorized(onUnauthorized);
});
afterEach(() => {
  setTokenGetter(() => null);
  setOnUnauthorized(() => {});
  onUnauthorized.mockReset();
});

describe("401 del servidor", () => {
  it("avisa que la sesión ya no vale", async () => {
    await expect(rejectedRequest()).rejects.toMatchObject({ message: "Unauthenticated." });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("no avisa si la petición era de la cuenta anterior y ya entró otra", async () => {
    const request = rejectedRequest(() => { token = "t-gerente"; });

    await expect(request).rejects.toMatchObject({ message: "Unauthenticated." });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});
