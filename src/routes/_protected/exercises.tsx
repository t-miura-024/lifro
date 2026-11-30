import {
  EMPTY_EXERCISE_FORM_VALUES,
  type ExerciseFormValues,
  ExerciseFormDialog,
} from '@/components/ui/exercise-form-dialog'
import { orpc } from '@/lib/orpc-client'
import { queryKeys, refreshExercisesCache } from '@/lib/query-keys'
import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import EditIcon from '@mui/icons-material/Edit'
import {
  Alert,
  Backdrop,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Skeleton,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { memo, useCallback, useMemo, useState, useTransition } from 'react'

/** コンポーネントで使用する種目の型 */
type ExerciseItem = {
  id: number
  name: string
  supportsAssist: boolean
  bodyParts?: Array<{
    bodyPartId: number
    loadRatio: number
    bodyPart?: {
      category: string
      name: string
    }
  }>
}

type SortableExerciseItemProps<T extends ExerciseItem> = {
  exercise: T
  onEdit: (exercise: T) => void
  onDelete: (exercise: T) => void
}

/** 部位カテゴリの表示名 */
const categoryLabels: Record<string, string> = {
  CHEST: '胸',
  BACK: '背中',
  SHOULDER: '肩',
  ARM: '腕',
  ABS: '腹筋',
  LEG: '脚',
}

/** 部位カテゴリの色定義 */
const categoryColors: Record<string, { bg: string; text: string }> = {
  CHEST: { bg: '#c17b7b', text: '#fff' }, // くすみ赤
  BACK: { bg: '#7b9fc1', text: '#fff' }, // くすみ青
  SHOULDER: { bg: '#c9a66b', text: '#fff' }, // くすみオレンジ
  ARM: { bg: '#9b7bb5', text: '#fff' }, // くすみ紫
  ABS: { bg: '#7bab7e', text: '#fff' }, // くすみ緑
  LEG: { bg: '#b57b8e', text: '#fff' }, // くすみピンク
}

function SortableExerciseItemInner<T extends ExerciseItem>({
  exercise,
  onEdit,
  onDelete,
}: SortableExerciseItemProps<T>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: exercise.id,
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  // 部位表示用のチップを生成（カテゴリバッジ付き）
  const bodyPartChips = exercise.bodyParts?.map((bp) => {
    const category = bp.bodyPart?.category ?? ''
    const categoryLabel = categoryLabels[category] ?? ''
    const colors = categoryColors[category] ?? { bg: '#f5f5f5', text: '#616161' }
    const partName = bp.bodyPart?.name ?? String(bp.bodyPartId)

    return (
      <Chip
        key={bp.bodyPartId}
        size="small"
        sx={{
          fontSize: '0.7rem',
          height: 22,
          backgroundColor: colors.bg,
          color: colors.text,
          '& .MuiChip-label': {
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
          },
        }}
        label={
          <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Box
              component="span"
              sx={{
                fontWeight: 600,
                borderRight: '1px solid rgba(255,255,255,0.4)',
                pr: 0.5,
                mr: 0.25,
              }}
            >
              {categoryLabel}
            </Box>
            <Box component="span">
              {partName} {bp.loadRatio}%
            </Box>
          </Box>
        }
      />
    )
  })

  return (
    <TableRow ref={setNodeRef} style={style}>
      <TableCell sx={{ width: 48, p: 1 }}>
        <IconButton
          size="small"
          {...attributes}
          {...listeners}
          sx={{ cursor: 'grab', touchAction: 'none' }}
          aria-label="ドラッグして並び替え"
        >
          <DragIndicatorIcon />
        </IconButton>
      </TableCell>
      <TableCell>
        <Stack spacing={0.5}>
          <Typography>{exercise.name}</Typography>
          {exercise.bodyParts && exercise.bodyParts.length > 0 && (
            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
              {bodyPartChips}
            </Stack>
          )}
        </Stack>
      </TableCell>
      <TableCell sx={{ width: 48, p: 1 }}>
        <IconButton size="small" onClick={() => onEdit(exercise)} aria-label="編集">
          <EditIcon fontSize="small" />
        </IconButton>
      </TableCell>
      <TableCell sx={{ width: 48, p: 1 }}>
        <IconButton size="small" onClick={() => onDelete(exercise)} aria-label="削除">
          <DeleteIcon fontSize="small" />
        </IconButton>
      </TableCell>
    </TableRow>
  )
}

// ジェネリックコンポーネントをmemoで包む
const SortableExerciseItem = memo(SortableExerciseItemInner) as typeof SortableExerciseItemInner

/** APIレスポンスから推論された種目型 */
type ExerciseWithBodyParts = Awaited<ReturnType<typeof orpc.exercises.listWithBodyParts>>[number]

/** 空配列の安定参照（クエリ未取得時の既定値） */
const EMPTY_EXERCISES: ExerciseWithBodyParts[] = []

/** カテゴリの表示順 */
const categoryOrder = ['CHEST', 'BACK', 'SHOULDER', 'ARM', 'ABS', 'LEG']

function ExerciseList() {
  const queryClient = useQueryClient()
  const { data: exercises = EMPTY_EXERCISES, isPending: isInitialLoading } = useQuery({
    queryKey: queryKeys.exercises.withBodyParts,
    queryFn: () => orpc.exercises.listWithBodyParts(),
  })
  const [isPending, startTransition] = useTransition()
  const [isSorting, setIsSorting] = useState(false)

  // ダイアログ状態
  const [formDialogOpen, setFormDialogOpen] = useState(false)
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create')
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [selectedExercise, setSelectedExercise] = useState<ExerciseWithBodyParts | null>(null)

  // エラー表示
  const [errorSnackbar, setErrorSnackbar] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  // カテゴリでグループ化
  const groupedExercises = useMemo(() => {
    const groups: Record<string, ExerciseWithBodyParts[]> = {}

    // まず未分類グループを初期化
    groups.UNCATEGORIZED = []

    // カテゴリ順にグループを初期化
    for (const category of categoryOrder) {
      groups[category] = []
    }

    // 種目をグループに振り分け
    for (const exercise of exercises) {
      const category = exercise.primaryCategory || 'UNCATEGORIZED'
      if (!groups[category]) {
        groups[category] = []
      }
      groups[category].push(exercise)
    }

    return groups
  }, [exercises])

  // ドラッグ終了時の処理（同一カテゴリ内のみ許可）
  const handleDragEnd = (event: DragEndEvent, categoryExercises: ExerciseWithBodyParts[]) => {
    const { active, over } = event

    if (!over || active.id === over.id) return

    const oldIndex = categoryExercises.findIndex((item) => item.id === active.id)
    const newIndex = categoryExercises.findIndex((item) => item.id === over.id)

    if (oldIndex === -1 || newIndex === -1) return

    const newItems = arrayMove(categoryExercises, oldIndex, newIndex)

    // クライアントキャッシュを即座に更新（楽観更新）
    queryClient.setQueryData<ExerciseWithBodyParts[]>(
      queryKeys.exercises.withBodyParts,
      (prev = []) => {
        const updated = [...prev]
        for (let i = 0; i < newItems.length; i++) {
          const exerciseIndex = updated.findIndex((e) => e.id === newItems[i].id)
          if (exerciseIndex !== -1) {
            updated[exerciseIndex] = { ...updated[exerciseIndex], sortIndex: i }
          }
        }
        return updated
      },
    )

    // 変更されたアイテムのみを抽出して並び順を保存
    const minIndex = Math.min(oldIndex, newIndex)
    const maxIndex = Math.max(oldIndex, newIndex)
    const changedItems = newItems
      .slice(minIndex, maxIndex + 1)
      .map((item, i) => ({ id: item.id, sortIndex: minIndex + i }))

    setIsSorting(true)
    startTransition(async () => {
      try {
        await orpc.exercises.updateSortOrder(changedItems)
      } catch (error) {
        // 失敗時はサーバーの正しい順序へ戻す（楽観更新のロールバック）
        await refreshExercisesCache(queryClient)
        console.error('[exercises] updateSortOrder failed', error)
      } finally {
        setIsSorting(false)
      }
    })
  }

  // 新規作成
  const handleCreate = () => {
    setFormMode('create')
    setSelectedExercise(null)
    setFormDialogOpen(true)
  }

  // 編集
  const handleEdit = useCallback((exercise: ExerciseWithBodyParts) => {
    setFormMode('edit')
    setSelectedExercise(exercise)
    setFormDialogOpen(true)
  }, [])

  const formInitialValues = useMemo<ExerciseFormValues>(() => {
    if (formMode === 'edit' && selectedExercise) {
      return {
        name: selectedExercise.name,
        supportsAssist: selectedExercise.supportsAssist,
        bodyParts: selectedExercise.bodyParts.map((bodyPart) => ({
          bodyPartId: bodyPart.bodyPartId,
          loadRatio: bodyPart.loadRatio,
        })),
      }
    }
    return EMPTY_EXERCISE_FORM_VALUES
  }, [formMode, selectedExercise])

  // 作成・編集の保存（名前・アシスト・部位を1リクエストで保存）
  const handleFormSubmit = async (values: ExerciseFormValues) => {
    if (formMode === 'create') {
      await orpc.exercises.create(values.name, values.supportsAssist, values.bodyParts)
    } else {
      if (!selectedExercise) throw new Error('編集対象の種目がありません')
      await orpc.exercises.update(
        selectedExercise.id,
        values.name,
        values.supportsAssist,
        values.bodyParts,
      )
    }

    // 種目系（＋記録・統計系）のキャッシュを更新する（再取得の完了は待たない）
    void refreshExercisesCache(queryClient)
    setFormDialogOpen(false)
    setSelectedExercise(null)
  }

  // 削除
  const handleDelete = useCallback((exercise: ExerciseWithBodyParts) => {
    setSelectedExercise(exercise)
    setDeleteDialogOpen(true)
  }, [])

  const handleDeleteConfirm = () => {
    if (!selectedExercise) return

    startTransition(async () => {
      const { canDelete } = await orpc.exercises.canDelete(selectedExercise.id)
      if (!canDelete) {
        setErrorSnackbar('この種目にはトレーニング記録が存在するため削除できません')
        setDeleteDialogOpen(false)
        setSelectedExercise(null)
        return
      }

      await orpc.exercises.remove(selectedExercise.id)
      // 種目系（＋記録・統計系）のキャッシュを更新する（再取得の完了は待たない）
      void refreshExercisesCache(queryClient)
      setDeleteDialogOpen(false)
      setSelectedExercise(null)
    })
  }

  // スケルトンローディング表示
  const renderSkeleton = () => (
    <TableContainer component={Paper} variant="outlined">
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell sx={{ width: 48 }} />
            <TableCell>種目名</TableCell>
            <TableCell sx={{ width: 48 }} />
            <TableCell sx={{ width: 48 }} />
          </TableRow>
        </TableHead>
        <TableBody>
          {[1, 2, 3].map((i) => (
            <TableRow key={i}>
              <TableCell sx={{ width: 48, p: 1 }}>
                <Skeleton variant="circular" width={32} height={32} />
              </TableCell>
              <TableCell>
                <Skeleton variant="text" width="60%" />
              </TableCell>
              <TableCell sx={{ width: 48, p: 1 }}>
                <Skeleton variant="circular" width={28} height={28} />
              </TableCell>
              <TableCell sx={{ width: 48, p: 1 }}>
                <Skeleton variant="circular" width={28} height={28} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  )

  // カテゴリグループをレンダリング
  const renderCategoryGroup = (category: string, categoryExercises: ExerciseWithBodyParts[]) => {
    if (categoryExercises.length === 0) return null

    const categoryLabel =
      category === 'UNCATEGORIZED' ? '未分類' : categoryLabels[category] || category

    return (
      <Box key={category} sx={{ mb: 3 }}>
        <Typography
          variant="subtitle1"
          sx={{
            mb: 1,
            px: 1.5,
            py: 0.75,
            bgcolor: categoryColors[category]?.bg ?? 'action.hover',
            color: categoryColors[category]?.text ?? 'text.primary',
            borderRadius: 1,
            fontWeight: 'bold',
          }}
        >
          {categoryLabel}
        </Typography>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={(event) => handleDragEnd(event, categoryExercises)}
        >
          <SortableContext
            items={categoryExercises.map((e) => e.id)}
            strategy={verticalListSortingStrategy}
          >
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableBody>
                  {categoryExercises.map((exercise) => (
                    <SortableExerciseItem
                      key={exercise.id}
                      exercise={exercise}
                      onEdit={handleEdit}
                      onDelete={handleDelete}
                    />
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </SortableContext>
        </DndContext>
      </Box>
    )
  }

  return (
    <Box sx={{ position: 'relative' }}>
      {/* 並び替え保存中オーバーレイ */}
      <Backdrop
        open={isSorting}
        sx={{
          position: 'absolute',
          zIndex: (theme) => theme.zIndex.drawer + 1,
          bgcolor: 'rgba(0, 0, 0, 0.5)',
          borderRadius: 1,
        }}
      >
        <Stack alignItems="center" gap={1}>
          <CircularProgress size={32} sx={{ color: 'white' }} />
          <Typography variant="body2" sx={{ color: 'white' }}>
            保存中...
          </Typography>
        </Stack>
      </Backdrop>

      <Stack direction="row" justifyContent="flex-end" alignItems="center" mb={2}>
        <Button
          variant="contained"
          color="primary"
          onClick={handleCreate}
          disabled={isPending || isInitialLoading}
          aria-label="種目を追加"
          sx={{ minWidth: 44, minHeight: 44 }}
        >
          <AddIcon fontSize="medium" />
        </Button>
      </Stack>

      {isInitialLoading ? (
        renderSkeleton()
      ) : exercises.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
          <Typography color="text.secondary">
            種目が登録されていません。
            <br />
            「追加」ボタンから種目を登録してください。
          </Typography>
        </Paper>
      ) : (
        <Box>
          {/* カテゴリ順にレンダリング */}
          {categoryOrder.map((category) =>
            renderCategoryGroup(category, groupedExercises[category] || []),
          )}
          {/* 未分類は最後に */}
          {renderCategoryGroup('UNCATEGORIZED', groupedExercises.UNCATEGORIZED || [])}
        </Box>
      )}

      {/* 作成・編集 統合フォーム */}
      <ExerciseFormDialog
        open={formDialogOpen}
        mode={formMode}
        initialValues={formInitialValues}
        onClose={() => {
          setFormDialogOpen(false)
          setSelectedExercise(null)
        }}
        onSubmit={handleFormSubmit}
      />

      {/* 削除確認ダイアログ */}
      <Dialog
        open={deleteDialogOpen}
        onClose={(_event, reason) => {
          if (reason === 'backdropClick') return
          setDeleteDialogOpen(false)
        }}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>削除の確認</DialogTitle>
        <DialogContent>
          <Typography>
            「{selectedExercise?.name}」を削除しますか？
            <br />
            この操作は取り消せません。
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setDeleteDialogOpen(false)} disabled={isPending}>
            キャンセル
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={handleDeleteConfirm}
            disabled={isPending}
          >
            削除
          </Button>
        </DialogActions>
      </Dialog>

      {/* エラースナックバー */}
      <Snackbar
        open={!!errorSnackbar}
        autoHideDuration={5000}
        onClose={() => setErrorSnackbar(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity="error" onClose={() => setErrorSnackbar(null)}>
          {errorSnackbar}
        </Alert>
      </Snackbar>
    </Box>
  )
}

/**
 * 種目ページ本体（純粋UI層。`src/routes/_protected/exercises.tsx` が参照する。
 * API 呼び出しは `@/lib/orpc-client` 経由）。
 */
function ExercisesPage() {
  return <ExerciseList />
}

/**
 * Start 側 `/exercises`（`_protected` layout 配下。URL は `/exercises` のまま）。
 * Shell（nav・認証）は親 layout `src/routes/_protected/route.tsx` が提供する。
 */
export const Route = createFileRoute('/_protected/exercises')({
  component: ExercisesPage,
})
