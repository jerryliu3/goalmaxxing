import { expect, test, type Page } from "@playwright/test";

const ONBOARDING_DEMO_USER = {
  email: "dana@example.com",
  password: "password123",
};

const ONBOARDING_DEFAULT_GOAL_TITLES = [
  "Take a 10-minute walk",
  "Cook a new meal",
  "Invite your first teammate",
  "Climb the early levels",
] as const;

test.use({ storageState: { cookies: [], origins: [] } });

async function signIn(page: Page, emailAddress: string, passwordValue: string) {
  await page.goto("/login");

  const email = page.getByLabel("Email");
  const password = page.getByLabel("Password");
  await expect(async () => {
    await email.fill(emailAddress);
    await password.fill(passwordValue);
    await expect(email).toHaveValue(emailAddress);
    await expect(password).toHaveValue(passwordValue);
  }).toPass({ timeout: 15_000 });

  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/calendar/, { timeout: 15_000 });
}

test("seeded onboarding demo account exposes default goals and pending team invite", async ({
  page,
}) => {
  await signIn(page, ONBOARDING_DEMO_USER.email, ONBOARDING_DEMO_USER.password);

  const verification = await page.evaluate(async (expectedGoalTitles) => {
    const today = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const scopeMonth = today.slice(0, 7);

    const plannerResponse = await fetch(
      `/api/planner/context?scopeMonth=${scopeMonth}`
    );
    const plannerBody = (await plannerResponse.json()) as {
      goalTitles?: Record<string, string>;
    };

    const teamResponse = await fetch("/api/social/team");
    const teamBody = (await teamResponse.json()) as {
      items?: Array<{
        status: string;
        isIncoming: boolean;
      }>;
    };

    return {
      plannerStatus: plannerResponse.status,
      goalTitles: Object.values(plannerBody.goalTitles ?? {}),
      expectedGoalTitles,
      teamStatus: teamResponse.status,
      teamItems: teamBody.items ?? [],
    };
  }, [...ONBOARDING_DEFAULT_GOAL_TITLES]);

  expect(verification.plannerStatus).toBe(200);
  expect(
    verification.expectedGoalTitles.every((goalTitle) =>
      verification.goalTitles.includes(goalTitle)
    )
  ).toBe(true);

  expect(verification.teamStatus).toBe(200);
  expect(
    verification.teamItems.some(
      (item) => item.status === "pending" && item.isIncoming === true
    )
  ).toBe(true);
});
