import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  postJson: vi.fn(),
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: mocks.getItem,
    setItem: mocks.setItem,
    removeItem: mocks.removeItem,
  },
}));

vi.mock("../../lib/api", () => ({
  api: {
    postJson: mocks.postJson,
    getJson: vi.fn(),
    putJson: vi.fn(),
    deleteJson: vi.fn(),
  },
}));

import { postHealthSamples } from "./sync-client";

describe("health sync client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("skips POST /api/health/samples when auto-sync is enabled and there are no samples or deletions", async () => {
    mocks.getItem.mockResolvedValue("1");

    const result = await postHealthSamples({
      provider: "apple_healthkit",
      permissionPrompted: true,
      localToday: "2026-12-10",
      samples: [],
      deletedNativeIds: [],
    });

    expect(mocks.postJson).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ingestedCount: 0, deletedCount: 0 });
  });

  it("posts on initial setup before auto-sync is enabled even with zero samples", async () => {
    mocks.getItem.mockResolvedValue(null);
    mocks.postJson.mockResolvedValue({ ingestedCount: 0 });

    await postHealthSamples({
      provider: "apple_healthkit",
      permissionPrompted: true,
      localToday: "2026-12-10",
      samples: [],
      deletedNativeIds: [],
    });

    expect(mocks.postJson).toHaveBeenCalledTimes(1);
  });

  it("posts when deletedNativeIds or lastError are present", async () => {
    mocks.getItem.mockResolvedValue("1");
    mocks.postJson.mockResolvedValue({ deletedCount: 1 });

    await postHealthSamples({
      provider: "apple_healthkit",
      localToday: "2026-12-10",
      samples: [],
      deletedNativeIds: ["native-1"],
    });

    expect(mocks.postJson).toHaveBeenCalledTimes(1);
  });
});
