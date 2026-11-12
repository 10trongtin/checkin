import { SendEmailOptions, SendEmailResult } from "../types";

export interface MockSentEmail extends SendEmailOptions {
  sentAt: Date;
  messageId: string;
}

const mockInbox: MockSentEmail[] = [];

export function getMockInbox(): MockSentEmail[] {
  return [...mockInbox];
}

export function clearMockInbox(): void {
  mockInbox.length = 0;
}

export async function sendViaMock(
  options: SendEmailOptions,
  fromDomain: string
): Promise<SendEmailResult> {
  const messageId = `mock-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

  mockInbox.push({
    ...options,
    sentAt: new Date(),
    messageId,
  });

  return {
    success: true,
    messageId,
    provider: "MOCK",
    fromDomain,
  };
}
