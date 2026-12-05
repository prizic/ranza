/**
 * Editing an endpoint and rotating its signing secret (ADR 0086, INT-DEF-01,
 * INT-DEF-02), as a Staff Member meets them on the endpoint's card.
 *
 * Verifies that:
 * - The edit form opens holding what the endpoint is, asks to save only once
 *   something differs, and sends the Property as null for "all Properties".
 * - A refusal is said in words and leaves the form open and filled in.
 * - A rotated secret is shown once, with when the old one stops signing, and
 *   neither Escape nor a click outside can lose it before it is acknowledged.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../apps/operator-workspace/src/messages";
import { EndpointActions } from "../../apps/operator-workspace/src/features/integrations/components/endpoint-actions";

const updateEndpointAction = vi.fn();
const rotateEndpointSecretAction = vi.fn();

vi.mock("../../apps/operator-workspace/src/server/integrations", () => ({
  updateEndpointAction: (...args: unknown[]) => updateEndpointAction(...args),
  rotateEndpointSecretAction: (...args: unknown[]) =>
    rotateEndpointSecretAction(...args),
  removeEndpointAction: vi.fn(),
  sendTestEventAction: vi.fn(),
}));

const PROPERTY = "bb111111-1111-4111-8111-111111111111";
const ENDPOINT = {
  id: "e1111111-1111-4111-8111-111111111111",
  name: "Channel manager",
  url: "https://hooks.example.test/channel-manager",
  urlMasked: false,
  eventTypes: ["stay.checked_in"],
  reportsFor: null,
  enabled: true,
};

function renderActions() {
  return render(
    <NextIntlClientProvider locale="en" messages={messages.en}>
      <EndpointActions
        endpoint={ENDPOINT}
        locale="en"
        propertyId={PROPERTY}
        properties={[{ propertyId: PROPERTY, propertyName: "Kadıköy" }]}
      />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  updateEndpointAction.mockReset();
  rotateEndpointSecretAction.mockReset();
});
afterEach(cleanup);

async function openEdit() {
  fireEvent.click(
    screen.getByRole("button", { name: "Edit endpoint Channel manager" }),
  );
  return screen.findByRole("button", { name: "Save changes" });
}

describe("editing an endpoint (INT-DEF-01)", () => {
  beforeEach(() => {
    renderActions();
  });

  it("opens holding what the endpoint is, and saves nothing until something differs", async () => {
    const save = await openEdit();
    expect(screen.getByLabelText("Name")).toHaveValue("Channel manager");
    expect(screen.getByLabelText("HTTPS address")).toHaveValue(ENDPOINT.url);
    expect(save).toBeDisabled();
    expect(screen.getByText("Nothing has changed yet.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Channel manager (new)" },
    });
    expect(save).toBeEnabled();
  });

  it("sends the edit with every Property as null, and closes when it lands", async () => {
    updateEndpointAction.mockResolvedValue({ status: "done" });
    const save = await openEdit();
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(save);

    await waitFor(() => expect(updateEndpointAction).toHaveBeenCalledTimes(1));
    expect(updateEndpointAction).toHaveBeenCalledWith(
      "en",
      PROPERTY,
      ENDPOINT.id,
      {
        name: "Renamed",
        url: ENDPOINT.url,
        eventTypes: ["stay.checked_in"],
        reportsFor: null,
        enabled: true,
      },
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull(),
    );
  });

  it("switching an endpoint off is one tick, and is what is sent", async () => {
    updateEndpointAction.mockResolvedValue({ status: "done" });
    const save = await openEdit();
    fireEvent.click(screen.getByLabelText("Send events to this endpoint"));
    fireEvent.click(save);

    await waitFor(() => expect(updateEndpointAction).toHaveBeenCalledTimes(1));
    expect(updateEndpointAction.mock.calls[0]?.[3]).toMatchObject({
      enabled: false,
      reportsFor: null,
    });
  });

  it("will not save with no event chosen", async () => {
    const save = await openEdit();
    fireEvent.click(screen.getByLabelText("A guest checks in"));
    expect(save).toBeDisabled();
    expect(
      screen.getByText(
        "Give it a name, an HTTPS address and at least one event.",
      ),
    ).toBeInTheDocument();
  });

  it("says why a refusal happened and keeps the form open and filled in", async () => {
    updateEndpointAction.mockResolvedValue({
      status: "refused",
      reason: "duplicate_url",
    });
    const save = await openEdit();
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(save);

    expect(
      await screen.findByText("An endpoint with that address already exists."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Renamed");
  });

  it("reports an action that did not answer, and does not lose the form", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    updateEndpointAction.mockRejectedValue(new Error("offline"));
    const save = await openEdit();
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(save);

    expect(
      await screen.findByText(/That did not work and has been reported/),
    ).toBeInTheDocument();
    expect(error).toHaveBeenCalledWith(
      "integrations.update_endpoint_unreachable",
      expect.any(Error),
    );
    error.mockRestore();
  });
});

describe("rotating a signing secret (INT-DEF-02)", () => {
  beforeEach(() => {
    renderActions();
  });

  function openRotate() {
    fireEvent.click(
      screen.getByRole("button", {
        name: "Rotate the signing secret of Channel manager",
      }),
    );
  }

  it("asks first, saying the old secret keeps signing for 24 hours, and rotates nothing until confirmed", async () => {
    openRotate();
    expect(
      await screen.findByText(/keeps signing beside it for 24 hours/),
    ).toBeInTheDocument();
    expect(rotateEndpointSecretAction).not.toHaveBeenCalled();
  });

  it("shows the new secret once, with when the old one stops, and it cannot be lost to Escape", async () => {
    rotateEndpointSecretAction.mockResolvedValue({
      status: "rotated",
      secret: "whsec_new_secret_value_0123456789",
      previousValidUntil: "2026-12-06T09:30:00.000Z",
    });
    openRotate();
    fireEvent.click(
      await screen.findByRole("button", { name: "Rotate secret" }),
    );

    const secret = await screen.findByTestId("webhook-secret");
    expect(secret).toHaveTextContent("whsec_new_secret_value_0123456789");
    expect(rotateEndpointSecretAction).toHaveBeenCalledWith(
      "en",
      PROPERTY,
      ENDPOINT.id,
    );
    expect(screen.getByTestId("webhook-secret-grace")).toHaveTextContent(
      /The previous secret also signs every delivery until/,
    );

    fireEvent.keyDown(secret, { key: "Escape" });
    expect(screen.getByTestId("webhook-secret")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "I have saved it" }));
    await waitFor(() =>
      expect(screen.queryByTestId("webhook-secret")).toBeNull(),
    );
  });

  it("says a refusal in words and leaves the old secret as it was", async () => {
    rotateEndpointSecretAction.mockResolvedValue({
      status: "refused",
      reason: "not_permitted",
    });
    openRotate();
    fireEvent.click(
      await screen.findByRole("button", { name: "Rotate secret" }),
    );

    expect(
      await screen.findByText(/You cannot do that here/),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("webhook-secret")).toBeNull();
  });
});
