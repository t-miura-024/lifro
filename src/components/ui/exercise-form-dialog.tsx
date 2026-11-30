import { orpc } from '@/lib/orpc-client'
import { queryKeys } from '@/lib/query-keys'
import { BodyPartCategoryLabels, BodyPartCategoryOrder } from '@/server/domain/entities'
import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState, useTransition } from 'react'

type BodyPart = Awaited<ReturnType<typeof orpc.exercises.listBodyParts>>[number]

/** フォームが扱う部位紐付け（作成直後は未選択を許すため null を持つ） */
type EditableBodyPart = {
  bodyPartId: number | null
  loadRatio: number
}

export type ExerciseFormBodyPart = {
  bodyPartId: number
  loadRatio: number
}

export type ExerciseFormValues = {
  name: string
  supportsAssist: boolean
  bodyParts: ExerciseFormBodyPart[]
}

/** 新規作成時の初期値。部位行はダイアログ側で空行を1行補う */
export const EMPTY_EXERCISE_FORM_VALUES: ExerciseFormValues = {
  name: '',
  supportsAssist: false,
  bodyParts: [],
}

type ExerciseFormDialogProps = {
  open: boolean
  mode: 'create' | 'edit'
  initialValues: ExerciseFormValues
  onClose: () => void
  onSubmit: (values: ExerciseFormValues) => Promise<void>
}

/**
 * 種目の作成・編集で共用する統合フォーム。
 *
 * 種目名・部位（負荷%付き）・アシスト対応を1つのダイアログで編集し、
 * 1回の保存でまとめて送信する。部位は必須で、負荷割合の合計が100%に
 * ならない限り保存できない。
 */
