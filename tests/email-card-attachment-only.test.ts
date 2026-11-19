import { afterEach, describe, expect, it, vi } from "vitest";
import { composeInvitationEmail, composeReminderEmail } from "@/lib/email/composer";
import { sendViaBrevo } from "@/lib/email/providers/brevo";

const card = Buffer.from("fake-png");
const vars = {
  fullName: "Test Guest",
  eventName: "Test Event",
  eventDateTime: "10:00 20/11/2026",
  eventLocation: "Test Venue",
  ticketCode: "PCT-TEST01",
  ticketUrl: "https://example.com/t/PCT-TEST01",
};

describe("Invitation card email attachment", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("includes event info + minimalist attachment-only invitation PNG without inline image or 'Xem thiệp mời' CTA button", () => {
    const invitation = composeInvitationEmail(vars, card);

    expect(invitation.html).not.toContain("cid:invitation-preview");
    expect(invitation.html).not.toContain("<img");
    expect(invitation.html).not.toContain("Xem thiệp mời");
    expect(invitation.html).not.toContain(vars.ticketUrl);
    expect(invitation.text).not.toContain(vars.ticketUrl);
    expect(invitation.html).toContain(vars.eventName);
    expect(invitation.html).toContain(vars.eventDateTime);
    expect(invitation.html).toContain(vars.eventLocation);
    expect(invitation.html).toContain(vars.ticketCode);
    expect(invitation.html).toContain("Thiep-moi-PCT-TEST01.png");
    expect(invitation.attachments).toHaveLength(1);
    expect(invitation.attachments[0]).toMatchObject({
      filename: "Thiep-moi-PCT-TEST01.png",
      contentType: "image/png",
      disposition: "attachment",
    });
  });

  it("removes a legacy inline preview from a customized invitation body", () => {
    const invitation = composeInvitationEmail(
      vars,
      card,
      undefined,
      '<p>Hello</p><img src="cid:invitation-preview" alt="Invitation">'
    );

    expect(invitation.html).not.toContain("cid:invitation-preview");
    expect(invitation.attachments).toHaveLength(1);
  });

  it("keeps a reminder card as one attachment without inline preview", () => {
    const reminder = composeReminderEmail(vars, card);

    expect(reminder.html).not.toContain("cid:invitation-preview");
    expect(reminder.attachments).toHaveLength(1);
    expect(reminder.attachments[0].disposition).toBe("attachment");
  });

  it("sends the attachment-only HTML through Brevo without rewriting it", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ messageId: "test-message" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const invitation = composeInvitationEmail(vars, card);

    const result = await sendViaBrevo(
      {
        to: "guest@example.com",
        fromName: "Events",
        fromEmail: "events@example.com",
        subject: invitation.subject,
        html: invitation.html,
        text: invitation.text,
        attachments: invitation.attachments,
      },
      "test-api-key",
      "example.com"
    );

    expect(result.success).toBe(true);
    const [, request] = fetchMock.mock.calls[0];
    const payload = JSON.parse(request.body);
    expect(payload.attachment).toHaveLength(1);
    expect(payload.htmlContent).toBe(invitation.html);
    expect(payload.htmlContent).not.toContain("<img");
  });
});
