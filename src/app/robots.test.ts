import { describe, expect, it } from "vitest";
import robots from "./robots";

describe("robots", () => {
  it("disallows private, API, and high-cardinality routes while allowing marketing and public profiles", () => {
    const config = robots();
    const rules = Array.isArray(config.rules) ? config.rules : [config.rules];
    const wildcard = rules.find((rule) => rule.userAgent === "*");

    expect(wildcard?.allow).toEqual([
      "/",
      "/login",
      "/signup",
      "/privacy",
      "/terms",
      "/developers",
      "/user/",
    ]);
    expect(wildcard?.disallow).toEqual(
      expect.arrayContaining([
        "/api/",
        "/admin/",
        "/calendar",
        "/social",
        "/demo",
        "/ux",
        "/brand-icon",
      ])
    );

    const gptBot = rules.find((rule) => rule.userAgent === "GPTBot");
    expect(gptBot?.disallow).toEqual(["/"]);
  });
});
