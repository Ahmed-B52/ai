import { openai } from '@ai-sdk/openai';
import { isValidChatId, saveChat } from '@util/chat-store';
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from 'ai';
export async function POST(req: Request) {
  const { id: chatId, messages }: { id?: unknown; messages: UIMessage[] } =
    (await req.json().catch(() => null)) ?? {};

  if (!isValidChatId(chatId)) {
    return new Response('Invalid chat ID', { status: 400 });
  }

  const result = streamText({
    model: openai('gpt-4o-mini'),
    messages: await convertToModelMessages(messages),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: messages,
      messageMetadata: ({ part }) => {
        if (part.type === 'start') {
          return { createdAt: Date.now() };
        }
      },
      onFinish: ({ messages }) => {
        saveChat({ chatId, messages });
      },
    }),
  });
}
