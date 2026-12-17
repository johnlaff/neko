import { afterEach, describe, expect, it, vi } from "vitest";
import { getJson } from "../src/worker/google.ts";

const url = "https://sheets.googleapis.com/v4/spreadsheets/fake-sheet?fields=sheets";
const unavailable = () =>
  Response.json(
    {
      error: { code: 503, message: "The service is currently unavailable.", status: "UNAVAILABLE" },
    },
    { status: 503 },
  );

describe("Google reads", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("tries again when Google is unavailable for a moment", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(new Response("busy", { status: 429 }))
      .mockResolvedValueOnce(Response.json({ sheets: [] }));
    vi.stubGlobal("fetch", fetch);
    expect(await getJson(url, "token", [0, 0, 0])).toEqual({ sheets: [] });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("fails a real error at once", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 }));
    vi.stubGlobal("fetch", fetch);
    await expect(getJson(url, "token", [0, 0, 0])).rejects.toThrow("403 forbidden");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("gives up after the last try when Google stays down", async () => {
    const fetch = vi.fn().mockImplementation(async () => unavailable());
    vi.stubGlobal("fetch", fetch);
    await expect(getJson(url, "token", [0, 0, 0])).rejects.toThrow("503");
    expect(fetch).toHaveBeenCalledTimes(4);
  });
});
