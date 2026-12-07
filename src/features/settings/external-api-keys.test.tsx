import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExternalApiKeys } from "./external-api-keys";

const mocks = vi.hoisted(() => ({
  getJson: vi.fn(),
  postJson: vi.fn(),
  deleteJson: vi.fn(),
}));

vi.mock("@/lib/api/client", () => ({
  getJson: mocks.getJson,
  postJson: mocks.postJson,
  deleteJson: mocks.deleteJson,
}));
vi.mock("@/lib/observability/report-error", () => ({
  reportError: vi.fn(),
}));

const keyId = "22222222-2222-4222-8222-222222222222";

describe("ExternalApiKeys", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads, creates with one-time token reveal, and revokes personal API keys", async () => {
    mocks.getJson.mockResolvedValueOnce({ keys: [] });
    mocks.postJson.mockResolvedValueOnce({
      key: {
        id: keyId,
        name: "Instinct",
        keyPrefix: "gmx_pat_abcd12",
        createdAt: "2026-10-14T00:00:00Z",
        lastUsedAt: null,
        expiresAt: null,
      },
      token: `gmx_pat_${"a".repeat(32)}`,
    });
    mocks.deleteJson.mockResolvedValueOnce({ revoked: true, keyId });

    const user = userEvent.setup();
    render(<ExternalApiKeys />);

    expect(await screen.findByText("No personal API keys yet.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("API key name"), "Instinct");
    await user.click(screen.getByRole("button", { name: "Create API key" }));

    expect(await screen.findByText(/Copy your personal API key now/)).toBeInTheDocument();
    expect(screen.getByText(`gmx_pat_${"a".repeat(32)}`)).toBeInTheDocument();
    expect(screen.getByText("Instinct")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Revoke" }));
    await waitFor(() => {
      expect(screen.queryByText("Instinct")).toBeNull();
    });
    expect(mocks.deleteJson).toHaveBeenCalledWith(`/api/integrations/external-api-keys/${keyId}`);
  });
});
