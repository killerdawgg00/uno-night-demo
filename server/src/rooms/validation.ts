import { z } from 'zod';
import { CHAT_MAX, LABEL_MAX, NAME_MAX, REACTIONS, ROOM_CODE_LENGTH, type ClientEventName } from '@uno/shared';

const name = z
  .string()
  .transform((s) => s.replace(/[\u0000-\u001f\u007f]/g, '').trim())
  .pipe(z.string().min(1, 'Enter a name').max(NAME_MAX, `Names are at most ${NAME_MAX} characters`));
const label = z
  .string()
  .transform((s) => s.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1, 'Give the table a name').max(LABEL_MAX, `Table names are at most ${LABEL_MAX} characters`));
const code = z
  .string()
  .transform((s) => s.trim().toUpperCase())
  .pipe(z.string().length(ROOM_CODE_LENGTH, 'Room codes are 4 characters'));
const id = z.string().min(1).max(64);
const color = z.enum(['red', 'yellow', 'green', 'blue']);
const empty = z.unknown().optional();

export const settingsSchema = z
  .object({
    stacking: z.boolean(),
    drawUntilPlayable: z.boolean(),
    sevenZero: z.boolean(),
    jumpIn: z.boolean(),
    wild4Challenge: z.boolean(),
    turnTimerSec: z.union([z.literal(0), z.literal(15), z.literal(30), z.literal(60)]),
    targetScore: z.union([z.literal(0), z.literal(500)]),
  })
  .partial()
  .strict();

export const schemas = {
  'room:create': z.object({ name, label: label.optional() }),
  'room:label': z.object({ label }),
  'room:join': z.object({ code, name }),
  'room:rejoin': z.object({ code, playerId: id, token: z.string().min(1).max(128) }),
  'room:leave': empty,
  'room:kick': z.object({ playerId: id }),
  'room:settings': settingsSchema,
  'room:addBot': empty,
  'room:removeBot': z.object({ playerId: id }),
  'game:start': empty,
  'game:nextRound': empty,
  'game:playAgain': empty,
  'game:play': z.object({ cardId: id, chosenColor: color.optional(), swapTargetId: id.optional() }),
  'game:chooseColor': z.object({ color }),
  'game:draw': empty,
  'game:pass': empty,
  'game:uno': empty,
  'game:catch': z.object({ targetId: id }),
  'game:challenge': z.object({ accept: z.boolean() }),
  'game:jumpIn': z.object({ cardId: id }),
  'chat:send': z.object({ text: z.string().transform((s) => s.trim()).pipe(z.string().min(1).max(CHAT_MAX)) }),
  'react:send': z.object({ emoji: z.enum(REACTIONS) }),
} satisfies Record<ClientEventName, z.ZodTypeAny>;

export type Payload<E extends ClientEventName> = z.output<(typeof schemas)[E]>;
