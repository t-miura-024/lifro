import { bodyPartService, exerciseService } from '@/server/application/services'
import { z } from 'zod'
import { authed } from '../base'

/**
 * 部位紐付けの入力スキーマ。
 *
 * 部位は中間テーブルのため DB 制約では表現できず、API 入力検証とサービス層の
 * 二重で「部位1件以上・負荷割合の合計100%」を担保する。
 */
const exerciseBodyPartsSchema = z
  .array(
    z.object({
      bodyPartId: z.number().int().positive(),
      loadRatio: z.number().int().min(0).max(100),
    }),
  )
  .min(1, '部位は1件以上設定してください')
  .refine(
    (bodyParts) => bodyParts.reduce((sum, bodyPart) => sum + bodyPart.loadRatio, 0) === 100,
    { message: '負荷割合の合計は100%にしてください' },
  )

export const listBodyParts = authed.handler(async () => {
  return bodyPartService.getAllBodyParts()
})

export const listWithBodyParts = authed.handler(async ({ context }) => {
  return bodyPartService.getExercisesWithBodyParts(context.userId)
})

export const search = authed
  .input(z.object({ q: z.string().default('') }))
  .handler(async ({ context, input }) => {
    return exerciseService.searchExercises(context.userId, input.q)
  })

export const updateSortOrder = authed
  .input(
    z.object({
      exercises: z.array(
        z.object({
          id: z.number(),
          sortIndex: z.number(),
        }),
      ),
    }),
  )
  .handler(async ({ context, input }) => {
    await exerciseService.updateSortOrder(context.userId, input.exercises)
    return { success: true }
  })

export const list = authed.handler(async ({ context }) => {
  return exerciseService.getAllExercises(context.userId)
})

export const create = authed
  .input(
    z.object({
      name: z.string().min(1),
      supportsAssist: z.boolean(),
      bodyParts: exerciseBodyPartsSchema,
    }),
  )
  .handler(async ({ context, input }) => {
    return exerciseService.createExercise(
      context.userId,
      input.name,
      input.supportsAssist,
      input.bodyParts,
    )
  })

export const canDelete = authed
  .input(z.object({ id: z.coerce.number() }))
  .handler(async ({ context, input }) => {
    const canDelete = await exerciseService.canDelete(context.userId, input.id)
    return { canDelete }
  })

export const update = authed
  .input(
    z.object({
      id: z.coerce.number(),
      name: z.string().min(1),
      supportsAssist: z.boolean(),
      bodyParts: exerciseBodyPartsSchema,
    }),
  )
  .handler(async ({ context, input }) => {
    return exerciseService.updateExercise(
      context.userId,
      input.id,
      input.name,
      input.supportsAssist,
      input.bodyParts,
    )
  })

export const remove = authed
  .input(z.object({ id: z.coerce.number() }))
  .handler(async ({ context, input }) => {
    await exerciseService.deleteExercise(context.userId, input.id)
    return { success: true }
  })

export const exercisesRouter = {
  listBodyParts,
  listWithBodyParts,
  search,
  updateSortOrder,
  list,
  create,
  canDelete,
  update,
  remove,
}
