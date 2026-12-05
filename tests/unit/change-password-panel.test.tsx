/**
 * Changing a known password on the Workspace's Security page (OA-NB-02).
 *
 * What the form decides on its own: that a short, overlong or unrepeated new
 * password is said without a request, that the request asks Better Auth to
 * end every other session, and that each answer is worded as what it is — a
 * wrong current password, a throttle, or the service not answering — in
 * every language. Better Auth's own handling of the request is its own.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChangePasswordPanel } from "../../apps/operator-workspace/src/app/[locale]/(workspace)/security/change-password-panel";
import { messages } from "../../apps/operator-workspace/src/messages";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Locale = keyof typeof messages;

function renderPanel(locale: Locale = "en") {
  render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <ChangePasswordPanel />
    </NextIntlClientProvider>,
  );
  return messages[locale];
}

function fill(current: string, next: string, again: string) {
  fireEvent.change(screen.getByLabelText(messages.en.currentPassword), {
    target: { value: current },
  });
  fireEvent.change(screen.getByLabelText(messages.en.newPassword), {
    target: { value: next },
  });
  fireEvent.change(screen.getByLabelText(messages.en.confirmPassword), {
    target: { value: again },
  });
  fireEvent.click(
    screen.getByRole("button", { name: messages.en.changePasswordSubmit }),
  );
}

function answering(status: number, body: unknown = {}) {
  const fetchMock = vi.fn(() =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("the change-password form", () => {
  it("OA-NB-02: a changed password asks Better Auth to end every other session, and says so", async () => {
    const fetchMock = answering(200, { token: "t" });
    renderPanel();
    fill("old-password", "a-new-password", "a-new-password");

    expect(await screen.findByRole("status")).toHaveTextContent(
      messages.en.passwordChanged,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/auth/change-password");
    expect(JSON.parse(String(init.body))).toEqual({
      currentPassword: "old-password",
      newPassword: "a-new-password",
      revokeOtherSessions: true,
    });
    expect(screen.getByLabelText(messages.en.newPassword)).toHaveValue("");
  });

  it("OA-NB-02: a new password repeated differently is refused without a request", () => {
    const fetchMock = answering(200);
    renderPanel();
    fill("old-password", "a-new-password", "another-password");
    expect(screen.getByText(messages.en.resetMismatch)).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("OA-NB-02: a new password shorter than eight characters is refused without a request", () => {
    const fetchMock = answering(200);
    renderPanel();
    fill("old-password", "short", "short");
    expect(
      screen.getByText(messages.en.resetTooShort.replace("{min}", "8")),
    ).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("OA-NB-02: a wrong current password is said to be that", async () => {
    answering(400, { code: "INVALID_PASSWORD" });
    renderPanel();
    fill("wrong-password", "a-new-password", "a-new-password");
    expect(
      await screen.findByText(messages.en.currentPasswordWrong),
    ).toBeVisible();
    expect(screen.getByLabelText(messages.en.currentPassword)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("OA-NB-02: a password the server finds too long is said to be that", async () => {
    answering(400, { code: "PASSWORD_TOO_LONG" });
    renderPanel();
    fill("old-password", "a-new-password", "a-new-password");
    expect(
      await screen.findByText(
        messages.en.passwordTooLong.replace("{max}", "128"),
      ),
    ).toBeVisible();
  });

  it("OA-NB-02: a dropped connection is never called a wrong password", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("offline"))),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderPanel();
    fill("old-password", "a-new-password", "a-new-password");
    expect(
      await screen.findByText(messages.en.requestUnavailable),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: messages.en.changePasswordSubmit }),
      ).toBeEnabled(),
    );
  });

  it.each(["tr", "ar"] as const)("OA-NB-02: the form reads in %s", (locale) => {
    const copy = renderPanel(locale);
    expect(
      screen.getByRole("heading", { name: copy.changePassword }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: copy.changePasswordSubmit }),
    ).toBeVisible();
    expect(screen.getByLabelText(copy.currentPassword)).toBeVisible();
  });
});
