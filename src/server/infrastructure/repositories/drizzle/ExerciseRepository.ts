import type { Exercise } from '@/server/domain/entities'
import type {
  ExerciseBodyPartInput,
  ExerciseSortOrderInput,
  IExerciseRepository,
} from '@/server/domain/repositories'
import { type SQL, and, asc, eq, max, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import { db } from '../../database/drizzle/client'
import { exerciseBodyParts, exercises, sets } from '../../database/drizzle/schema'
import { toISOString } from './helper'
import { bulkUpdateSortOrder } from './sort-order-helper'

type ExerciseRow = typeof exercises.$inferSelect

/** LIKEパターンの特殊文字（\, %, _）をエスケープする */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

function toExercise(row: ExerciseRow): Exercise {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    sortIndex: row.sortIndex,
    supportsAssist: row.supportsAssist,
    createdAt: toISOString(row.createdAt),
    updatedAt: toISOString(row.updatedAt),
  }
}

/** D1 の1文あたり bound parameter 上限（100）を避けるための1文あたりの行数（5カラム/行） */
const BODY_PARTS_PER_STATEMENT = 18

function insertBodyParts(
  exerciseId: number | SQL<number>,
  bodyParts: ExerciseBodyPartInput[],
  now: Date,
): BatchItem<'sqlite'>[] {
  const statements: BatchItem<'sqlite'>[] = []
  for (let i = 0; i < bodyParts.length; i += BODY_PARTS_PER_STATEMENT) {
    const chunk = bodyParts.slice(i, i + BODY_PARTS_PER_STATEMENT)
    statements.push(
      db.insert(exerciseBodyParts).values(
        chunk.map((bodyPart) => ({
          exerciseId,
          bodyPartId: bodyPart.bodyPartId,
          loadRatio: bodyPart.loadRatio,
          createdAt: now,
          updatedAt: now,
        })),
      ),
    )
  }
  return statements
}

export class DrizzleExerciseRepository implements IExerciseRepository {
  async findAllByUserId(userId: number): Promise<Exercise[]> {
    const rows = await db
      .select()
      .from(exercises)
      .where(eq(exercises.userId, userId))
      .orderBy(asc(exercises.sortIndex))

    return rows.map(toExercise)
  }

  async searchByName(userId: number, query: string): Promise<Exercise[]> {
    const pattern = `%${escapeLikePattern(query)}%`
    const rows = await db
      .select()
      .from(exercises)
      .where(
        and(eq(exercises.userId, userId), sql`${exercises.name} COLLATE NOCASE LIKE ${pattern} ESCAPE '\\'`),
      )
      .orderBy(asc(exercises.sortIndex))

    return rows.map(toExercise)
  }

  async create(
    userId: number,
    name: string,
    supportsAssist: boolean,
    bodyParts: ExerciseBodyPartInput[],
  ): Promise<Exercise> {
    // 現在の最大sortIndexを取得
    const maxRows = await db
      .select({ value: max(exercises.sortIndex) })
      .from(exercises)
      .where(eq(exercises.userId, userId))
    const nextSortIndex = (maxRows[0]?.value ?? -1) + 1

    // D1 は BEGIN/SAVEPOINT を拒否するため db.batch で種目と部位紐付けを一体化する。
    // 2文目以降の exercise_id は1文目の結果を待てないため、同一ユーザーの最新行を
    // 参照するサブクエリで補う（RoutineRepository と同じ方式）。
    const now = new Date()
    const exerciseIdRef = sql<number>`(SELECT id FROM exercises WHERE user_id = ${userId} ORDER BY id DESC LIMIT 1)`
    const insertExercise = db
      .insert(exercises)
      .values({
        userId,
        name,
        sortIndex: nextSortIndex,
        supportsAssist,
        updatedAt: now,
      })
      .returning()

    const statements = [
      insertExercise,
      ...insertBodyParts(exerciseIdRef, bodyParts, now),
    ] as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]
    const [[exercise]] = await db.batch(statements)

    if (!exercise) throw new Error('Failed to create exercise')

    return toExercise(exercise)
  }

  async update(
    userId: number,
    exerciseId: number,
    name: string,
    supportsAssist: boolean,
    bodyParts: ExerciseBodyPartInput[],
  ): Promise<Exercise> {
    // 所有者チェック（非所有の種目の部位紐付けを消さないため、バッチ前に確認する）
    const ownedRows = await db
      .select({ id: exercises.id })
      .from(exercises)
      .where(and(eq(exercises.id, exerciseId), eq(exercises.userId, userId)))
      .limit(1)
    if (ownedRows.length === 0) {
      throw new Error('Exercise not found or not owned by user')
    }

    // 種目本体の更新と部位紐付けの全置換を同一バッチで行う（失敗時は全部ロールバック）
    const now = new Date()
    const updateExercise = db
      .update(exercises)
      .set({ name, supportsAssist, updatedAt: now })
      .where(and(eq(exercises.id, exerciseId), eq(exercises.userId, userId)))
      .returning()
    const deleteExisting = db
      .delete(exerciseBodyParts)
      .where(eq(exerciseBodyParts.exerciseId, exerciseId))

    const statements = [
      updateExercise,
      deleteExisting,
      ...insertBodyParts(exerciseId, bodyParts, now),
    ] as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]
    const [[exercise]] = await db.batch(statements)

    if (!exercise) {
      throw new Error('Exercise not found or not owned by user')
    }

    return toExercise(exercise)
  }

  async updateSortOrder(userId: number, exercisesInput: ExerciseSortOrderInput[]): Promise<void> {
    await bulkUpdateSortOrder(
      db,
      'exercises',
      userId,
      exercisesInput,
    )
  }

  async delete(userId: number, exerciseId: number): Promise<void> {
    const [deleted] = await db
      .delete(exercises)
      .where(and(eq(exercises.id, exerciseId), eq(exercises.userId, userId)))
      .returning({ id: exercises.id })

    if (!deleted) {
      throw new Error('Exercise not found or not owned by user')
    }
  }

  async hasRelatedSets(userId: number, exerciseId: number): Promise<boolean> {
    const rows = await db
      .select({ id: sets.id })
      .from(sets)
      .where(and(eq(sets.exerciseId, exerciseId), eq(sets.userId, userId)))
      .limit(1)
    return rows.length > 0
  }
}

// シングルトンインスタンス
export const exerciseRepository = new DrizzleExerciseRepository()
