import { z } from "zod";
export const questionSchema = z.object({
  id: z.string().uuid(),
  order: z.number().int().nonnegative(),
  content: z.string().trim().min(1).max(2000),
  type: z.string().trim().max(80).optional(),
});
export const questionsSchema = z
  .array(questionSchema)
  .min(1)
  .max(150)
  .refine((q) => new Set(q.map((x) => x.id)).size === q.length);
export const setupSchema = z
  .object({
    client_number: z.string().trim().min(1).max(100),
    questions: questionsSchema,
    step_count: z.number().int().min(11).max(160),
  })
  .refine((v) => v.step_count >= v.questions.length + 10);
