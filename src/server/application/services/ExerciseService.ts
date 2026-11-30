import type { Exercise } from '@/server/domain/entities'
import type {
  ExerciseBodyPartInput,
  ExerciseSortOrderInput,
  IExerciseRepository,
} from '@/server/domain/repositories'
import { exerciseRepository } from '@/server/infrastructure/repositories/drizzle'

/**
 * 部位紐付けの必須条件を検証する。
 *
 * 部位は中間テーブルのため DB 制約では表現できず、API 入力検証と本サービス層の
 * 二重で担保する（部位1件以上・負荷割合の合計100%）。
 */
function assertValidBodyParts(bodyParts: ExerciseBodyPartInput[]): void {
  if (bodyParts.length === 0) {
    throw new Error('部位は1件以上設定してください')
  }
  const totalRatio = bodyParts.reduce((sum, bodyPart) => sum + bodyPart.loadRatio, 0)
  if (totalRatio !== 100) {
    throw new Error('負荷割合の合計は100%にしてください')
  }
}

export class ExerciseService {
  constructor(private repository: IExerciseRepository = exerciseRepository) {}

  /**
   * ユーザーの全種目を取得（sortIndex順）
   */
  async getAllExercises(userId: number): Promise<Exercise[]> {
    return this.repository.findAllByUserId(userId)
  }

  /**
   * 種目名で検索
   */
  async searchExercises(userId: number, query: string): Promise<Exercise[]> {
    if (!query.trim()) {
      return this.getAllExercises(userId)
    }
    return this.repository.searchByName(userId, query)
  }

  /**
   * 種目を作成
   */
  async createExercise(
    userId: number,
    name: string,
    supportsAssist: boolean,
    bodyParts: ExerciseBodyPartInput[],
  ): Promise<Exercise> {
    const trimmedName = name.trim()
    if (!trimmedName) {
      throw new Error('種目名は必須です')
    }
    assertValidBodyParts(bodyParts)
    const result = await this.repository.create(userId, trimmedName, supportsAssist, bodyParts)
    return result
  }

  /**
   * 種目名・アシスト対応設定・部位紐付けを更新
   */
  async updateExercise(
    userId: number,
    exerciseId: number,
    name: string,
    supportsAssist: boolean,
    bodyParts: ExerciseBodyPartInput[],
  ): Promise<Exercise> {
    const trimmedName = name.trim()
    if (!trimmedName) {
      throw new Error('種目名は必須です')
    }
    assertValidBodyParts(bodyParts)
    const result = await this.repository.update(
      userId,
      exerciseId,
      trimmedName,
      supportsAssist,
      bodyParts,
    )
    return result
  }

  /**
   * 種目の並び順を更新
   */
  async updateSortOrder(userId: number, exercises: ExerciseSortOrderInput[]): Promise<void> {
    await this.repository.updateSortOrder(userId, exercises)
  }

  /**
   * 種目を削除可能かチェック
   * @returns true: 削除可能, false: セットが紐づいているため削除不可
   */
  async canDelete(userId: number, exerciseId: number): Promise<boolean> {
    const hasRelatedSets = await this.repository.hasRelatedSets(userId, exerciseId)
    return !hasRelatedSets
  }

  /**
   * 種目を削除
   */
  async deleteExercise(userId: number, exerciseId: number): Promise<void> {
    await this.repository.delete(userId, exerciseId)
  }
}

// シングルトンインスタンス
export const exerciseService = new ExerciseService()