export function ExerciseFormDialog({
  open,
  mode,
  initialValues,
  onClose,
  onSubmit,
}: ExerciseFormDialogProps) {
  const [isPending, startTransition] = useTransition()
  const [name, setName] = useState('')
  const [supportsAssist, setSupportsAssist] = useState(false)
  const [selectedBodyParts, setSelectedBodyParts] = useState<EditableBodyPart[]>([])
  const [error, setError] = useState<string | null>(null)

  // 部位マスタを取得（モーダルを開いたときのみ。不変マスタのため再取得しない）
  const { data: allBodyParts = [] } = useQuery({
    queryKey: queryKeys.bodyParts.list,
    queryFn: () => orpc.exercises.listBodyParts(),
    enabled: open,
  })

  useEffect(() => {
    if (!open) return
    setName(initialValues.name)
    setSupportsAssist(initialValues.supportsAssist)
    setSelectedBodyParts(
      initialValues.bodyParts.length > 0
        ? initialValues.bodyParts.map((bodyPart) => ({ ...bodyPart }))
        : [{ bodyPartId: null, loadRatio: 0 }],
    )
    setError(null)
  }, [open, initialValues])

  const totalRatio = selectedBodyParts.reduce((sum, bodyPart) => sum + bodyPart.loadRatio, 0)
  const hasAllBodyPartsSelected =
    selectedBodyParts.length > 0 &&
    selectedBodyParts.every((bodyPart) => bodyPart.bodyPartId !== null)
  const isValid = name.trim().length > 0 && hasAllBodyPartsSelected && totalRatio === 100

  const bodyPartsByCategory = useMemo(() => {
    const groups = new Map<string, BodyPart[]>()
    for (const bodyPart of allBodyParts) {
      const parts = groups.get(bodyPart.category) ?? []
      parts.push(bodyPart)
      groups.set(bodyPart.category, parts)
    }
    return groups
  }, [allBodyParts])

  const selectedIds = new Set(
    selectedBodyParts
      .map((bodyPart) => bodyPart.bodyPartId)
      .filter((id): id is number => id !== null),
  )

  const handleAddBodyPart = () => {
    const available = allBodyParts.find((bodyPart) => !selectedIds.has(bodyPart.id))
    if (!available) return
    setSelectedBodyParts([
      ...selectedBodyParts,
      { bodyPartId: available.id, loadRatio: 0 },
    ])
  }

  const handleRemoveBodyPart = (index: number) => {
    setSelectedBodyParts(selectedBodyParts.filter((_, i) => i !== index))
  }

  const handleBodyPartChange = (index: number, bodyPartId: number) => {
    setSelectedBodyParts(
      selectedBodyParts.map((bodyPart, i) =>
        i === index ? { ...bodyPart, bodyPartId } : bodyPart,
      ),
    )
  }

  const handleRatioChange = (index: number, loadRatio: number) => {
    setSelectedBodyParts(
      selectedBodyParts.map((bodyPart, i) => (i === index ? { ...bodyPart, loadRatio } : bodyPart)),
    )
  }

  const handleSubmit = () => {
    if (!isValid) {
      setError('種目名と部位（負荷割合の合計100%）を入力してください')
      return
    }

    const bodyParts = selectedBodyParts.map((bodyPart) => ({
      bodyPartId: bodyPart.bodyPartId as number,
      loadRatio: bodyPart.loadRatio,
    }))

    startTransition(async () => {
      try {
        await onSubmit({ name: name.trim(), supportsAssist, bodyParts })
      } catch (submitError) {
        setError(submitError instanceof Error ? submitError.message : '保存に失敗しました')
      }
    })
  }

  return (
    <Dialog
      open={open}
      onClose={(_event, reason) => {
        if (reason === 'backdropClick') return
        onClose()
      }}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle>{mode === 'create' ? '種目を追加' : '種目を編集'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            autoFocus
            margin="dense"
            label="種目名"
            fullWidth
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                handleSubmit()
              }
            }}
          />

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 'bold' }}>
              部位
            </Typography>
            <Stack spacing={1}>
              {selectedBodyParts.map((bodyPart, index) => (
                <Stack
                  key={bodyPart.bodyPartId ?? 'empty'}
                  direction="row"
                  spacing={1}
                  alignItems="center"
                >
                  <FormControl size="small" sx={{ flex: 1 }}>
                    <InputLabel>部位</InputLabel>
                    <Select
                      value={bodyPart.bodyPartId ?? ''}
                      label="部位"
                      displayEmpty
                      onChange={(e) => handleBodyPartChange(index, e.target.value as number)}
                      renderValue={(selected) => {
                        if (!selected) {
                          return (
                            <Box component="span" sx={{ color: 'text.secondary' }}>
                              部位を選択
                            </Box>
                          )
                        }
                        const part = allBodyParts.find(
                          (candidate) => candidate.id === Number(selected),
                        )
                        return part?.name ?? ''
                      }}
                    >
                      {BodyPartCategoryOrder.map((category) => {
                        const parts = bodyPartsByCategory.get(category)
                        if (!parts || parts.length === 0) return null
                        return [
                          <MenuItem
                            key={`header-${category}`}
                            disabled
                            sx={{ fontWeight: 'bold' }}
                          >
                            {BodyPartCategoryLabels[category]}
                          </MenuItem>,
                          ...parts.map((part) => (
                            <MenuItem
                              key={part.id}
                              value={part.id}
                              disabled={
                                selectedIds.has(part.id) && part.id !== bodyPart.bodyPartId
                              }
                              sx={{ pl: 3 }}
                            >
                              {part.name}
                            </MenuItem>
                          )),
                        ]
                      })}
                    </Select>
                  </FormControl>
                  <TextField
                    size="small"
                    type="number"
                    label="負荷%"
                    value={bodyPart.loadRatio}
                    onChange={(e) => handleRatioChange(index, Number(e.target.value))}
                    inputProps={{ min: 0, max: 100, step: 5 }}
                    sx={{ width: 100 }}
                  />
                  <IconButton
                    size="small"
                    onClick={() => handleRemoveBodyPart(index)}
                    aria-label="削除"
                  >
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Stack>
              ))}

              <Box sx={{ display: 'flex', justifyContent: 'center' }}>
                <Button
                  startIcon={<AddIcon />}
                  onClick={handleAddBodyPart}
                  disabled={selectedBodyParts.length >= allBodyParts.length}
                >
                  部位を追加
                </Button>
              </Box>

              {selectedBodyParts.length > 0 && (
                <Box
                  sx={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                    gap: 1,
                  }}
                >
                  <Typography variant="body2">合計:</Typography>
                  <Chip
                    label={`${totalRatio}%`}
                    color={totalRatio === 100 ? 'success' : 'error'}
                    size="small"
                  />
                </Box>
              )}
            </Stack>
          </Box>

          <FormControlLabel
            control={
              <Switch
                checked={supportsAssist}
                onChange={(e) => setSupportsAssist(e.target.checked)}
              />
            }
            label="アシスト種目（体重から負荷を計算）"
          />

          {error && (
            <Typography color="error" variant="body2">
              {error}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={isPending}>
          キャンセル
        </Button>
        <Button variant="contained" onClick={handleSubmit} disabled={isPending || !isValid}>
          {mode === 'create' ? '追加' : '保存'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
